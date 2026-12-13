import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useLanguage } from '@/context/language-context';
import { WEEKDAYS } from '@/types/profile';
import type { PlanView } from '@/types/workout-plan';
import { FitAgentColors as C } from '@/constants/fitagent-theme';
import { Card, Chip } from './ui';
import { Disclosure, KeptPanel } from './compact-panels';
import { WorkoutTracking } from './workout-tracking';
import { PlanRevision } from './plan-revision';

type Section = 'plan' | 'tracking' | 'progress';
const shortDays = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

export function PlanWorkspace({ view, time, seconds }: {
  view: PlanView; time: (value: number) => string; seconds: (value: number) => string;
}) {
  const { t, language } = useLanguage();
  const { fontScale } = useWindowDimensions();
  const [section, setSection] = useState<Section>('plan');
  const [selectedDay, setSelectedDay] = useState(view.plan.days[0]?.day ?? 'mon');
  const [width, setWidth] = useState(0);
  const day = view.plan.days.find(item => item.day === selectedDay);
  const wide = width >= 744 * fontScale;
  const sevenColumns = width >= 7 * 44 * fontScale + 24;
  return <View style={s.root} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    <View style={s.tabs}>
      {([['plan', 'Plan'], ['tracking', 'Takip'], ['progress', 'İlerleme']] as const).map(([value, label]) =>
        <Chip key={value} label={t(label)} selected={section === value} onPress={() => setSection(value)} />)}
    </View>
    <Text style={s.caption}>{t('Haftalık şablon · tarihsiz plan günleri')}</Text>
    <View style={s.week}>
      {WEEKDAYS.map((item, index) => {
        const planned = view.plan.days.some(value => value.day === item.id);
        const selected = selectedDay === item.id;
        return <DayCell key={item.id} label={t(shortDays[index])} fullLabel={t(item.label)}
          planned={planned} selected={selected} minWidth={44 * fontScale} sevenColumns={sevenColumns}
          onPress={() => setSelectedDay(item.id)} />;
      })}
    </View>
    <Text style={s.legend}>{t('● Planlı   — Plan yok   ▾ Seçili gün')}</Text>
    <View style={[s.workspace, !wide && { flexDirection: 'column' }]}>
      <View style={[s.main, { display: section === 'plan' ? 'flex' : 'none' }]}>
        {day ? <Card style={s.day}>
          <View style={s.dayHeader}><Text accessibilityRole="header" style={s.heading}>{t(WEEKDAYS.find(item => item.id === day.day)!.label)}</Text>
            <Text style={s.duration}>{time(day.estimated_total_seconds)}</Text></View>
          <View style={s.metrics}>
            <Text style={s.small}>{t('Isınma')}: {time(day.warmup_seconds)}</Text>
          </View>
          {day.exercises.map(exercise => {
            const catalog = view.exercises.get(exercise.exercise_id)!;
            const dose = `${t('{sets} set', { sets: exercise.sets })} × ${exercise.repetitions !== null
              ? t('{reps} tekrar', { reps: exercise.repetitions }) : seconds(exercise.duration_seconds!)}`;
            const rest = `${t('Dinlenme')}: ${seconds(exercise.rest_seconds)}`;
            return <View key={`${day.day}:${exercise.order}`} style={s.exercise}>
              <Disclosure compact title={`${t('Detay: {name}', { name: language === 'tr' ? catalog.name_tr : catalog.name_en })} · ${dose} · ${rest}`}
                header={<View style={{ gap: 7 }}>
                  <Text style={s.name}>{exercise.order}. {language === 'tr' ? catalog.name_tr : catalog.name_en}</Text>
                  <View style={s.metrics}><Text style={s.dose}>{dose}</Text><Text style={s.small}>{rest}</Text></View>
                </View>}>
                <Text style={s.small}>{language === 'tr' ? catalog.instructions_tr : catalog.instructions_en}</Text>
              </Disclosure>
            </View>;
          })}
          <Text style={s.small}>{t('Soğuma')}: {time(day.cooldown_seconds)}</Text>
          <Text style={s.duration}>{t('Tahmini toplam süre')}: {time(day.estimated_total_seconds)}</Text>
          <Text style={s.caption}>{t('Toplam süre tahminidir; ısınma, soğuma, egzersizler ve dinlenmeleri içerir. Son setten sonra dinlenme eklenmez.')}</Text>
        </Card> : <Card><Text style={s.heading}>{t(WEEKDAYS.find(item => item.id === selectedDay)!.label)}</Text>
          <Text style={s.small}>{t('Bu gün için antrenman planlanmamış.')}</Text></Card>}
      </View>
      <View style={[s.side, section !== 'plan' && { flex: 1 }, { display: wide || section !== 'plan' ? 'flex' : 'none' }]}>
        <WorkoutTracking planId={view.plan.id} selectedDay={selectedDay}
          view={section === 'plan' ? 'overview' : section === 'tracking' ? 'tracking' : 'progress'} />
        <KeptPanel visible={section === 'progress'}><PlanRevision planId={view.plan.id} /></KeptPanel>
      </View>
    </View>
  </View>;
}

