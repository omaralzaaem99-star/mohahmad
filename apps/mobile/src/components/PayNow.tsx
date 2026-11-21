import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatIQD } from '@retaj/shared';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Notice } from '@/components/Misc';
import { usePayNow, type PayTarget } from '@/lib/pay';
import { useColors } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';

/** بطاقة «ادفع الآن» عبر SwiftPay لطلب أو لاشتراك Pro */
export function PayNowCard({ target, amount, title, note }: { target: PayTarget; amount: number; title?: string; note?: string }) {
  const c = useColors();
  const { pay, state, error, checkAgain } = usePayNow(target);

  if (state === 'paid') {
    return (
      <View style={{ borderRadius: radius.sheet, backgroundColor: c.successSoft, padding: space.lg, flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
        <Ionicons name="checkmark-circle" size={22} color={c.success} />
        <AppText variant="bodyStrong" style={{ flex: 1 }}>تم استلام الدفع. شكرًا لك!</AppText>
      </View>
    );
  }

  return (
    <View style={{ borderRadius: radius.sheet, borderWidth: 2, borderColor: c.primary, backgroundColor: c.sheet, padding: space.lg, gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="card-outline" size={22} color={c.primary} />
        <AppText variant="heading" style={{ flex: 1 }}>{title ?? 'الدفع الإلكتروني'}</AppText>
        <AppText variant="heading" color={c.primary}>{formatIQD(amount)}</AppText>
      </View>
      <AppText variant="caption" tone="muted">
        {note ?? 'ادفع بالبطاقة عبر بوابة SwiftPay الآمنة. يتأكد الدفع تلقائيًا خلال لحظات.'}
      </AppText>
      {error ? <Notice tone="danger" icon="alert-circle-outline">{error}</Notice> : null}
      {state === 'checking' ? (
        <>
          <Notice tone="info" icon="time-outline">بانتظار تأكيد الدفع من البوابة… إن أكملت الدفع سيتحدث هنا تلقائيًا.</Notice>
          <Button title="فتح صفحة الدفع مجددًا" variant="outline" size="md" onPress={pay} />
          <Button title="تحقق الآن" variant="ghost" size="md" onPress={checkAgain} />
        </>
      ) : (
        <Button title={`ادفع الآن ${formatIQD(amount)}`} icon="lock-closed" onPress={pay} loading={state === 'opening'} />
      )}
    </View>
  );
}
