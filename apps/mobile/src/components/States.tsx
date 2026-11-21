import { ActivityIndicator, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { toArabicError } from '@retaj/shared';
import { AppText } from './AppText';
import { Button } from './Button';
import { useColors } from '@/theme/theme';
import { space } from '@/theme/tokens';

export function Loading({ label = 'جارٍ التحميل…' }: { label?: string }) {
  const c = useColors();
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} style={{ paddingVertical: 48, alignItems: 'center', gap: 12 }}>
      <ActivityIndicator color={c.primary} size="large" />
      <AppText variant="caption" tone="muted" align="center">
        {label}
      </AppText>
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const c = useColors();
  return (
    <View style={{ paddingVertical: 40, alignItems: 'center', gap: space.md }}>
      <Ionicons name="alert-circle-outline" size={40} color={c.danger} />
      <AppText variant="bodyStrong" align="center">
        {toArabicError(error, 'تعذر تحميل البيانات.')}
      </AppText>
      {onRetry ? <Button title="إعادة المحاولة" variant="outline" size="md" full={false} onPress={onRetry} /> : null}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
  onAction,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body?: string;
  action?: string;
  onAction?: () => void;
}) {
  const c = useColors();
  return (
    <View style={{ paddingVertical: 48, paddingHorizontal: space.lg, alignItems: 'center', gap: space.md }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: c.sheet, borderWidth: 1, borderColor: c.rule, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={32} color={c.primary} />
      </View>
      <AppText variant="heading" align="center">
        {title}
      </AppText>
      {body ? (
        <AppText variant="body" tone="muted" align="center">
          {body}
        </AppText>
      ) : null}
      {action ? <Button title={action} size="md" full={false} onPress={onAction} /> : null}
    </View>
  );
}
