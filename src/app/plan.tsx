import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { FitAgentScreen } from '@/components/fitagent/screen';
import { PageHeading } from '@/components/fitagent/design';
import { Card, FieldError, PrimaryButton } from '@/components/fitagent/ui';
import { FitAgentColors as C } from '@/constants/fitagent-theme';
import { usePlan } from '@/context/plan-context';
import { labelForGoal } from '@/utils/profile';
import { useLanguage } from '@/context/language-context';
import { ApiError } from '@/services/api-client';
import { planErrorText } from '@/services/plan-service';
import { WEEKDAYS } from '@/types/profile';
import type { PlanView } from '@/types/workout-plan';
import { WorkoutTracking } from '@/components/fitagent/workout-tracking';
import { PlanRevision } from '@/components/fitagent/plan-revision';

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
    <PageHeading eyebrow={t('SENİN HAFTAN')} title={t('Haftalık Plan')} detail={t('Günlerini ve egzersizlerini buradan inceleyebilirsin.')} />
    {state.status === 'loading' ? <View style={s.block}>
      <ActivityIndicator color={C.mintDark} /><Text style={s.body} accessibilityLiveRegion="polite">{t('Planın yükleniyor…')}</Text>
    </View> : null}
    {state.status === 'empty' ? <Card><Text style={s.heading}>{t('Henüz kayıtlı planın yok.')}</Text><Text style={s.body}>{t('Profil özetinden ilk planını oluşturabilirsin.')}</Text></Card> : null}
    {state.status === 'not_found' ? <Card><Text style={s.heading}>{t('Plan bulunamadı.')}</Text><Text style={s.body}>{t('Bu plan silinmiş veya bu oturuma ait olmayabilir. Yeni plan otomatik oluşturulmadı.')}</Text><PrimaryButton label={t('Tekrar dene')} onPress={retry} /></Card> : null}
    {state.status === 'error' ? <Card><FieldError message={planErrorText(state.error)} /><PrimaryButton label={t('Tekrar dene')} onPress={retry} /></Card> : null}
    {state.status === 'ready' ? <>
      <Card featured><Text style={s.heading}>{labelForGoal(state.value.plan.goal, language)}</Text><Text style={s.source}>{t(state.value.plan.generated_by === 'llm_agent' ? 'AI ile oluşturuldu' : 'Kural tabanlı')}</Text>
        <Text style={s.body}>{t('Oluşturulma tarihi: {date}', { date: new Date(state.value.plan.created_at).toLocaleDateString(language === 'tr' ? 'tr-TR' : 'en-GB') })}</Text>
        {persistenceWarning === state.value.plan.id ? <FieldError message={t('Plan sunucuda kaydedildi ancak bu cihaz son plan bağlantısını saklayamadı. Bu sayfanın bağlantısını koru.')} /> : null}
      </Card>
      {state.value.plan.days.map(day => <Card key={day.day}>
        <View style={s.dayHeader}><Text accessibilityRole="header" style={s.heading}>{t(WEEKDAYS.find(item => item.id === day.day)!.label)}</Text><Text style={s.source}>{time(day.estimated_total_seconds)}</Text></View>
        <Text style={s.body}>{t('Isınma')}: {time(day.warmup_seconds)}</Text>
        {day.exercises.map(exercise => {
          const catalog = state.value.exercises.get(exercise.exercise_id)!;
          return <View key={exercise.order} style={s.exercise}>
            <Text style={s.name}>{exercise.order}. {language === 'tr' ? catalog.name_tr : catalog.name_en}</Text>
            <Text style={s.dose}>{t('{sets} set', { sets: exercise.sets })} × {exercise.repetitions !== null
              ? t('{reps} tekrar', { reps: exercise.repetitions }) : seconds(exercise.duration_seconds!)}</Text>
            <Text style={s.body}>{t('Dinlenme')}: {seconds(exercise.rest_seconds)}</Text>
            <Text style={s.body}>{language === 'tr' ? catalog.instructions_tr : catalog.instructions_en}</Text>
          </View>;
        })}
        <Text style={s.body}>{t('Soğuma')}: {time(day.cooldown_seconds)}</Text>
        <Text style={s.dose}>{t('Tahmini toplam süre')}: {time(day.estimated_total_seconds)}</Text>
      </Card>)}
      <WorkoutTracking planId={state.value.plan.id} />
      <PlanRevision key={state.value.plan.id} planId={state.value.plan.id} />
      <Text style={s.body}>{t('Toplam süre tahminidir; ısınma, soğuma, egzersizler ve dinlenmeleri içerir. Son setten sonra dinlenme eklenmez.')}</Text>
    </> : null}
    <PrimaryButton variant="secondary" label={t('Profil özetine dön')} onPress={() => router.replace('/summary')} />
  </FitAgentScreen>;
}

const s = StyleSheet.create({
  block: { gap: 14, alignItems: 'center', padding: 24 },
  heading: { color: C.text, fontSize: 21, fontWeight: '800' },
  body: { color: C.textMuted, fontSize: 14, lineHeight: 22 },
  source: { color: C.mintDark, fontSize: 14, fontWeight: '700' },
  dayHeader: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  exercise: { borderTopWidth: 1, borderColor: C.border, paddingTop: 16, gap: 10, backgroundColor: C.input, padding: 16, borderRadius: 16 },
  name: { color: C.text, fontSize: 18, lineHeight: 26, fontWeight: '700' },
  dose: { color: C.mintDark, fontWeight: '700', fontSize: 16, lineHeight: 24 },
});
