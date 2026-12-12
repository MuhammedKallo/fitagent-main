import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { router } from 'expo-router';
import { usePlan } from '@/context/plan-context';
import { useProfile } from '@/context/profile-context';
import { useLanguage } from '@/context/language-context';
import { FitAgentColors as C } from '@/constants/fitagent-theme';
import { planErrorText } from '@/services/plan-service';
import { ChoiceCard, FieldError, PrimaryButton } from './ui';

export function PlanActions() {
  const { t } = useLanguage();
  const { hasSavedProfile } = useProfile();
  const { generate, generating, generationError } = usePlan();
  const [mode, setMode] = useState<'rule_based' | 'groq'>('rule_based');
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const create = async () => {
    const plan = await generate(mode);
    if (plan && active.current) router.push({ pathname: '/plan', params: { id: plan.id } });
  };
  return <View style={{ gap: 12 }}>
    <Text style={{ color: C.textMuted }}>{t('Plan üretim yöntemi')}</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, backgroundColor: C.background, borderWidth: 1, borderColor: C.border, borderRadius: 22, padding: 8 }}>
      <ChoiceCard detail={t('Python kurallarıyla, model çağrısı olmadan hazırlanır.')} label={t('Kural tabanlı')} selected={mode === 'rule_based'} onPress={() => { if (!generating) setMode('rule_based'); }} />
      <ChoiceCard detail={t('Groq araçları kullanır; son plan Python ile doğrulanır.')} label={t('AI ile oluştur')} selected={mode === 'groq'} onPress={() => { if (!generating) setMode('groq'); }} />
    </View>
    <Text style={{ color: C.textMuted, lineHeight: 20 }}>{t('Yeni plan, sunucuda kayıtlı profilinden oluşturulur. Önceki planın başarısız bir istekte korunur.')}</Text>
    {generationError ? <FieldError message={planErrorText(generationError)} /> : null}
    {generating ? <ActivityIndicator color={C.mintDark} /> : null}
    <PrimaryButton icon="plus" label={t(generating ? 'Planın hazırlanıyor…' : generationError ? 'Plan oluşturmayı tekrar dene' : 'Planımı Oluştur')}
      disabled={generating || !hasSavedProfile} onPress={() => { void create(); }} />
    <PrimaryButton icon="arrow" variant="secondary" label={t('Planımı Gör')} disabled={generating} onPress={() => router.push('/plan')} />
  </View>;
}
