import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '@/components/AppText';
import { useColors } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';

/** صورة التنسيقة المولّدة: شخصية مجسمة لابسة قطع الطالب (نسبة 2:3) */
export function OutfitLook({ uri, path, width, onPress }: { uri: string | undefined; path: string; width: number; onPress?: () => void }) {
  const c = useColors();
  const height = Math.round(width * 1.5);
  return (
    <Pressable
      disabled={!onPress || !uri}
      onPress={onPress}
      accessibilityRole={onPress && uri ? 'imagebutton' : undefined}
      accessibilityLabel={onPress && uri ? 'كبّر صورة التنسيقة' : undefined}
      style={[styles.frame, { width, height, backgroundColor: c.raised, borderColor: c.rule }]}
    >
      {uri ? (
        <Image
          source={{ uri, cacheKey: path }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={200}
          accessibilityLabel="صورة التنسيقة على شخصية مجسمة"
        />
      ) : (
        <ActivityIndicator color={c.primary} />
      )}
    </Pressable>
  );
}

/** الصورة بعدها تتجهز (تاخذ دقيقة أو دقيقتين) */
export function OutfitLookPending({ compact }: { compact?: boolean }) {
  const c = useColors();
  return (
    <View style={[styles.pending, { backgroundColor: c.primarySoft }]}>
      <ActivityIndicator size="small" color={c.primary} />
      <AppText variant="caption" tone="primary" style={{ flex: 1 }}>
        {compact ? 'الصورة تتجهز…' : 'نرسم لك التنسيقة على شخصية مجسمة… تاخذ دقيقة أو دقيقتين.'}
      </AppText>
      {compact ? null : <Ionicons name="sparkles-outline" size={18} color={c.primary} />}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: radius.control, overflow: 'hidden', borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pending: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.control },
});
