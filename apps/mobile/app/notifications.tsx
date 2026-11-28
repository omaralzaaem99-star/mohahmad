import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { timeAgo, type AppNotification } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Sheet } from '@/components/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { qk, useCategories, useNotifications } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { openBanner } from '@/lib/nav';
import { publicImageUrl, supabase } from '@/lib/supabase';
import { useColors } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';

const ICONS = { order_received: 'receipt-outline', order_status: 'sync-outline', quote: 'pricetag-outline', message: 'chatbubble-ellipses-outline', system: 'megaphone-outline', announcement: 'megaphone-outline', styli: 'shirt-outline' } as const;

export default function Notifications() {
  const c = useColors();
  const qc = useQueryClient();
  const { user } = useAuth();
  const q = useNotifications();
  const cats = useCategories();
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
              onPress={() => openNotification(n, cats.data)}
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
                {n.data?.image_path ? (
                  <Image
                    source={{ uri: publicImageUrl(n.data.image_path) ?? undefined }}
                    style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: radius.control, marginTop: space.xs, backgroundColor: c.paper }}
                    contentFit="cover"
                    accessibilityIgnoresInvertColors
                  />
                ) : null}
                {hasLink(n) ? (
                  <AppText variant="label" tone="primary">
                    اضغط للتفاصيل
                  </AppText>
                ) : null}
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

function hasLink(n: AppNotification) {
  return n.type === 'announcement' && !!n.data?.link_type && n.data.link_type !== 'none';
}

/** الضغط على إشعار: الطلب، أو صفحة Pro، أو وجهة الإعلان إن حددها المكتب */
function openNotification(n: AppNotification, categories: Parameters<typeof openBanner>[1]) {
  if (n.type === 'announcement') {
    if (hasLink(n)) openBanner({ link_type: n.data.link_type!, link_value: n.data.link_value ?? null }, categories);
    return;
  }
  if (n.data?.screen === 'pro') return router.push('/pro');
  if (n.data?.screen === 'styli') return router.push('/styli');
  if (n.data?.order_id) router.push({ pathname: '/order/[id]', params: { id: n.data.order_id } });
}
