import { useLanguage } from '@/context/language-context';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { FitAgentScreen } from '@/components/fitagent/screen';
import { Card, PrimaryButton } from '@/components/fitagent/ui';
import { PlanActions } from '@/components/fitagent/plan-actions';
import { Metric, PageHeading, SectionHeading } from '@/components/fitagent/design';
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
    <View style={s.hero}><View style={s.heroTop}><View style={s.avatar}><Text style={s.initial}>{profile.name.trim().charAt(0).toLocaleUpperCase(language === 'tr' ? 'tr-TR' : 'en-GB')}</Text></View><View style={{ flex: 1, gap: 5 }}><Text style={s.name}>{profile.name.trim()}</Text><Text style={s.heroSubtitle}>{t("Kendi ritminde, kendi hedeflerine doğru.")}</Text></View></View><View style={s.heroTags}><Text style={s.heroTag}>{t("Ana hedef: ")}{labelForGoal(profile.goal, language)}</Text><Text style={s.heroTag}>{labelForLevel(profile.level, language)}</Text></View></View>
    <Card><Text style={s.nextTitle}>{t("Ek hedeflerin")}</Text><Text style={s.body}>{labelsForAdditionalGoals(profile.additionalGoals, language) || t("Ek hedef seçmedin. Ana hedefinle devam edebilirsin.")}</Text><Text style={s.muted}>{t("Plan hazırlanırken ana hedefin öncelikli, ek hedeflerin destekleyici olacak.")}</Text></Card>
    <Text style={s.muted}>{t("Doğum tarihin: ")}{profile.birthDate}</Text>
    <View style={s.metrics}><Metric label={t("YAŞ")} value={String(ageFromBirthDate(profile.birthDate) ?? '—')} unit={t("yaş")} /><Metric label={t("BOY")} value={profile.heightCm.trim()} unit="cm" /><Metric label={t("KİLO")} value={profile.weightKg.trim()} unit="kg" /></View>
    <View style={s.grid}>
    <Card style={s.tile}><SectionHeading number="01" title={t("Haftalık ritmin")} detail={t("Seçtiğin günler işaretli; bu henüz antrenman planı değil.")} /><View style={s.days}>{WEEKDAYS.map(day => { const active = profile.days.includes(day.id); return <View key={day.id} style={[s.day, active && s.activeDay]} accessible accessibilityLabel={`${t(day.label)}: ${active ? t("seçildi") : t("seçilmedi")}`}><Text style={[s.dayLabel, active && s.white]}>{t(day.label).slice(0, 3)}</Text><Text style={[s.dayMark, active && s.white]}>{active ? '✓' : '·'}</Text></View>; })}</View><View style={s.schedule}><View style={s.scheduleItem}><Text style={s.scheduleValue}>{count}{t(" gün")}</Text><Text style={s.muted}>{t("haftalık tercihin")}</Text></View><View style={s.scheduleItem}><Text style={s.scheduleValue}>{profile.durationMinutes}{t(" dk")}</Text><Text style={s.muted}>{t("her antrenman için")}</Text></View></View><View style={s.note}><Text style={s.noteText}>{t("Seçimlerine göre haftada {minutes} dakika ayırmayı düşünüyorsun.", { minutes })}</Text></View></Card>
    <Card style={s.tile}><SectionHeading number="02" title={t("Antrenman imkanların")} detail={profile.location === 'gym' ? t("Salon ekipmanları ayrıca bildirilmediği için plan yalnız ekipmansız hareketleri kullanır.") : t("Evde kullanabileceğin ekipmanların.")} /><Text style={s.scheduleValue}>{profile.location === 'gym' ? t("Spor salonu") : t("Ev")}</Text>{profile.location === 'gym' ? <Text style={s.body}>{t("Ekipman seçimi gerekmiyor.")}</Text> : null}<View style={s.equipment}>{EQUIPMENT_OPTIONS.filter(item => profile.equipment.includes(item.id)).map(item => <View key={item.id} style={s.equipmentTag}><Text style={s.equipmentText}>{t(item.label)}</Text></View>)}</View></Card>
    </View>
    <Card><SectionHeading number="03" title={t("Kişisel notun")} detail={t("Kısıtların ve kaçınmak istediğin hareketler.")} /><Text style={s.body}>{profile.notes.trim() || t("Henüz not eklemedin. İstersen profiline dönüp antrenmanla ilgili tercihlerini yazabilirsin.")}</Text></Card>
    <View style={s.next}><Text style={s.nextTitle}>{t("Sıradaki adım: antrenman planın")}</Text><Text style={s.body}>{t('Profilin kaydedildi.')}</Text><PlanActions /></View>
    <PrimaryButton icon="arrow" label={t("Tercihlerimi Düzenle")} onPress={() => router.push('/profile')} />
    <PrimaryButton variant="secondary" label={t("Geri")} onPress={edit} />
  </FitAgentScreen>;
}
const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 }, tile: { flexGrow: 1, flexBasis: '46%', minWidth: 240 },
  hero: { borderWidth: 1, borderColor: C.borderStrong, backgroundColor: C.card, borderRadius: 28, padding: 23, gap: 20 }, heroTop: { flexDirection: 'row', gap: 14, alignItems: 'center' }, avatar: { width: 58, height: 58, borderRadius: 20, backgroundColor: C.mintSoft, justifyContent: 'center', alignItems: 'center' }, initial: { fontSize: 27, fontWeight: '800', color: C.mint }, name: { fontSize: 24, color: C.text, fontWeight: '800' }, heroSubtitle: { fontSize: 12, lineHeight: 19, color: C.textMuted }, heroTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, heroTag: { backgroundColor: C.input, color: C.text, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, fontWeight: '600', fontSize: 12 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, days: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, day: { minWidth: 42, flexGrow: 1, backgroundColor: C.input, paddingVertical: 12, paddingHorizontal: 5, borderRadius: 14, alignItems: 'center', gap: 9 }, activeDay: { backgroundColor: C.mintDark }, dayLabel: { fontSize: 11, color: C.textMuted, fontWeight: '700' }, dayMark: { fontSize: 20, color: C.textMuted, fontWeight: '700' }, white: { color: C.onAccent }, schedule: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, scheduleItem: { flex: 1, minWidth: 100, gap: 5, paddingVertical: 8 }, scheduleValue: { color: C.text, fontSize: 22, fontWeight: '800' }, muted: { color: C.textMuted, fontSize: 12, lineHeight: 19 }, note: { backgroundColor: C.input, padding: 14, borderRadius: 14 }, noteText: { color: C.silver, fontSize: 12, lineHeight: 20 }, equipment: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, equipmentTag: { backgroundColor: C.input, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 15 }, equipmentText: { color: C.mintDark, fontSize: 13, fontWeight: '700' }, body: { color: C.textMuted, fontSize: 14, lineHeight: 23 }, next: { backgroundColor: C.card, borderRadius: 24, padding: 20, gap: 10 }, nextTitle: { color: C.text, fontSize: 17, fontWeight: '800' },
});
