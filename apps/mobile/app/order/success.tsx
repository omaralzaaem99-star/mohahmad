import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { formatIQD } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText, LtrText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Ticket } from '@/components/Ticket';
import { PayNowCard } from '@/components/PayNow';
import { useColors } from '@/theme/theme';
import { fonts, space } from '@/theme/tokens';

export default function OrderSuccess() {
  const c = useColors();
  const { id, number, quote, total, saved, online, final } = useLocalSearchParams<{ id: string; number: string; quote?: string; total?: string; saved?: string; online?: string; final?: string }>();
  const payNow = online === '1' && final !== '0' && quote !== '1';
  const needsQuote = quote === '1';
  const totalIqd = total ? Number(total) : NaN;
  const savedIqd = saved ? Number(saved) : 0;

  return (
    <Screen
      footer={
        <>
          <Button title="تتبع الطلب" icon="receipt-outline" onPress={() => router.replace({ pathname: '/order/[id]', params: { id } })} />
          <Button title="العودة للرئيسية" variant="ghost" size="md" onPress={() => router.replace('/')} />
        </>
      }
    >
      <View style={{ alignItems: 'center', gap: space.md, paddingTop: space.xxl }}>
        <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: c.successSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="checkmark" size={46} color={c.success} />
        </View>
        <AppText variant="display" align="center">
          استلمنا طلبك
        </AppText>
      </View>
      <Ticket
        top={
          <View style={{ alignItems: 'center', gap: 4 }}>
            <AppText variant="caption" tone="muted" align="center">
              رقم الطلب
            </AppText>
            <LtrText align="center" color={c.primary} style={{ fontFamily: fonts.display, fontSize: 32, lineHeight: 44 }}>
              {number ?? ''}
            </LtrText>
          </View>
        }
        bottom={
          <View style={{ gap: space.sm }}>
            {!needsQuote && Number.isFinite(totalIqd) ? (
              <AppText variant="heading" align="center">{`المبلغ المطلوب: ${formatIQD(totalIqd)}`}</AppText>
            ) : null}
            {savedIqd > 0 ? (
              <AppText variant="bodyStrong" tone="accent" align="center">{`وفّرت ${formatIQD(savedIqd)} مع Pro`}</AppText>
            ) : null}
            <AppText variant="body" tone="muted" align="center">
              {needsQuote
                ? online === '1'
                  ? 'بعض العناصر تحتاج مراجعة سعر. نرسل لك عرض سعر قريبًا، وبعد موافقتك تدفع إلكترونيًا من صفحة الطلب.'
                  : 'بعض العناصر تحتاج مراجعة سعر. نرسل لك عرض سعر قريبًا، ولا نبدأ قبل موافقتك.'
                : payNow
                  ? 'ادفع الآن ليبدأ المكتب بتجهيز طلبك.'
                  : 'يراجع المكتب طلبك الآن، ونبلغك بكل تحديث حتى يجهز.'}
            </AppText>
          </View>
        }
      />
      {payNow && id && Number.isFinite(totalIqd) && totalIqd > 0 ? (
        <PayNowCard target={{ kind: 'order', id }} amount={totalIqd} title="ادفع طلبك" />
      ) : null}
    </Screen>
  );
}