function DayCell({ label, fullLabel, selected, planned, onPress, minWidth, sevenColumns }: {
  label: string; fullLabel: string; selected: boolean; planned: boolean; onPress: () => void; minWidth: number; sevenColumns: boolean;
}) {
  const { t } = useLanguage();
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={t('{day}: {state}', {
    day: fullLabel, state: t(planned ? 'Planlı antrenman' : 'Antrenman planlanmamış') })}
    accessibilityState={{ selected }} aria-selected={selected} onPress={onPress}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({ pressed }) => [s.cell, { minWidth, flexBasis: sevenColumns ? 0 : '22%', flexGrow: sevenColumns ? 1 : 0 },
      selected && s.selected, focused && s.focused, pressed && { opacity: 0.7 }]}>
    <Text style={[s.cellLabel, selected && s.selectedText]}>{label}</Text>
    <Text style={[s.dot, selected && s.selectedText]}>{planned ? '●' : '—'}</Text>
    {selected ? <Text style={s.selectedText} accessible={false}>▾</Text> : null}
  </Pressable>;
}
const s = StyleSheet.create({
  root: { gap: 12 }, tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  caption: { color: C.textMuted, fontSize: 12, lineHeight: 19 }, legend: { color: C.silver, fontSize: 11, lineHeight: 19 },
  week: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 }, cell: { minHeight: 70, paddingVertical: 8, paddingHorizontal: 2,
    borderRadius: 14, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: C.card },
  selected: { backgroundColor: C.mintSoft, borderColor: C.mint, borderWidth: 2 }, focused: { borderColor: C.text },
  cellLabel: { color: C.text, fontSize: 12, fontWeight: '700' }, dot: { color: C.silver, fontSize: 12 }, selectedText: { color: C.mint, fontWeight: '800' },
  workspace: { flexDirection: 'row', gap: 16, alignItems: 'stretch' }, main: { flex: 1.6, minWidth: 0 }, side: { flex: 1, minWidth: 0 },
  day: { padding: 16, gap: 12 }, dayHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, alignItems: 'center' },
  heading: { color: C.text, fontSize: 21, fontWeight: '800', lineHeight: 28 }, duration: { color: C.mint, fontSize: 14, lineHeight: 22, fontWeight: '700' },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }, small: { color: C.textMuted, fontSize: 13, lineHeight: 21 },
  exercise: { paddingTop: 12, borderTopWidth: 1, borderColor: C.border, gap: 8 }, name: { color: C.text, fontSize: 16, fontWeight: '700', lineHeight: 24 },
  dose: { color: C.mint, fontSize: 14, fontWeight: '700', lineHeight: 22 },
});
