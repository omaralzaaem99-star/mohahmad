import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { useColors } from '@/theme/theme';
import { radius } from '@/theme/tokens';

export function Stepper({ value, onChange, min = 1, max = 999, label = 'الكمية' }: { value: number; onChange: (v: number) => void; min?: number; max?: number; label?: string }) {
  const c = useColors();
  const btn = (icon: 'add' | 'remove', next: number, disabled: boolean, a11y: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      disabled={disabled}
      onPress={() => onChange(next)}
      hitSlop={6}
      style={({ pressed }) => [styles.btn, { backgroundColor: pressed ? c.ruleStrong : c.raised, opacity: disabled ? 0.35 : 1 }]}
    >
      <Ionicons name={icon} size={20} color={c.primary} />
    </Pressable>
  );
  return (
    <View accessibilityLabel={`${label}: ${value}`} style={[styles.wrap, { borderColor: c.ruleStrong, backgroundColor: c.sheet }]}>
      {btn('add', Math.min(max, value + 1), value >= max, 'زيادة')}
      <AppText variant="number" align="center" style={{ minWidth: 36 }}>
        {String(value)}
      </AppText>
      {btn('remove', Math.max(min, value - 1), value <= min, 'إنقاص')}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderRadius: radius.control, padding: 3, alignSelf: 'flex-start' },
  btn: { width: 40, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
