import { useLanguage } from '@/context/language-context';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ProfileSteps } from '@/components/fitagent/profile-steps';
import { Card, Chip, ChoiceCard, FieldError, FieldLabel, LabeledInput, PrimaryButton } from '@/components/fitagent/ui';
import { FitAgentColors } from '@/constants/fitagent-theme';
import { useProfile } from '@/context/profile-context';
import {
  DURATIONS,
  EQUIPMENT_OPTIONS,
  GOALS,
  LEVELS,
  WEEKDAYS,
  type ProfileErrors,
} from '@/types/profile';
import { ApiError, apiErrorText } from '@/services/api-client';
import { toggleDay, validateProfile, weeklyDayCount, formatBirthDateInput, ageFromBirthDate, profileWithLocation, toggleEquipment, labelsForEquipment, sanitizeName, validateName, withPrimaryGoal, toggleAdditionalGoal, labelsForAdditionalGoals } from '@/utils/profile';

const goalDetails = {
  lose_weight: 'Düzenli hareket için sürdürülebilir bir başlangıç.',
  build_muscle: 'Kuvvet hareketlerini önceliklendiren bir rutin.',
  gain_strength: 'Seviyene uygun kuvvet çalışmaları.',
  endurance: 'Kardiyo ve hareket sürekliliğine odaklan.',
  flexibility: 'Mobilite ve hareket açıklığına odaklan.',
  general_fitness: 'Farklı kas gruplarıyla dengeli bir rutin.',
};
const levelDetails = {
  beginner: 'Yeni başlıyorum veya düzenli antrenmana geri dönüyorum.',
  intermediate: 'Düzenli antrenman yapıyorum, temel hareketleri biliyorum.',
  advanced: 'Deneyimliyim, ileri seviye seçeneklere hazırım.',
};

