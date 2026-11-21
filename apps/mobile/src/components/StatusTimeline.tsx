import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  ORDER_STATUS_CUSTOMER_LABELS,
  formatDateTime,
  orderJourney,
  type Fulfillment,
  type OrderStatus,
  type OrderStatusHistory,
} from '@retaj/shared';
import { AppText } from './AppText';
import { useColors } from '@/theme/theme';

/** مسار الطلب: الخطوات المنجزة بالحبر، الحالية بحلقة ذهبية، القادمة باهتة */
export function StatusTimeline({ status, fulfillment, history }: { status: OrderStatus; fulfillment: Fulfillment; history: OrderStatusHistory[] }) {
  const c = useColors();
  const steps = orderJourney(fulfillment);
  const reached = new Map<OrderStatus, string>();
  for (const h of [...history].sort((a, b) => a.id - b.id)) reached.set(h.to_status, h.created_at);

  if (status === 'cancelled') {
    const at = reached.get('cancelled');
    return (
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Ionicons name="close-circle" size={24} color={c.danger} />
        <AppText variant="bodyStrong" tone="danger">
          أُلغي الطلب {at ? `— ${formatDateTime(at)}` : ''}
        </AppText>
      </View>
    );
  }

  const currentIdx = status === 'awaiting_customer_approval' ? 0 : steps.indexOf(status);
  return (
    <View accessibilityRole="list">
      {steps.map((s, i) => {
        const done = i < currentIdx || status === 'completed';
        const current = i === currentIdx && status !== 'completed';
        const last = i === steps.length - 1;
        const label = current && status === 'awaiting_customer_approval' ? ORDER_STATUS_CUSTOMER_LABELS.awaiting_customer_approval : ORDER_STATUS_CUSTOMER_LABELS[s];
        return (
          <View key={s} style={{ flexDirection: 'row', gap: 12 }} accessibilityLabel={`${label}${done ? ' — تم' : current ? ' — الآن' : ''}`}>
            <View style={{ alignItems: 'center', width: 24 }}>
              <View
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 10,
                  marginTop: 4,
                  backgroundColor: done ? c.primary : c.sheet,
                  borderWidth: current ? 4 : 2,
                  borderColor: done ? c.primary : current ? c.accent : c.ruleStrong,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {done ? <Ionicons name="checkmark" size={12} color={c.onPrimary} /> : null}
              </View>
              {!last ? <View style={{ width: 2, flex: 1, minHeight: 22, backgroundColor: done ? c.primary : c.rule }} /> : null}
            </View>
            <View style={{ flex: 1, paddingBottom: last ? 0 : 14 }}>
              <AppText variant={current ? 'bodyStrong' : 'body'} tone={done || current ? 'default' : 'faint'}>
                {label}
              </AppText>
              {reached.get(s) && (done || current) ? (
                <AppText variant="caption" tone="muted">
                  {formatDateTime(reached.get(s))}
                </AppText>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}
