import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FitAgentColors as C } from '@/constants/fitagent-theme';

// Hide visually rather than unmounting: forms/effects keep their identity.
export function KeptPanel({ visible, children }: { visible: boolean; children: ReactNode }) {
  return <View style={{ display: visible ? 'flex' : 'none', gap: 14 }}
    accessibilityElementsHidden={!visible} importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}>
    {children}
  </View>;
}

export function Disclosure({ title, children, initiallyOpen = false, header, compact = false }: { title: string; children: ReactNode; initiallyOpen?: boolean; header?: ReactNode; compact?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  const [focused, setFocused] = useState(false);
  return <View style={s.section}>
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: open }} aria-expanded={open}
      onPress={() => setOpen(value => !value)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => [s.header, compact && s.compactHeader, focused && s.focused, pressed && { opacity: 0.75 }]}>
      <View style={{ flex: 1 }}>{header ?? <Text style={s.title}>{title}</Text>}</View><Text style={s.mark} accessible={false}>{open ? '−' : '+'}</Text>
    </Pressable>
    <KeptPanel visible={open}>{children}</KeptPanel>
  </View>;
}
const s = StyleSheet.create({
  section: { gap: 10 }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 12, minHeight: 48, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: C.border },
  compactHeader: { padding: 4, minHeight: 48, borderColor: 'transparent' },
  focused: { borderColor: C.mint }, title: { color: C.text, fontSize: 14, fontWeight: '700', flexShrink: 1, lineHeight: 22 },
  mark: { color: C.mint, fontSize: 22 },
});
