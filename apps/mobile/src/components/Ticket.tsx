// الطلب كإيصال: بطاقة بخط تثقيب بين رأسها وتفاصيلها، والحالة شارة ملونة
import { type ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { ORDER_STATUS_CUSTOMER_LABELS, ORDER_STATUS_TONE, type OrderStatus, type StatusTone } from '@retaj/shared';
import { AppText } from './AppText';
import { useColors } from '@/theme/theme';
import { fonts, paperShadow, radius, space } from '@/theme/tokens';

export function Ticket({ top, bottom, style }: { top: ReactNode; bottom?: ReactNode; style?: ViewStyle }) {
  const c = useColors();
  return (
    <View style={[styles.ticket, paperShadow, { backgroundColor: c.sheet }, style]}>
      <View style={styles.part}>{top}</View>
      {bottom ? (
        <>
          <Perforation />
          <View style={styles.part}>{bottom}</View>
        </>
      ) : null}
    </View>
  );
}

export function Perforation() {
  const c = useColors();
  return (
    <View style={styles.perfRow} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={[styles.notch, styles.notchStart, { backgroundColor: c.paper }]} />
      <View style={styles.dashes}>
        {Array.from({ length: 28 }).map((_, i) => (
          <View key={i} style={[styles.dash, { backgroundColor: c.ruleStrong }]} />
        ))}
      </View>
      <View style={[styles.notch, styles.notchEnd, { backgroundColor: c.paper }]} />
    </View>
  );
}

export function useToneColors(tone: StatusTone) {
  const c = useColors();
  return {
    neutral: { fg: c.muted, bg: c.raised },
    attention: { fg: c.attention, bg: c.accentSoft },
    info: { fg: c.info, bg: c.infoSoft },
    progress: { fg: c.primary, bg: c.primarySoft },
    success: { fg: c.success, bg: c.successSoft },
    danger: { fg: c.danger, bg: c.dangerSoft },
  }[tone];
}

/** شارة الحالة: نقطة ونص بلون الحالة على خلفية خفيفة */
export function StatusStamp({ status, size = 'md' }: { status: OrderStatus; size?: 'sm' | 'md' }) {
  const t = useToneColors(ORDER_STATUS_TONE[status]);
  return (
    <View
      accessibilityLabel={`الحالة: ${ORDER_STATUS_CUSTOMER_LABELS[status]}`}
      style={[styles.stamp, { backgroundColor: t.bg }, size === 'sm' && { paddingVertical: 2, paddingHorizontal: 8 }]}
    >
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.fg }} />
      <AppText color={t.fg} style={{ fontFamily: fonts.displayMedium, fontSize: size === 'md' ? 13.5 : 12, lineHeight: size === 'md' ? 20 : 18 }}>
        {ORDER_STATUS_CUSTOMER_LABELS[status]}
      </AppText>
    </View>
  );
}

const NOTCH = 18;
const styles = StyleSheet.create({
  ticket: { borderRadius: radius.sheet },
  part: { padding: space.lg, gap: space.sm },
  perfRow: { height: NOTCH, justifyContent: 'center' },
  dashes: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: NOTCH, overflow: 'hidden' },
  dash: { width: 6, height: 1.5, borderRadius: 1 },
  notch: { position: 'absolute', width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, top: 0 },
  notchStart: { start: -NOTCH / 2 },
  notchEnd: { end: -NOTCH / 2 },
  stamp: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
});
