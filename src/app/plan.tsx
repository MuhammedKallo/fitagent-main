import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { FitAgentScreen } from '@/components/fitagent/screen';
import { Card, FieldError, PrimaryButton } from '@/components/fitagent/ui';
import { FitAgentColors as C } from '@/constants/fitagent-theme';
import { usePlan } from '@/context/plan-context';
import { labelForGoal } from '@/utils/profile';
import { useLanguage } from '@/context/language-context';
import { ApiError } from '@/services/api-client';
import { planErrorText } from '@/services/plan-service';
import type { PlanView } from '@/types/workout-plan';
import { PlanWorkspace } from '@/components/fitagent/plan-workspace';

type LoadState = { status: 'loading' | 'empty' | 'not_found' | 'error'; error?: unknown } |
  { status: 'ready'; value: PlanView };

export default function PlanScreen() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const planId = Array.isArray(id) ? id[0] : id;
  return <PlanContent key={planId ?? 'latest'} planId={planId} />;
}

function PlanContent({ planId }: { planId?: string }) {
  const { t, language } = useLanguage();
  const { service, persistenceWarning } = usePlan();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    void service.load(planId).then(value => {
      if (active) setState(value ? { status: 'ready', value } : { status: 'empty' });
    }).catch(error => {
      if (active) setState(error instanceof ApiError && error.code === 'plan_not_found' && error.status === 404
        ? { status: 'not_found' } : { status: 'error', error });
    });
    return () => { active = false; };
  }, [service, planId, attempt]);
  const retry = () => { setState({ status: 'loading' }); setAttempt(value => value + 1); };
  const seconds = (value: number) => t('{seconds} sn', { seconds: value });
  const time = (value: number) => t('{minutes} dk {seconds} sn', { minutes: Math.floor(value / 60), seconds: value % 60 });
  return <FitAgentScreen>
    {state.status === 'loading' ? <View style={s.block}>
      <ActivityIndicator color={C.mintDark} /><Text style={s.body} accessibilityLiveRegion="polite">{t('Planın yükleniyor…')}</Text>
    </View> : null}
    {state.status === 'empty' ? <Card><Text style={s.heading}>{t('Henüz kayıtlı planın yok.')}</Text><Text style={s.body}>{t('Profil özetinden ilk planını oluşturabilirsin.')}</Text></Card> : null}
    {state.status === 'not_found' ? <Card><Text style={s.heading}>{t('Plan bulunamadı.')}</Text><Text style={s.body}>{t('Bu plan silinmiş veya bu oturuma ait olmayabilir. Yeni plan otomatik oluşturulmadı.')}</Text><PrimaryButton label={t('Tekrar dene')} onPress={retry} /></Card> : null}
    {state.status === 'error' ? <Card><FieldError message={planErrorText(state.error)} /><PrimaryButton label={t('Tekrar dene')} onPress={retry} /></Card> : null}
    {state.status === 'ready' ? <>
      <Card style={s.summary}><Text style={s.heading}>{labelForGoal(state.value.plan.goal, language)}</Text><Text style={s.source}>{t(state.value.plan.generated_by === 'llm_agent' ? 'AI ile oluşturuldu' : 'Kural tabanlı')}</Text>
        <Text style={s.body}>{t('Oluşturulma tarihi: {date}', { date: new Date(state.value.plan.created_at).toLocaleDateString(language === 'tr' ? 'tr-TR' : 'en-GB') })}</Text>
        {persistenceWarning === state.value.plan.id ? <FieldError message={t('Plan sunucuda kaydedildi ancak bu cihaz son plan bağlantısını saklayamadı. Bu sayfanın bağlantısını koru.')} /> : null}
      </Card>
      <PlanWorkspace key={state.value.plan.id} view={state.value} time={time} seconds={seconds} />
    </> : null}
    <PrimaryButton variant="secondary" label={t('Profil özetine dön')} onPress={() => router.replace('/summary')} />
  </FitAgentScreen>;
}

const s = StyleSheet.create({
  summary: { padding: 14, gap: 5 }, block: { gap: 14, alignItems: 'center', padding: 24 },
  heading: { color: C.text, fontSize: 18, fontWeight: '800', lineHeight: 25 },
  body: { color: C.textMuted, fontSize: 13, lineHeight: 21 },
  source: { color: C.mintDark, fontSize: 13, fontWeight: '700' },
});
