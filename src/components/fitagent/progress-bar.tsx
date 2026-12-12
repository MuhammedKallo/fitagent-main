import { StyleSheet, View } from 'react-native';
import { FitAgentColors as C } from '@/constants/fitagent-theme';

// Presentation of the server's existing ratio. No separate progress metric.
export function ProgressBar({ value, label }: { value: number; label: string }) {
  return <View accessibilityRole="progressbar" accessibilityLabel={label}
    accessibilityValue={{ min: 0, max: 1, now: value }} style={s.track}>
    <View style={[s.fill, { width: `${Math.min(1, Math.max(0, value)) * 100}%` }]} />
  </View>;
}
const s = StyleSheet.create({
  track: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: C.border },
  fill: { height: '100%', borderRadius: 4, backgroundColor: C.mint },
});
