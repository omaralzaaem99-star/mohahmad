import { View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { formatIQD, proPct, proUnitDiscount, type ProItemRef } from '@retaj/shared';
import { AppText } from './AppText';
import { Button } from './Button';
import { useColors } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';
import { useProPricing, useStoreSettings } from '@/lib/api';

/**
 * سعر Pro بجانب السعر العادي — للعرض فقط، والخادم يحسب السعر النهائي عند تأكيد الطلب.
 *   unit = سعر الوحدة العادي (أو سعر مهمة الطباعة كاملة)، null = يُحدد بعد المراجعة
 */
export function useProLine(item: ProItemRef, unit: number | null, quantity = 1) {
  const { terms, mode, pending } = useProPricing();
  const pct = proPct(terms, item);
  const reviewed = unit == null;
  const discount = !reviewed && pct > 0 ? proUnitDiscount(unit, pct) * quantity : 0;
  return {
    mode,
    pending,
    pct,
    reviewed,
    quoteDiscount: !!terms?.quote_discount,
    regular: reviewed ? null : unit * quantity,
    pro: reviewed ? null : unit * quantity - discount,
    discount,
  };
}

/** للبطاقات: سطر صغير تحت السعر العادي */
export function ProPriceTag({ item, unit, quantity = 1, prefix }: { item: ProItemRef; unit: number | null; quantity?: number; prefix?: string }) {
  const c = useColors();
  const l = useProLine(item, unit, quantity);
  if (l.mode === 'none' || l.reviewed) return null;
  if (l.pct === 0) {
    return (
      <AppText variant="caption" tone="faint" numberOfLines={1}>
        غير مشمول بخصم Pro
      </AppText>
    );
  }
  // سعر Pro مظلَّل بقلم التظليل الذهبي
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: c.accentSoft, borderRadius: 3, paddingHorizontal: 6 }}>
      <Ionicons name="sparkles" size={13} color={c.accent} />
      <AppText variant="label" tone="accent" numberOfLines={1}>
        {`Pro ${prefix ?? ''}${formatIQD(l.pro)}`}
      </AppText>
    </View>
  );
}

/** لصفحات التفاصيل والطباعة: السعران ونسبة التوفير وسياسة الاستفادة */
export function ProPriceBlock({ item, unit, quantity = 1, from }: { item: ProItemRef; unit: number | null; quantity?: number; from?: boolean }) {
  const c = useColors();
  const l = useProLine(item, unit, quantity);
  if (l.mode === 'none') return null;
  const prefix = from ? 'من ' : '';

  const box = { borderRadius: radius.sheet, borderWidth: 1, borderColor: c.accentSoft, backgroundColor: c.accentSoft, padding: space.md, gap: 4 } as const;

  if (l.reviewed) {
    return (
      <View style={box} accessibilityRole="summary">
        <AppText variant="bodyStrong">يُحدد السعر بعد المراجعة</AppText>
        <AppText variant="caption" tone="muted">
          {l.pct > 0 && l.quoteDiscount
            ? `يُطبق خصم Pro ${l.pct}% على السعر الذي يحدده المكتب بعد المراجعة.`
            : 'السعر بعد المراجعة غير مشمول بخصم Pro.'}
        </AppText>
        <ProCta mode={l.mode} pending={l.pending} show={l.pct > 0 && l.quoteDiscount} />
      </View>
    );
  }

  if (l.pct === 0) {
    return (
      <View style={[box, { borderColor: c.rule, backgroundColor: c.sheet }]}>
        <AppText variant="caption" tone="muted">
          غير مشمولة بخصم Pro — السعر العادي {prefix}{formatIQD(l.regular)}
        </AppText>
      </View>
    );
  }

  return (
    <View style={box} accessibilityLabel={`السعر العادي ${prefix}${formatIQD(l.regular)}، سعر Pro ${prefix}${formatIQD(l.pro)}، وفّر ${l.pct}% مع Pro`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
        <AppText variant="body" tone="muted">السعر العادي</AppText>
        <AppText variant="number" tone="muted">{prefix}{formatIQD(l.regular)}</AppText>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
        <AppText variant="bodyStrong" tone="accent">سعر Pro</AppText>
        <AppText variant="number" tone="accent">{prefix}{formatIQD(l.pro)}</AppText>
      </View>
      <AppText variant="label" tone="accent">وفّر {l.pct}% مع Pro</AppText>
      {l.mode === 'active' ? (
        <AppText variant="caption" tone="success">أنت مشترك في Pro: سيُطبق سعر Pro على طلبك.</AppText>
      ) : null}
      <ProCta mode={l.mode} pending={l.pending} show />
    </View>
  );
}

function ProCta({ mode, pending, show }: { mode: 'active' | 'offer' | 'none'; pending: boolean; show: boolean }) {
  const online = !!useStoreSettings().data?.online_payment_active;
  if (mode !== 'offer' || !show) return null;
  if (pending) {
    return online ? (
      <Button title="ادفع اشتراك Pro ليتفعّل السعر" variant="accent" size="sm" icon="card-outline" onPress={() => router.push('/pro')} style={{ marginTop: 6 }} />
    ) : (
      <AppText variant="caption" tone="muted">
        طلب اشتراكك بانتظار الدفع في المحل. يتفعّل السعر بعد تأكيد الإدارة.
      </AppText>
    );
  }
  return <Button title="اشترك في Pro واستفد من السعر" variant="accent" size="sm" icon="sparkles" onPress={() => router.push('/pro')} style={{ marginTop: 6 }} />;
}
