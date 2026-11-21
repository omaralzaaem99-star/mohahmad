import { type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { AppText } from './AppText';
import { useColors } from '@/theme/theme';
import { paperShadow, radius, space } from '@/theme/tokens';

/** البطاقة: سطح أبيض بزوايا دائرية وظل ناعم فوق الخلفية الرمادية */
export function Sheet({ children, style, onPress, padded = true }: { children: ReactNode; style?: ViewStyle; onPress?: () => void; padded?: boolean; marks?: boolean }) {
  const c = useColors();
  const base = [styles.sheet, paperShadow, { backgroundColor: c.sheet }, padded && { padding: space.lg }, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [base, pressed && { backgroundColor: c.raised }]}>
      {children}
    </Pressable>
  );
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.section}>
      <AppText variant="title" style={{ flex: 1, fontSize: 18 }}>
        {title}
      </AppText>
      {action ? (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="link">
          <AppText variant="label" tone="primary">
            {action}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

/** خط فاصل؛ inset يبدأه بعد الأيقونة كما في قوائم الهاتف */
export function Divider({ inset }: { inset?: boolean }) {
  const c = useColors();
  return <View style={{ height: 1, backgroundColor: c.rule, marginStart: inset ? 64 : 0 }} />;
}

export function KeyValue({ label, value, strong }: { label: string; value: ReactNode; strong?: boolean }) {
  return (
    <View style={styles.kv}>
      <AppText variant="body" tone="muted" style={{ flex: 1 }}>
        {label}
      </AppText>
      {typeof value === 'string' ? <AppText variant={strong ? 'bodyStrong' : 'body'}>{value}</AppText> : value}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { borderRadius: radius.sheet },
  section: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: -space.xs },
  kv: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 28 },
});
