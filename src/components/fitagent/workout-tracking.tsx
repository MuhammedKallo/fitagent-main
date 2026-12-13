import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { FitAgentColors as C } from '@/constants/fitagent-theme';
import { useLanguage } from '@/context/language-context';
import { usePlan } from '@/context/plan-context';
import { applyFeedback, currentWeek, shiftWeek, workoutErrorText } from '@/services/workout-service';
import { WEEKDAYS } from '@/types/profile';
import type { FeedbackInput, ScheduledWorkout, WorkoutFeedback, WorkoutProgress } from '@/types/workout-feedback';
import { ProgressBar } from './progress-bar';
import { Enter } from './motion';
import { Disclosure, KeptPanel } from './compact-panels';
import { Card, Chip, FieldError, LabeledInput, PrimaryButton } from './ui';

export function WorkoutTracking({ planId, selectedDay, view = 'tracking' }: { planId: string; selectedDay?: string; view?: 'tracking' | 'progress' | 'overview' }) {
  const [week, setWeek] = useState(currentWeek);
  const [saving, setSaving] = useState(false);
  const { t } = useLanguage();
  return <View style={s.section}>
    <Text style={s.title} accessibilityRole="header">{t('Antrenman takibi')}</Text>
    <Text style={s.body}>{t('Hafta pazartesi başlar. İçinde bulunduğun hafta UTC tarihine göre seçilir.')}</Text>
    <View style={s.navigation}>
      <View style={s.navItem}><PrimaryButton variant="secondary" label={t('Önceki hafta')} disabled={saving} onPress={() => setWeek(value => shiftWeek(value, -1))} /></View>
      <View style={s.navItem}><PrimaryButton variant="secondary" label={t('Sonraki hafta')} disabled={saving} onPress={() => setWeek(value => shiftWeek(value, 1))} /></View>
    </View>
    <TrackingWeek key={`${planId}:${week}`} planId={planId} week={week} onSaving={setSaving} selectedDay={selectedDay} view={view} />
  </View>;
}

function TrackingWeek({ planId, week, onSaving, selectedDay, view }: { planId: string; week: string; onSaving: (value: boolean) => void; selectedDay?: string; view: 'tracking' | 'progress' | 'overview' }) {
  const { t } = useLanguage();
  const { workouts } = usePlan();
  const [progress, setProgress] = useState<WorkoutProgress | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void workouts.progress(planId, week).then(value => { if (active) setProgress(value); })
      .catch(error => { if (active) setError(error); });
    return () => { active = false; };
  }, [workouts, planId, week, attempt]);
  const dayName = (day: string) => t(WEEKDAYS.find(item => item.id === day)!.label);
  const saved = (feedback: WorkoutFeedback) => {
    setProgress(value => value ? applyFeedback(value, feedback) : value);
    setEditing(null);
  };
  return <>
    <Text style={s.body}>{t('Hafta başlangıcı: {date}', { date: week })}</Text>
    {!progress && !error ? <><ActivityIndicator color={C.mintDark} /><Text style={s.body} accessibilityLiveRegion="polite">{t('İlerlemen yükleniyor…')}</Text></> : null}
    {error ? <Card><FieldError message={workoutErrorText(error)} /><PrimaryButton label={t('İlerlemeyi tekrar yükle')}
      onPress={() => { setError(null); setAttempt(value => value + 1); }} /></Card> : null}
    {progress ? <>
      <KeptPanel visible={view !== 'tracking'}><Card style={s.compact}>
        <Text style={s.title}>{t('Haftalık ilerleme')}</Text>
        {progress.completion_rate !== null ? <ProgressBar value={progress.completion_rate} label={t('Haftalık ilerleme')} /> : null}
        <View style={s.stats}>
          <View style={s.stat}><Text style={s.strong}>{t('Planlanan: {count}', { count: progress.planned })}</Text></View>
          <View style={s.stat}><Text style={s.strong}>{t('Tamamlanan: {completed} / {planned}', { completed: progress.completed, planned: progress.planned })}</Text></View>
          <View style={s.stat}><Text style={s.body}>{t('Atlanan: {count}', { count: progress.skipped })}</Text></View>
          <View style={s.stat}><Text style={s.body}>{t('İşaretlenmeyen: {count}', { count: progress.unmarked })}</Text></View>
        </View>
        <Text accessibilityLiveRegion="polite" style={s.strong}>{progress.completion_rate === null ? t('Henüz veri yok')
          : t('Tamamlanma: %{rate}', { rate: Math.round(progress.completion_rate * 100) })}</Text>
      </Card></KeptPanel>
      <KeptPanel visible={view === 'tracking'}>
      {editing !== null ? <Text style={s.body}>{t('Açık form kendi gününe bağlı kalır; takvim seçimi kayıt hedefini değiştirmez.')}</Text> : null}
      {selectedDay && !progress.workouts.some(workout => workout.day === selectedDay) && editing === null ?
        <Card style={s.compact}><Text style={s.body}>{t('Bu gün için bu haftada planlı antrenman yok.')}</Text></Card> : null}
      {progress.workouts.map(workout => <View key={workout.workout_id} style={{ display:
        (editing !== null ? editing === workout.workout_id : !selectedDay || selectedDay === workout.day) ? 'flex' : 'none' }}>
        <Card style={s.compact}>
        <Text style={s.title}>{dayName(workout.day)} · {workout.workout_date}</Text>
        <Text style={s.strong}>{t(workout.feedback?.status === 'completed' ? 'Tamamlandı' : workout.feedback?.status === 'skipped' ? 'Atlandı' : 'Henüz işaretlenmedi')}</Text>
        {editing === workout.workout_id ? <FeedbackForm workout={workout} onSaved={saved} onSaving={onSaving} /> : <>
          {workout.feedback ? <FeedbackDetails feedback={workout.feedback} /> : null}
          <PrimaryButton variant="secondary" label={t(workout.feedback ? 'Sonucu düzenle: {day}' : 'Sonuç gir: {day}', { day: dayName(workout.day) })}
            disabled={editing !== null} onPress={() => setEditing(workout.workout_id)} />
        </>}
      </Card></View>)}
      </KeptPanel>
      <KeptPanel visible={view === 'progress'}><Card style={s.compact}><Disclosure title={t('Antrenman geçmişi')}>
        <Text style={s.body}>{t('Seçili planın bu hafta ve önceki sekiz haftadaki kayıtları.')}</Text>
        {progress.history.length === 0 ? <Text style={s.body}>{t('Bu tarih aralığında kayıt yok.')}</Text> : progress.history.map(feedback => <View key={feedback.workout_id} style={s.history}>
          <Text style={s.strong}>{feedback.workout_date} · {dayName(feedback.day)} · {t(feedback.status === 'completed' ? 'Tamamlandı' : 'Atlandı')}</Text>
          <FeedbackDetails feedback={feedback} />
        </View>)}
      </Disclosure></Card></KeptPanel>
    </> : null}
  </>;
}

