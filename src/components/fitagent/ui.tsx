import { useLanguage } from '@/context/language-context';
import { useState, type ReactNode } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { Reflection, useVisualReducedMotion } from './motion';
import { FitAgentColors, FitAgentRadius, FitAgentMotion } from '@/constants/fitagent-theme';

export function Card({ children, style, featured = false }: { children: ReactNode; style?: StyleProp<ViewStyle>; featured?: boolean }) {
  return <View style={[styles.card, featured && styles.featured, style]}>{featured ? <Reflection /> : null}{children}</View>;
}

export function FieldLabel({ children }: { children: ReactNode }) {
  const { t } = useLanguage();
  return <Text style={styles.label}>{typeof children === 'string' ? t(children) : children}</Text>;
}

export function FieldError({ message }: { message?: string }) {
  const { t } = useLanguage();
  if (!message) {
    return null;
  }
  return <Text accessibilityLiveRegion="polite" style={styles.error}>{t(message)}</Text>;
}

export function LabeledInput({
  label,
  error,
  ...inputProps
}: TextInputProps & { label: string; error?: string }) {
  const { t } = useLanguage();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <FieldLabel>{label}</FieldLabel>
      <TextInput
        placeholderTextColor={FitAgentColors.textMuted}
        {...inputProps}
        placeholder={inputProps.placeholder ? t(inputProps.placeholder) : undefined}
        accessibilityLabel={t(inputProps.accessibilityLabel ?? label)}
        onFocus={(event) => { setFocused(true); inputProps.onFocus?.(event); }}
        onBlur={(event) => { setFocused(false); inputProps.onBlur?.(event); }}
        style={[styles.input, inputProps.editable === false ? { opacity: 0.5 } : null, focused ? { borderColor: FitAgentColors.mintDark } : null, error ? styles.inputError : null, inputProps.style]}
      />
      <FieldError message={error} />
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { t } = useLanguage();
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      accessibilityRole="button"
      accessibilityLabel={t(label)}
      accessibilityState={{ selected }} aria-selected={selected}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        selected ? styles.chipSelected : null,
        focused ? styles.focused : null,
        pressed ? styles.pressed : null,
      ]}>
      <Text style={[styles.chipText, selected ? styles.chipTextSelected : null]}>{selected ? '✓ ' : ''}{t(label)}</Text>
    </Pressable>
  );
}

export function ChoiceCard({ label, detail, selected, onPress }: {
  label: string; detail: string; selected: boolean; onPress: () => void;
}) {
  const { t } = useLanguage();
  const { width, fontScale } = useWindowDimensions();
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={t(label)} accessibilityState={{ selected }} aria-selected={selected}
    onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({ pressed }) => [styles.choice, width >= 370 && fontScale <= 1.2 && { minWidth: 136, padding: 14 }, selected && styles.chipSelected, focused && styles.focused, pressed && styles.pressed]}>
    <View style={styles.choiceTop}><Text style={[styles.choiceTitle, selected && styles.chipTextSelected]}>{t(label)}</Text>
      <Text accessible={false} style={styles.choiceMark}>{selected ? '✓' : '○'}</Text></View>
    <Text style={styles.choiceDetail}>{detail}</Text>
  </Pressable>;
}

export function PrimaryButton({ label, onPress, variant = 'primary', disabled = false, icon }: {
  label: string; onPress: () => void; variant?: 'primary' | 'secondary'; disabled?: boolean;
  icon?: 'plus' | 'arrow';
}) {
  const { t } = useLanguage();
  const isSecondary = variant === 'secondary';
  const reduced = useVisualReducedMotion();
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const progress = useState(() => new Animated.Value(0))[0];
  const animate = (pressed: boolean) => {
    progress.stopAnimation();
    Animated.timing(progress, { toValue: pressed ? 1 : 0, duration: reduced ? 0 : FitAgentMotion.press,
      useNativeDriver: Platform.OS !== 'web' }).start();
  };
  return <Animated.View style={{ transform: [{ scale: reduced ? 1 : progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.98] }) }] }}>
    <Pressable accessibilityRole="button" accessibilityLabel={t(label)} accessibilityState={{ disabled }} disabled={disabled}
      onPress={onPress} onPressIn={() => animate(true)} onPressOut={() => animate(false)}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
      style={({ pressed }) => [styles.button, isSecondary ? styles.buttonSecondary : styles.buttonPrimary,
        hovered && !disabled && styles.hovered, focused && styles.focused,
        pressed && styles.pressed, disabled && styles.disabled]}>
      {icon ? <Animated.View accessible={false} pointerEvents="none" style={[styles.icon,
        isSecondary && styles.iconSecondary, { transform: icon === 'plus'
          ? [{ rotate: reduced ? '0deg' : progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }) }]
          : [{ translateX: reduced ? 0 : progress.interpolate({ inputRange: [0, 1], outputRange: [0, 3] }) }] }]}>
        <View style={styles.iconShine} /><Text style={[styles.iconText, isSecondary && styles.iconTextSecondary]}>{icon === 'plus' ? '+' : '↗'}</Text>
      </Animated.View> : null}
      <Text style={[styles.buttonText, isSecondary && styles.buttonTextSecondary]}>{t(label)}</Text>
    </Pressable>
  </Animated.View>;
}

