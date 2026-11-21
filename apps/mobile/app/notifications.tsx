import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { timeAgo } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Sheet } from '@/components/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { qk, useNotifications } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { useColors } from '@/theme/theme';
import { space } from '@/theme/tokens';

const ICONS = { order_received: 'receipt-outline', order_status: 'sync-outline', quote: 'pricetag-outline', message: 'chatbubble-ellipses-outline', system: 'megaphone-outline' } as const;

export default function Notifications() {
  const c = useColors();
  const qc = useQueryClient();
  const { user } = useAuth();
  const q = useNotifications();
  const unreadIds = q.data?.filter((n) => !n.read_at).map((n) => n.id) ?? [];

  // فتح المركز يعلّم الإشعارات مقروءة (بعد عرضها بلون مميز)
  useEffect(() => {
    if (!unreadIds.length) return;
    const t = setTimeout(() => {
      supabase.rpc('mark_notifications_read', { p_ids: unreadIds }).then(() => qc.invalidateQueries({ queryKey: qk.notifications(user?.id) }));
    }, 1500);
    return () => clearTimeout(t);
  }, [unreadIds.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Screen back title="الإشعارات" refreshing={q.isRefetching} onRefresh={q.refetch}>
      {!user ? (
        <EmptyState icon="notifications-off-outline" title="سجّل الدخول لترى إشعاراتك" />
      ) : q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.refetch} />
      ) : !q.data?.length ? (
        <EmptyState icon="notifications-outline" title="لا توجد إشعارات بعد" body="نبلغك هنا بكل تحديث على طلباتك." />
      ) : (
        <Sheet padded={false}>
          {q.data.map((n, i) => (
            <Pressable
              key={n.id}
              accessibilityRole="button"
              onPress={() => (n.data?.screen === 'pro' ? router.push('/pro') : n.data?.order_id && router.push({ pathname: '/order/[id]', params: { id: n.data.order_id } }))}
              style={({ pressed }) => ({
                flexDirection: 'row',
                gap: space.md,
                padding: space.lg,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: c.rule,
                backgroundColor: pressed ? c.paper : !n.read_at ? c.accentSoft : 'transparent',
              })}
            >
              <Ionicons name={ICONS[n.type] ?? 'notifications-outline'} size={22} color={c.primary} />
              <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="bodyStrong">{n.title}</AppText>
                <AppText variant="body" tone="muted">
                  {n.body}
                </AppText>
                <AppText variant="caption" tone="faint">
                  {timeAgo(n.created_at)}
                </AppText>
              </View>
            </Pressable>
          ))}
        </Sheet>
      )}
    </Screen>
  );
}
