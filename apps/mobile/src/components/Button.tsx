import { ActivityIndicator, Pressable, StyleSheet, View, type PressableProps, type ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { useColors } from '@/theme/theme';
import { radius, shade } from '@/theme/tokens';

type Variant = 'primary' | 'accent' | 'outline' | 'ghost' | 'danger';

interface Props extends Omit<PressableProps, 'style' | 'children'> {
  title: string;
  variant?: Variant;
  size?: 'lg' | 'md' | 'sm';
  loading?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: ViewStyle;
  full?: boolean;
}

export function Button({ title, variant = 'primary', size = 'lg', loading, disabled, icon, style, full = true, onPress, ...rest }: Props) {
  const c = useColors();
  const palette: Record<Variant, { bg: string; fg: string; border: string; pressed: string }> = {
    primary: { bg: c.primary, fg: c.onPrimary, border: c.primary, pressed: shade(c.primary, -0.14) },
    accent: { bg: c.accentFill, fg: c.onAccent, border: c.accentFill, pressed: shade(c.accentFill, -0.12) },
    outline: { bg: c.sheet, fg: c.primary, border: c.ruleStrong, pressed: c.raised },
    ghost: { bg: 'transparent', fg: c.primary, border: 'transparent', pressed: c.raised },
    danger: { bg: 'transparent', fg: c.danger, border: c.danger, pressed: c.dangerSoft },
  };
  const p = palette[variant];
  const height = size === 'lg' ? 54 : size === 'md' ? 46 : 38;
  const isDisabled = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      accessibilityLabel={title}
      disabled={isDisabled}
      onPress={(e) => {
        Haptics.selectionAsync().catch(() => undefined);
        onPress?.(e);
      }}
      style={({ pressed }) => [
        styles.base,
        {
          height,
          backgroundColor: pressed ? p.pressed : p.bg,
          borderColor: p.border,
          opacity: isDisabled && !loading ? 0.45 : 1,
          alignSelf: full ? 'stretch' : 'flex-start',
          paddingHorizontal: size === 'sm' ? 14 : 20,
        },
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <View style={styles.row}>
          {icon ? <Ionicons name={icon} size={size === 'sm' ? 16 : 20} color={p.fg} /> : null}
          <AppText variant={size === 'sm' ? 'label' : 'bodyStrong'} color={p.fg} align="center">
            {title}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  color,
  badge,
  tone = 'paper',
}: {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  label: string;
  color?: string;
  badge?: number;
  /** paper: فوق الأسطح الفاتحة (الافتراضي) — press: فوق سطح داكن */
  tone?: 'press' | 'paper';
}) {
  const c = useColors();
  const onPressBand = tone === 'press';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        styles.icon,
        onPressBand
          ? { backgroundColor: pressed ? c.press : c.pressRaised, borderColor: c.pressRaised }
          : { backgroundColor: pressed ? c.raised : c.sheet, borderColor: c.rule },
      ]}
    >
      <Ionicons name={icon} size={22} color={color ?? (onPressBand ? c.pressText : c.inkText)} />
      {badge ? (
        <View style={[styles.badge, { backgroundColor: c.accentFill, borderColor: onPressBand ? c.press : c.paper }]}>
          <AppText variant="label" color={c.onAccent} align="center" style={{ fontSize: 11, lineHeight: 16 }}>
            {badge > 99 ? '99+' : String(badge)}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.control, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  icon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  badge: {
    position: 'absolute',
    top: -4,
    end: -4,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
});