const styles = StyleSheet.create({
  choice: { flexGrow: 1, flexBasis: '46%', minWidth: 220, padding: 18, gap: 10,
    borderWidth: 1, borderColor: FitAgentColors.borderStrong, borderRadius: 20, backgroundColor: FitAgentColors.input },
  choiceTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  choiceTitle: { color: FitAgentColors.text, fontSize: 16, fontWeight: '700', flexShrink: 1, lineHeight: 24 },
  choiceMark: { color: FitAgentColors.mint, fontSize: 21 },
  choiceDetail: { color: FitAgentColors.textMuted, fontSize: 13, lineHeight: 21 },
  card: { backgroundColor: FitAgentColors.card, borderRadius: FitAgentRadius.card, borderWidth: 1,
    borderColor: FitAgentColors.border, padding: 22, gap: 16, position: 'relative' },
  featured: { overflow: 'hidden', borderColor: FitAgentColors.borderStrong },
  field: { gap: 9 },
  label: { color: FitAgentColors.text, fontSize: 15, fontWeight: '600', lineHeight: 22 },
  input: { backgroundColor: FitAgentColors.background, borderWidth: 1, borderColor: FitAgentColors.borderStrong,
    borderRadius: FitAgentRadius.control, color: FitAgentColors.text, fontSize: 16, minHeight: 54,
    paddingHorizontal: 16, paddingVertical: 14 },
  inputError: { borderColor: FitAgentColors.error },
  error: { color: FitAgentColors.error, fontSize: 14, fontWeight: '600', lineHeight: 22 },
  chip: { backgroundColor: FitAgentColors.input, borderWidth: 1, borderColor: FitAgentColors.border,
    borderRadius: FitAgentRadius.control, paddingHorizontal: 15, paddingVertical: 12, minHeight: 46,
    justifyContent: 'center', flexShrink: 1 },
  chipSelected: { backgroundColor: FitAgentColors.mintSoft, borderColor: FitAgentColors.mint },
  chipText: { color: FitAgentColors.textMuted, fontSize: 14, fontWeight: '600', lineHeight: 21 },
  chipTextSelected: { color: FitAgentColors.mint, fontWeight: '800' },
  button: { borderRadius: FitAgentRadius.pill, paddingVertical: 14, paddingHorizontal: 20, minHeight: 58,
    flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  buttonPrimary: { backgroundColor: FitAgentColors.mint, borderColor: FitAgentColors.mint },
  buttonSecondary: { backgroundColor: FitAgentColors.input, borderColor: FitAgentColors.borderStrong },
  buttonText: { color: FitAgentColors.onAccent, fontSize: 16, fontWeight: '800', lineHeight: 23, flexShrink: 1, textAlign: 'center' },
  buttonTextSecondary: { color: FitAgentColors.silver },
  pressed: { opacity: 0.8 }, hovered: { borderColor: FitAgentColors.text },
  focused: { borderColor: FitAgentColors.text, borderWidth: 2 }, disabled: { opacity: 0.42 },
  icon: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#3FAEA8', borderWidth: 1,
    borderColor: '#AAEAE5', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  iconSecondary: { backgroundColor: FitAgentColors.border, borderColor: FitAgentColors.borderStrong },
  iconText: { color: FitAgentColors.onAccent, fontSize: 25, lineHeight: 29, fontWeight: '500' },
  iconTextSecondary: { color: FitAgentColors.silver },
  iconShine: { position: 'absolute', top: 1, left: 5, right: 5, height: 8, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.23)' },
});