function FeedbackDetails({ feedback }: { feedback: WorkoutFeedback }) {
  const { t } = useLanguage();
  return <Enter><View style={{ gap: 8 }}>
    <Text style={s.strong}>{feedback.status === 'completed' ? '✓ ' : '− '}{t(feedback.status === 'completed' ? 'Tamamlandı' : 'Atlandı')}</Text>
    <Text style={s.body}>{feedback.difficulty === null ? t('Zorluk puanı girilmedi.') : t('Zorluk: {score} / 5', { score: feedback.difficulty })}</Text>
    <Text style={s.body}>{t(feedback.pain_reported ? 'Ağrı / rahatsızlık bildirildi.' : 'Ağrı / rahatsızlık bildirilmedi.')}</Text>
    {feedback.note ? <Text style={s.body}>{feedback.note}</Text> : null}
  </View></Enter>;
}

function FeedbackForm({ workout, onSaved, onSaving }: {
  workout: ScheduledWorkout; onSaved: (value: WorkoutFeedback) => void; onSaving: (value: boolean) => void;
}) {
  const { t } = useLanguage();
  const { workouts } = usePlan();
  const [status, setStatus] = useState<FeedbackInput['status'] | null>(workout.feedback?.status ?? null);
  const [difficulty, setDifficulty] = useState<number | null>(workout.feedback?.difficulty ?? null);
  const [pain, setPain] = useState(workout.feedback?.pain_reported ?? false);
  const [note, setNote] = useState(workout.feedback?.note ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [statusError, setStatusError] = useState(false);
  const busy = useRef(false);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const save = async () => {
    if (busy.current) return;
    if (!status) { setStatusError(true); return; }
    busy.current = true;
    setSaving(true); onSaving(true); setError(null);
    try {
      const feedback = await workouts.save(workout.workout_id, { status, difficulty, pain_reported: pain, note });
      if (active.current) onSaved(feedback);
    } catch (error) { if (active.current) setError(error); }
    finally {
      busy.current = false;
      if (active.current) setSaving(false);
      onSaving(false);
    }
  };
  return <View style={s.section}>
    <View style={s.choices}>{(['completed', 'skipped'] as const).map(value => <Chip key={value}
      label={t(value === 'completed' ? 'Tamamlandı' : 'Atlandı')} selected={status === value}
      onPress={() => { if (!saving) { setStatus(value); setStatusError(false); } }} />)}</View>
    {statusError ? <FieldError message={t('Tamamlandı veya Atlandı seç.')} /> : null}
    <Text style={s.strong}>{t('Zorluk puanı (isteğe bağlı)')}</Text>
    <View style={s.choices}>{[1, 2, 3, 4, 5].map(score => <Chip key={score} label={`${score} / 5`} selected={difficulty === score}
      onPress={() => { if (!saving) setDifficulty(score); }} />)}
      <Chip label={t('Puan yok')} selected={difficulty === null} onPress={() => { if (!saving) setDifficulty(null); }} />
    </View>
    <Chip label={t('Ağrı / rahatsızlık bildir')} selected={pain} onPress={() => { if (!saving) setPain(value => !value); }} />
    <LabeledInput label={t('Antrenman notu')} multiline maxLength={500} value={note} editable={!saving} onChangeText={setNote} />
    <Text style={s.body}>{t('Ağrı bildirimi yalnız kayıt olarak saklanır; planını otomatik değiştirmez.')}</Text>
    {error ? <FieldError message={workoutErrorText(error)} /> : null}
    {saving ? <ActivityIndicator color={C.mintDark} /> : null}
    <PrimaryButton label={t(saving ? 'Sonuç kaydediliyor…' : error ? 'Sonucu kaydetmeyi tekrar dene' : 'Sonucu kaydet')}
      disabled={saving} onPress={() => { void save(); }} />
  </View>;
}

const s = StyleSheet.create({
  section: { gap: 14 }, navigation: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  navItem: { flex: 1, minWidth: 115 },
  compact: { padding: 16, gap: 12 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { flexGrow: 1, flexBasis: '22%', minWidth: 112, backgroundColor: C.input, padding: 10, borderRadius: 12 },
  title: { color: C.text, fontSize: 18, fontWeight: '800' },
  body: { color: C.textMuted, lineHeight: 21, fontSize: 14 },
  strong: { color: C.mintDark, fontSize: 14, fontWeight: '700', lineHeight: 21 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  history: { gap: 6, borderTopWidth: 1, borderColor: C.border, paddingTop: 12 },
});
