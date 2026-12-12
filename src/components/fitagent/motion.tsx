import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { FitAgentColors as C, FitAgentMotion as M } from '@/constants/fitagent-theme';

// Only visual state. Unknown settings default to no movement, including SSR.
export function useVisualReducedMotion() {
  const [reduced, setReduced] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia) {
      const query = window.matchMedia('(prefers-reduced-motion: reduce)');
      Promise.resolve().then(() => { if (active) setReduced(query.matches); });
      const change = () => setReduced(query.matches);
      query.addEventListener('change', change);
      return () => { active = false; query.removeEventListener('change', change); };
    }
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduced(value); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { active = false; subscription.remove(); };
  }, []);
  return reduced !== false;
}

export function Enter({ children, order = 0, style }: { children: ReactNode; order?: number; style?: StyleProp<ViewStyle> }) {
  const reduced = useVisualReducedMotion();
  const value = useState(() => new Animated.Value(1))[0];
  useEffect(() => {
    if (reduced) { value.stopAnimation(); value.setValue(1); return; }
    value.setValue(0);
    const animation = Animated.timing(value, { toValue: 1, duration: M.enter,
      delay: Math.min(order, 5) * M.stagger, useNativeDriver: Platform.OS !== 'web' });
    animation.start();
    return () => animation.stop();
  }, [reduced, order, value]);
  return <Animated.View style={[style, { opacity: value, transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>{children}</Animated.View>;
}

export function Reflection() {
  return <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
    <View style={s.teal} /><View style={s.silver} /><View style={s.rose} />
  </View>;
}
const s = StyleSheet.create({
  teal: { position: 'absolute', top: -80, right: -50, width: 240, height: 210, borderRadius: 130, backgroundColor: C.mint, opacity: 0.07 },
  silver: { position: 'absolute', top: 0, left: 24, right: 24, height: 1, backgroundColor: C.silver, opacity: 0.3 },
  rose: { position: 'absolute', bottom: -110, left: -60, width: 240, height: 170, borderRadius: 130, backgroundColor: C.reflection, opacity: 0.055 },
});
