import { useLanguage } from '@/context/language-context';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { FitAgentScreen } from '@/components/fitagent/screen';
import { Card, PrimaryButton } from '@/components/fitagent/ui';
import { Disclosure } from '@/components/fitagent/compact-panels';
import { PlanActions } from '@/components/fitagent/plan-actions';
import { Metric, PageHeading } from '@/components/fitagent/design';
import { FitAgentColors as C } from '@/constants/fitagent-theme';
import { useProfile } from '@/context/profile-context';
import { WEEKDAYS, EQUIPMENT_OPTIONS } from '@/types/profile';
import { labelForGoal, labelForLevel, weeklyDayCount, isProfileValid, ageFromBirthDate, labelsForAdditionalGoals } from '@/utils/profile';
export default function SummaryScreen() {
  const { t, language } = useLanguage();
  const { profile } = useProfile();
  const edit = () => router.canGoBack() ? router.back() : router.replace('/profile');
  if (!isProfileValid(profile)) return <FitAgentScreen edges={['right', 'bottom', 'left']}><PageHeading eyebrow={t("PROFİL ÖZETİ")} title={t("Önce seni tanıyalım")} detail={t("Özetini görmek için profilindeki gerekli alanları tamamla.")} /><PrimaryButton label={t("Profilimi tamamla")} onPress={() => router.replace('/profile')} /></FitAgentScreen>;
  const count = weeklyDayCount(profile.days);
  const minutes = count * (profile.durationMinutes ?? 0);
  return <FitAgentScreen edges={['right', 'bottom', 'left']}>
    <PageHeading eyebrow={t("SANA AİT BAŞLANGIÇ")} title={t("Profilin bir bakışta")} detail={t("Hedeflerin ve tercihlerin burada. Son kez kontrol et; dilediğin zaman geri dönüp düzenleyebilirsin.")} />
    <Card style={s.compact}><Text style={s.name}>{profile.name.trim()}</Text>
      <View style={s.grid}><View style={s.info}><Text style={s.muted}>{t("Ana hedefin")}</Text><Text style={s.value}>{labelForGoal(profile.goal, language)}</Text></View>
        <View style={s.info}><Text style={s.muted}>{t("Seviye")}</Text><Text style={s.value}>{labelForLevel(profile.level, language)}</Text></View>
        <View style={s.info}><Text style={s.muted}>{t("Süre")}</Text><Text style={s.value}>{profile.durationMinutes}{t(" dk")}</Text></View>
        <View style={s.info}><Text style={s.muted}>{t("Antrenman imkanların")}</Text><Text style={s.value}>{profile.location === 'gym' ? t("Spor salonu") : t("Ev")}</Text></View></View>
      <View style={s.days}>{WEEKDAYS.map(day => { const active = profile.days.includes(day.id); return <View key={day.id} style={[s.day, active && s.activeDay]} accessible accessibilityLabel={`${t(day.label)}: ${active ? t("seçildi") : t("seçilmedi")}`}><Text style={[s.dayLabel, active && s.white]}>{t(({ mon: 'Pzt', tue: 'Sal', wed: 'Çar', thu: 'Per', fri: 'Cum', sat: 'Cmt', sun: 'Paz' })[day.id])}</Text><Text style={[s.dayMark, active && s.white]}>{active ? '✓' : '·'}</Text></View>; })}</View>
      <Text style={s.muted}>{count}{t(" gün")} · {t("Seçimlerine göre haftada {minutes} dakika ayırmayı düşünüyorsun.", { minutes })}</Text>
      <View style={s.equipment}>{EQUIPMENT_OPTIONS.filter(item => profile.equipment.includes(item.id)).map(item => <View key={item.id} style={s.equipmentTag}><Text style={s.equipmentText}>{t(item.label)}</Text></View>)}</View>
      {profile.location === 'gym' ? <><Text style={s.body}>{t("Ekipman seçimi gerekmiyor.")}</Text><Text style={s.body}>{t("Salon ekipmanları ayrıca bildirilmediği için plan yalnız ekipmansız hareketleri kullanır.")}</Text></> : null}
      <Text style={s.muted}>{t("Seçtiğin günler işaretli; bu henüz antrenman planı değil.")}</Text>
    </Card>
    <Card style={s.compact}><Text style={s.nextTitle}>{t("Sıradaki adım: antrenman planın")}</Text><Text style={s.body}>{t('Profilin kaydedildi.')}</Text><PlanActions /></Card>
    <Disclosure title={t('Kişisel bilgiler ve ek tercihler')}>
      <Text style={s.body}>{t("Kendi ritminde, kendi hedeflerine doğru.")}</Text>
      <Text style={s.body}>{t("Doğum tarihin: ")}{profile.birthDate}</Text>
      <View style={s.metrics}><Metric label={t("YAŞ")} value={String(ageFromBirthDate(profile.birthDate) ?? '—')} unit={t("yaş")} /><Metric label={t("BOY")} value={profile.heightCm.trim()} unit="cm" /><Metric label={t("KİLO")} value={profile.weightKg.trim()} unit="kg" /></View>
      <Text style={s.nextTitle}>{t("Ek hedeflerin")}</Text><Text style={s.body}>{labelsForAdditionalGoals(profile.additionalGoals, language) || t("Ek hedef seçmedin. Ana hedefinle devam edebilirsin.")}</Text><Text style={s.muted}>{t("Plan hazırlanırken ana hedefin öncelikli, ek hedeflerin destekleyici olacak.")}</Text>
      <Text style={s.nextTitle}>{t("Kişisel notun")}</Text><Text style={s.body}>{profile.notes.trim() || t("Henüz not eklemedin. İstersen profiline dönüp antrenmanla ilgili tercihlerini yazabilirsin.")}</Text>
    </Disclosure>
    <PrimaryButton icon="arrow" label={t("Tercihlerimi Düzenle")} onPress={() => router.push('/profile')} />
    <PrimaryButton variant="secondary" label={t("Geri")} onPress={edit} />
  </FitAgentScreen>;
}

const s = StyleSheet.create({
  compact: { padding: 16, gap: 12 }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  info: { flexGrow: 1, flexBasis: '46%', minWidth: 110, gap: 5 },
  value: { color: C.text, fontSize: 16, fontWeight: '700', lineHeight: 24 },
  name: { color: C.text, fontSize: 21, fontWeight: '800' }, muted: { color: C.textMuted, fontSize: 12, lineHeight: 19 },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 }, day: { flexGrow: 1, minWidth: 35, paddingHorizontal: 4, paddingVertical: 8,
    gap: 5, backgroundColor: C.input, borderRadius: 12, alignItems: 'center' }, activeDay: { backgroundColor: C.mintDark },
  dayLabel: { color: C.textMuted, fontSize: 11, fontWeight: '700' }, dayMark: { color: C.textMuted, fontSize: 16, fontWeight: '700' },
  white: { color: C.onAccent }, equipment: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  equipmentTag: { backgroundColor: C.input, borderRadius: 10, paddingVertical: 7, paddingHorizontal: 10 }, equipmentText: { color: C.mint, fontSize: 12, fontWeight: '600' },
  body: { color: C.textMuted, fontSize: 14, lineHeight: 22 }, nextTitle: { color: C.text, fontSize: 17, fontWeight: '700' },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
