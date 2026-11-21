import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { FULFILLMENT_LABELS, formatDate, formatIQD } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText, LtrText } from '@/components/AppText';
import { Segmented } from '@/components/Chip';
import { StatusStamp, Ticket } from '@/components/Ticket';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { CartButton } from '@/components/Misc';
import { useMyOrders } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { space } from '@/theme/tokens';

const DONE = ['completed', 'cancelled'];

export default function Orders() {
  const { session } = useAuth();
  const [tab, setTab] = useState<'current' | 'past'>('current');
  const orders = useMyOrders();

  if (!session) {
    return (
      <Screen inTabs title="طلباتي" right={<CartButton />}>
        <EmptyState
          icon="receipt-outline"
          title="سجّل الدخول لترى طلباتك"
          body="ادخل برقم هاتفك أو ببريدك الإلكتروني وكلمة المرور."
          action="تسجيل الدخول / إنشاء حساب"
          onAction={() => router.push({ pathname: '/auth/phone', params: { redirect: '/orders' } })}
        />
      </Screen>
    );
  }

  const list = (orders.data ?? []).filter((o) => (tab === 'current' ? !DONE.includes(o.status) : DONE.includes(o.status)));

  return (
    <Screen inTabs title="طلباتي" right={<CartButton />} refreshing={orders.isRefetching} onRefresh={orders.refetch}>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'current', label: 'الحالية' },
          { value: 'past', label: 'السابقة' },
        ]}
      />
      {orders.isLoading ? (
        <Loading />
      ) : orders.error ? (
        <ErrorState error={orders.error} onRetry={orders.refetch} />
      ) : list.length === 0 ? (
        <EmptyState
          icon={tab === 'current' ? 'print-outline' : 'archive-outline'}
          title={tab === 'current' ? 'لا توجد طلبات جارية' : 'لا توجد طلبات سابقة'}
          body={tab === 'current' ? 'ارفع ملفًا للطباعة أو اختر من الأقسام.' : undefined}
          action={tab === 'current' ? 'ارفع ملفك' : undefined}
          onAction={() => router.push('/print')}
        />
      ) : (
        <View style={{ gap: space.md }}>
          {list.map((o) => (
            <Pressable
              key={o.id}
              accessibilityRole="button"
              accessibilityLabel={`طلب ${o.order_number}`}
              onPress={() => router.push({ pathname: '/order/[id]', params: { id: o.id } })}
            >
              <Ticket
                top={
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <LtrText variant="number">{o.order_number}</LtrText>
                      <AppText variant="caption" tone="muted">
                        {formatDate(o.created_at)} — {FULFILLMENT_LABELS[o.fulfillment]}
                      </AppText>
                    </View>
                    <StatusStamp status={o.status} />
                  </View>
                }
                bottom={
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                    <AppText variant="body" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
                      {o.order_items.length} {o.order_items.length === 1 ? 'عنصر' : 'عناصر'}: {o.order_items.map((i) => i.name_snapshot).join('، ')}
                    </AppText>
                    <AppText variant="bodyStrong">{o.total_is_final ? formatIQD(o.total_iqd) : 'بانتظار التسعير'}</AppText>
                  </View>
                }
              />
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}
