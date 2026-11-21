import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { useColors } from '@/theme/theme';
import { paperShadow, radius } from '@/theme/tokens';

export function Chip({
  label,
  selected,
  onPress,
  disabled,
  swatch,
  trailing,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  swatch?: string | null;
  trailing?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? c.primary : pressed ? c.raised : c.sheet,
          borderColor: selected ? c.primary : c.ruleStrong,
          opacity: disabled ? 0.4 : 1,
        },
      ]}
    >
      {swatch ? <View style={[styles.swatch, { backgroundColor: swatch, borderColor: selected ? c.onPrimary : c.ruleStrong }]} /> : null}
      <AppText variant="label" color={selected ? c.onPrimary : c.inkText}>
        {label}
      </AppText>
      {trailing ? (
        <AppText variant="caption" color={selected ? c.onPrimary : c.muted} style={selected ? { opacity: 0.8 } : undefined}>
          {trailing}
        </AppText>
      ) : null}
    </Pressable>
  );
}

export function ChipRow({ children, scroll }: { children: React.ReactNode; scroll?: boolean }) {
  if (scroll)
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
        {children}
      </ScrollView>
    );
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
}

/** اختيار بين خيارين أو ثلاثة بعرض كامل */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string; disabled?: boolean }[];
  onChange: (v: T) => void;
}) {
  const c = useColors();
  return (
    <View accessibilityRole="radiogroup" style={[styles.seg, { backgroundColor: c.raised, borderColor: c.raised }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: active, disabled: !!o.disabled }}
            disabled={o.disabled}
            onPress={() => onChange(o.value)}
            style={[styles.segItem, active && [{ backgroundColor: c.sheet, borderColor: c.sheet }, paperShadow], o.disabled && { opacity: 0.35 }]}
          >
            <AppText variant="label" align="center" tone={active ? 'primary' : 'muted'}>
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

export function CheckRow({ label, checked, onToggle, trailing }: { label: string; checked: boolean; onToggle: () => void; trailing?: string }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={onToggle} style={styles.check}>
      <View style={[styles.box, { borderColor: checked ? c.primary : c.ruleStrong, backgroundColor: checked ? c.primary : c.raised }]}>
        {checked ? <Ionicons name="checkmark" size={16} color={c.onPrimary} /> : null}
      </View>
      <AppText variant="body" style={{ flex: 1 }}>
        {label}
      </AppText>
      {trailing ? (
        <AppText variant="label" tone="muted">
          {trailing}
        </AppText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  swatch: { width: 14, height: 14, borderRadius: 7, borderWidth: 1 },
  seg: { flexDirection: 'row', padding: 4, borderRadius: radius.control, borderWidth: 1, gap: 4 },
  segItem: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  check: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
