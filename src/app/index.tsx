import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useLanguage } from '@/context/language-context';
import { useProfile } from '@/context/profile-context';
import { profileService } from '@/services/profile-service';
import { apiErrorText } from '@/services/api-client';
import { labelForGoal, labelForLevel } from '@/utils/profile';
import { WEEKDAYS } from '@/types/profile';
import { FitAgentScreen } from '@/components/fitagent/screen';
import { Card, FieldError, PrimaryButton } from '@/components/fitagent/ui';
import { Enter } from '@/components/fitagent/motion';
import { FitAgentColors as C } from '@/constants/fitagent-theme';

type LinkState = ({ status: 'loading' } | { status: 'ready'; hasPlan: boolean } | { status: 'error'; error: unknown }) & { key: string };

export default function WelcomeScreen() {
  const { t, language } = useLanguage();
  const { hasSavedProfile, profile, sessionVersion } = useProfile();
  const [retry, setRetry] = useState(0);
  const referenceKey = `${sessionVersion}:${retry}`;
  const [snapshot, setLink] = useState<LinkState>({ status: 'loading', key: referenceKey });
  const link = snapshot.key === referenceKey ? snapshot : { status: 'loading' as const, key: referenceKey };
  useFocusEffect(useCallback(() => {
    let active = true;
    if (hasSavedProfile) {
      setLink({ status: 'loading', key: referenceKey });
      // Read only the existing local session reference. No API request or new
      // storage/cache. The plan screen remains responsible for loading the plan.
      void profileService.getSession().then(owner => {
        if (active) setLink({ status: 'ready', key: referenceKey, hasPlan: Boolean(owner?.lastPlanId) });
      }).catch(error => { if (active) setLink({ status: 'error', key: referenceKey, error }); });
    }
    return () => { active = false; };
  }, [hasSavedProfile, referenceKey]));
  const hasPlan = link.status === 'ready' && link.hasPlan;
  return <FitAgentScreen>
    <Enter><View style={s.brand}><View style={s.logo}><Text style={s.logoText}>F</Text></View>
      <Text style={s.brandText}>FitAgent</Text><Text style={s.badge}>{t('SENİN TEMPON')}</Text></View></Enter>
    <Enter order={1}><Card featured>
      <Text style={s.eyebrow}>{t('ANTRENMAN PANON')}</Text>
      <Text style={s.title}>{t(hasSavedProfile ? 'Kaldığın yerden devam et.' : 'Planın, seninle başlar.')}</Text>
      <Text style={s.body}>{t(hasSavedProfile
        ? hasPlan ? 'Antrenmanların ve haftalık ilerlemen plan ekranında.' : 'Kayıtlı profilinle haftalık planını hazırlayabilirsin.'
        : 'Hedefini, zamanını ve ekipmanını seç. Haftalık planını birlikte hazırlayalım.')}</Text>
      {!hasSavedProfile ? <PrimaryButton icon="plus" label={t('Planımı Oluştur')} onPress={() => router.push('/profile')} />
        : link.status === 'loading' ? <View style={s.loading}><ActivityIndicator color={C.mint} /><Text style={s.body}>{t('Kayıtlı plan bağlantın kontrol ediliyor…')}</Text></View>
        : link.status === 'error' ? <><FieldError message={apiErrorText(link.error)} /><PrimaryButton label={t('Tekrar dene')} onPress={() => setRetry(value => value + 1)} /></>
        : <PrimaryButton icon={hasPlan ? 'arrow' : 'plus'} label={t(hasPlan ? 'Planımı Gör' : 'Planımı Oluştur')}
          onPress={() => router.push(hasPlan ? '/plan' : '/summary')} />}
    </Card></Enter>
    {hasSavedProfile ? <>
      <View style={s.grid}>
        <Card style={s.tile}><Text style={s.caption}>{t('Ana hedefin')}</Text><Text style={s.value}>{labelForGoal(profile.goal, language)}</Text></Card>
        <Card style={s.tile}><Text style={s.caption}>{t('Seviye')}</Text><Text style={s.value}>{labelForLevel(profile.level, language)}</Text></Card>
        <Card style={s.tile}><Text style={s.caption}>{t('Antrenman günleri')}</Text><Text style={s.value}>{profile.days.map(day => t(WEEKDAYS.find(item => item.id === day)!.label)).join(' · ')}</Text></Card>
        <Card style={s.tile}><Text style={s.caption}>{t('Süre')}</Text><Text style={s.value}>{t('{duration} dk', { duration: profile.durationMinutes ?? '—' })}</Text></Card>
      </View>
      {hasPlan ? <PrimaryButton icon="plus" variant="secondary" label={t('Yeni plan oluştur')} onPress={() => router.push('/summary')} /> : null}
      <PrimaryButton variant="secondary" label={t('Kayıtlı profilimi gör  →')} onPress={() => router.push('/summary')} />
      <PrimaryButton variant="secondary" label={t('Tercihlerimi Düzenle')} onPress={() => router.push('/profile')} />
      <Text style={s.body}>{t('Antrenmanların ve haftalık ilerlemen plan ekranında.')}</Text>
    </> : <Text style={s.footer}>{t('Altı kısa adım. Tercihlerin tek bir profilde; planın seçtiğin günlerde.')}</Text>}
  </FitAgentScreen>;
}
const s = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap', paddingVertical: 4 },
  logo: { backgroundColor: C.mintSoft, borderWidth: 1, borderColor: C.borderStrong, width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  logoText: { color: C.mint, fontSize: 23, fontWeight: '900' }, brandText: { color: C.text, fontSize: 22, fontWeight: '800' },
  badge: { marginLeft: 'auto', color: C.silver, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  eyebrow: { color: C.mint, fontSize: 11, letterSpacing: 2, fontWeight: '800' },
  title: { color: C.text, fontSize: 34, lineHeight: 42, fontWeight: '800', letterSpacing: -1 },
  body: { color: C.textMuted, fontSize: 14, lineHeight: 23 }, loading: { gap: 10, padding: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, tile: { flexGrow: 1, flexBasis: '46%', minWidth: 120, padding: 14, gap: 8 },
  caption: { color: C.textMuted, fontSize: 12, fontWeight: '600' }, value: { color: C.text, fontSize: 16, fontWeight: '700', lineHeight: 24 },
  footer: { color: C.textMuted, fontSize: 13, lineHeight: 22 },
});