export default function ProfileScreen() {
  const { t, language } = useLanguage();
  const { profile, setProfile, saveProfile, saving, saveError, startNewSession } = useProfile();
  const [submitted, setSubmitted] = useState(false);
  const [nameError, setNameError] = useState<string>();
  // Derive errors from current values: corrected fields never keep stale errors.
  const errors: ProfileErrors = submitted ? validateProfile(profile) : {};
  if (nameError) errors.name = nameError;
  if (saveError instanceof ApiError && saveError.code === 'validation_error') {
    for (const field of saveError.fields) {
      if (field in profile) errors[field as keyof ProfileErrors] = 'Bu alan sunucu tarafından kabul edilmedi.';
    }
  }

  const goToSummary = async () => {
    const nextErrors = validateProfile(profile);
    setSubmitted(true);
    setNameError(undefined);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }
    if (await saveProfile()) router.push('/summary');
  };

  return <ProfileSteps saving={saving} validate={() => validateProfile(profile)}
    remoteFields={saveError instanceof ApiError && saveError.code === 'validation_error' ? saveError.fields : []}
    onSave={() => { void goToSummary(); }}
    footer={<>{saveError ? <FieldError message={apiErrorText(saveError)} /> : null}
      {saveError instanceof ApiError && (saveError.status === 401 || saveError.code === 'session_server_changed') ? <PrimaryButton variant="secondary"
        label={t('Yeni anonim oturumla devam et')} onPress={() => { void startNewSession(); }} /> : null}
      {Object.values(errors).some(Boolean) ? <FieldError message={t("Devam etmek için işaretlenen alanları kontrol et.")} /> : null}</>}
    steps={[
      { title: "Ana hedefin ne?", detail: "Sana uygun başlangıcı seç. Ek hedefler isteğe bağlıdır.",
        fields: ["goal", "additionalGoals"], content: <Card>
<View style={styles.field}>
          <FieldLabel>{t("Ana hedefin")}</FieldLabel>
          <Text style={styles.hint}>{t("Planının önceliği olacak bir hedef seç.")}</Text>
          <View style={styles.chips}>
            {GOALS.map((goal) => (
              <ChoiceCard
                key={goal.id}
                label={goal.label}
                detail={t(goalDetails[goal.id])}
                selected={profile.goal === goal.id}
                onPress={() => setProfile(current => withPrimaryGoal(current, goal.id))}
              />
            ))}
          </View>
          <FieldError message={errors.goal} />
        </View>
        <View style={styles.field}>
          <FieldLabel>{t("Ek hedeflerin (isteğe bağlı)")}</FieldLabel>
          <Text style={styles.hint}>{t("Birden fazla seçebilirsin. Ana hedefini burada tekrar seçmene gerek yok.")}</Text>
          <View style={styles.chips}>
            {GOALS.filter(goal => goal.id !== profile.goal).map(goal => (
              <Chip key={goal.id} label={goal.label} selected={profile.additionalGoals.includes(goal.id)}
                onPress={() => setProfile(current => toggleAdditionalGoal(current, goal.id))} />
            ))}
          </View>
          <View style={styles.selectedBox}>
            <Text style={styles.selectedTitle}>{t("HEDEF SEÇİMLERİN")}</Text>
            <Text style={styles.selectedText}>{t("Ana hedef: ")}{t(GOALS.find(goal => goal.id === profile.goal)?.label ?? t("Henüz seçilmedi"))}</Text>
            <Text style={styles.selectedText}>{t("Ek hedefler: ")}{labelsForAdditionalGoals(profile.additionalGoals, language) || t("Seçilmedi")}</Text>
          </View>
          <FieldError message={errors.additionalGoals} />
        </View>
        </Card> },
      { title: "Antrenman deneyimin nasıl?", detail: "Bugünkü seviyenden başlayalım.",
        fields: ["level"], content: <Card>
<View style={styles.field}>
          <FieldLabel>{t("Seviye")}</FieldLabel>
          <View style={styles.chips}>
            {LEVELS.map((level) => (
              <ChoiceCard
                key={level.id}
                label={level.label}
                detail={t(levelDetails[level.id])}
                selected={profile.level === level.id}
                onPress={() => setProfile({ ...profile, level: level.id })}
              />
            ))}
          </View>
          <FieldError message={errors.level} />
        </View>
        </Card> },
      { title: "Hangi günler antrenman yapabilirsin?", detail: "Programına uyan günleri seç. Seçimlerini sonra değiştirebilirsin.",
        fields: ["days"], content: <Card>
<View style={styles.field}>
          <FieldLabel>{t("Antrenman günleri")}</FieldLabel>
          <View style={styles.chips}>
            {WEEKDAYS.map((day) => (
              <View key={day.id} style={styles.dayCell}><Chip
                key={day.id}
                label={day.label}
                selected={profile.days.includes(day.id)}
                onPress={() => setProfile({ ...profile, days: toggleDay(profile.days, day.id) })}
              /></View>
            ))}
          </View>
          <Text style={styles.hint}>{t("Haftalık gün sayısı: ")}{weeklyDayCount(profile.days)}</Text>
          <FieldError message={errors.days} />
        </View>
        </Card> },
      { title: "Bir antrenmana ne kadar zaman ayırabilirsin?", detail: "Isınma, hareketler ve dinlenmeler bu süreye dahildir.",
        fields: ["durationMinutes"], content: <Card>
<View style={styles.field}>
          <FieldLabel>{t("Süre")}</FieldLabel>
          <View style={styles.chips}>
            {DURATIONS.map((duration) => (
              <View key={duration} style={styles.durationCell}><Chip
                key={duration}
                label={t("{duration} dk", { duration })}
                selected={profile.durationMinutes === duration}
                onPress={() => setProfile({ ...profile, durationMinutes: duration })}
              /></View>
            ))}
          </View>
          <FieldError message={errors.durationMinutes} />
        </View>
        </Card> },
      { title: "Nerede ve hangi ekipmanla antrenman yapacaksın?", detail: "Yalnızca kullanabildiğin ekipmanları seç.",
        fields: ["location", "equipment"], content: <Card>
<View style={styles.chips}>
          <Chip label={t("Ev")} selected={profile.location === 'home'} onPress={() => {
            setProfile(current => profileWithLocation(current, 'home'));
          }} />
          <Chip label={t("Spor salonu")} selected={profile.location === 'gym'} onPress={() => {
            setProfile(current => profileWithLocation(current, 'gym'));
          }} />
        </View>
        <FieldError message={errors.location} />
        {profile.location === 'home' ? <>
          <View style={styles.homeEquipment}>
            <FieldLabel>{t("Evde hangi ekipmanların var?")}</FieldLabel>
            <Text style={styles.hint}>{t("Birden fazla seçebilirsin. Hiç ekipmanın yoksa Ekipmansız seç.")}</Text>
            <View style={styles.chips}>
              {EQUIPMENT_OPTIONS.map(option => (
                <Chip key={option.id} label={option.label}
                  selected={profile.equipment.includes(option.id)}
                  onPress={() => {
                    setProfile(current => ({ ...current, equipment: toggleEquipment(current.equipment, option.id) }));
                  }} />
              ))}
            </View>
            <View style={styles.selectedBox}>
              <Text style={styles.selectedTitle}>{t("SEÇTİĞİN EKİPMANLAR")}</Text>
              <Text style={styles.selectedText}>{profile.equipment.length ? labelsForEquipment(profile.equipment, language) : t("Henüz ekipman seçmedin.")}</Text>
            </View>
            <Text style={styles.hint}>{t("Ekipmansız ve diğer ekipmanlar birlikte seçilemez.")}</Text>
          </View>
          <FieldError message={errors.equipment} />
        </> : profile.location === 'gym' ? <Text style={styles.hint}>{t("Salon ekipmanları ayrıca bildirilmediği için plan yalnız ekipmansız hareketleri kullanır.")}</Text> : null}
        </Card> },
      { title: "Profil bilgilerini tamamlayalım", detail: "Bilgilerini kontrol et; ardından özetini görebilirsin.",
        fields: ["name", "birthDate", "heightCm", "weightKg", "notes"], content: <Card>
<LabeledInput
          label={t("İsim Soyisim")}
          placeholder={t("İsmini ve soyismini yaz")}
          value={profile.name}
          onChangeText={(value) => {
            const name = sanitizeName(value);
            setProfile(current => ({ ...current, name }));
            setNameError(name !== value.normalize('NFC')
              ? 'Sayı ve özel karakterler isim alanına eklenemez.' : validateName(name));
          }}
          autoCapitalize="words"
          maxLength={100}
          editable={!saving}
          error={errors.name}
        />
        <LabeledInput
          label={t("Doğum tarihi")}
          placeholder={t("GG.AA.YYYY (ör. 15.04.2002)")}
          value={profile.birthDate}
          onChangeText={(value) => setProfile({ ...profile, birthDate: formatBirthDateInput(value) })}
          maxLength={10}
          editable={!saving}
          keyboardType="number-pad"
          error={errors.birthDate}
        />
        <Text style={styles.hint}>{ageFromBirthDate(profile.birthDate) !== null ? t("Yaşın otomatik hesaplanır: {age}", { age: ageFromBirthDate(profile.birthDate) ?? 0 }) : t("Gün, ay ve yıl gir; yaşın otomatik hesaplanacak.")}</Text>
        <View style={styles.measurements}><View style={styles.measurement}>
        <LabeledInput
          label={t("Boy (cm)")}
          placeholder={t("Örn. 175")}
          value={profile.heightCm}
          editable={!saving}
          onChangeText={(heightCm) => setProfile({ ...profile, heightCm })}
          keyboardType="decimal-pad"
          error={errors.heightCm}
        />
        </View><View style={styles.measurement}>
        <LabeledInput
          label={t("Kilo (kg)")}
          placeholder={t("Örn. 72,5")}
          value={profile.weightKg}
          editable={!saving}
          onChangeText={(weightKg) => setProfile({ ...profile, weightKg })}
          keyboardType="decimal-pad"
          error={errors.weightKg}
        />
        </View></View>
        <LabeledInput
          label={t("Kişisel not (isteğe bağlı)")}
          value={profile.notes}
          maxLength={1000}
          editable={!saving}
          error={errors.notes}
          onChangeText={(notes) => setProfile({ ...profile, notes })}
          multiline
          textAlignVertical="top"
          style={styles.notes}
        />
        <Text style={styles.hint}>{t("Bu not yalnızca kaydedilir; otomatik hareket kısıtına veya AI komutuna dönüşmez.")}</Text>


      <Text style={styles.hint}>{t('Bu demo 18–100 yaş arası yetişkinler içindir. Boy: 100–250 cm; kilo: 30–300 kg.')}</Text>
      <Text style={styles.hint}>{t('Profilin bu anonim oturuma bağlı olarak sunucuda saklanır.')}</Text>

        </Card> },
    ]} />;
}

const styles = StyleSheet.create({
  measurements: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, measurement: { flexGrow: 1, flexBasis: '46%', minWidth: 120 },
  dayCell: { flexGrow: 1, flexBasis: '28%', minWidth: 82 }, durationCell: { flexGrow: 1, flexBasis: '22%', minWidth: 110 },
  intro: {
    color: FitAgentColors.textMuted,
    fontSize: 16,
    lineHeight: 22,
    marginTop: 8,
  },
  field: {
    gap: 8,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  hint: {
    color: FitAgentColors.textMuted,
    fontSize: 13,
    lineHeight: 21,
  },
  homeEquipment: { gap: 12, marginTop: 4, paddingTop: 16, borderTopWidth: 1, borderTopColor: FitAgentColors.border },
  selectedBox: { backgroundColor: FitAgentColors.mintSoft, padding: 15, borderRadius: 16, gap: 6 },
  selectedTitle: { color: FitAgentColors.mintDark, fontWeight: '800', fontSize: 10, letterSpacing: 1 },
  selectedText: { color: FitAgentColors.text, fontSize: 14, lineHeight: 22, fontWeight: '600' },
  notes: {
    minHeight: 96,
  },
});
