import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import {
  describeFreeDelivery,
  formatIQD,
  formatPhoneForDisplay,
  freeDeliveryFor,
  isNetworkError,
  normalizePhone,
  placeOrderSchema,
  firstError,
  toArabicError,
  type Fulfillment,
  type PlaceOrderResult,
} from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText, LtrText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Segmented } from '@/components/Chip';
import { Divider, KeyValue, Sheet } from '@/components/Sheet';
import { Notice } from '@/components/Misc';
import { Loading } from '@/components/States';
import { useAddresses, useProPricing, useStoreSettings, useZones, qk } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cartProSummary, itemLineEstimate, itemProEstimate, toPayloadItems, useCart } from '@/lib/cart';
import { supabase } from '@/lib/supabase';
import { registerForPush } from '@/lib/push';
import { useColors } from '@/theme/theme';
import { space } from '@/theme/tokens';

export default function Checkout() {
  const c = useColors();
  const qc = useQueryClient();
  const { profile, session } = useAuth();
  const settings = useStoreSettings();
  const online = !!settings.data?.online_payment_active;
  const zones = useZones();
  const addresses = useAddresses();
  const items = useCart((s) => s.items);
  const ensureOrderKey = useCart((s) => s.ensureOrderKey);
  const clearCart = useCart((s) => s.clear);
  const bindOwner = useCart((s) => s.bindOwner);

  const pickup = settings.data?.pickup_enabled ?? true;
  const delivery = settings.data?.delivery_enabled ?? false;
  const [mode, setMode] = useState<Fulfillment>('pickup');
  const [addressId, setAddressId] = useState<string | null>(null);
  const [recipientPhone, setRecipientPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [step, setStep] = useState<'details' | 'review'>('details');
  const [error, setError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);

  useEffect(() => {
    if (!pickup && delivery) setMode('delivery');
  }, [pickup, delivery]);

  useEffect(() => {
    if (!addressId && addresses.data?.length) setAddressId((addresses.data.find((a) => a.is_default) ?? addresses.data[0])!.id);
  }, [addresses.data, addressId]);

  const address = addresses.data?.find((a) => a.id === addressId);
  const zone = zones.data?.find((z) => z.id === address?.zone_id && z.is_active);
  const pro = useProPricing();
  const proActive = pro.mode === 'active';
  const sum = cartProSummary(items, pro.terms);
  const proDiscount = proActive ? sum.discount : 0;
  const afterDiscount = sum.subtotal - proDiscount;
  const fee = mode === 'delivery' ? (zone?.fee_iqd ?? 0) : 0;
  // للعرض فقط: الخادم يتحقق من الاشتراك والمنطقة والحد الأدنى عند التأكيد
  const fd = proActive && mode === 'delivery' ? freeDeliveryFor(pro.terms, zone?.id, afterDiscount) : null;
  const deliveryDiscount = fd?.state === 'free' ? fee : 0;
  const finalTotal = afterDiscount + fee - deliveryDiscount;
  const altPhone = useMemo(() => (recipientPhone.trim() ? normalizePhone(recipientPhone) : null), [recipientPhone]);

  if (!session) return <Screen back title="إتمام الطلب"><Loading /></Screen>;
  if (items.length === 0 && !placing) {
    return (
      <Screen back title="إتمام الطلب">
        <Notice>السلة فارغة.</Notice>
      </Screen>
    );
  }

  const toReview = () => {
    setError(null);
    if (mode === 'delivery') {
      if (!address) return setError('اختر عنوان التوصيل أو أضف عنوانًا.');
      if (!zone) return setError('منطقة هذا العنوان غير متاحة للتوصيل حاليًا. عدّل العنوان أو اختر الاستلام.');
    }
    if (altPhone && !altPhone.ok) return setError('رقم هاتف المستلم غير صحيح.');
    setStep('review');
  };

  const place = async () => {
    setPlacing(true);
    setError(null);
    const payload = {
      idempotency_key: ensureOrderKey(), // نفس المفتاح عند إعادة المحاولة بعد انقطاع
      fulfillment: mode,
      payment_method: online ? ('online' as const) : ('cod' as const),
      address_id: mode === 'delivery' ? addressId : null,
      recipient_phone: mode === 'pickup' && altPhone?.ok ? altPhone.e164 : undefined,
      customer_notes: notes.trim() || null,
      items: toPayloadItems(items),
    };
    const parsed = placeOrderSchema.safeParse(payload);
    if (!parsed.success) {
      setPlacing(false);
      return setError(firstError(parsed.error));
    }
    const { data, error: err } = await supabase.rpc('place_order', { p_payload: parsed.data });
    if (err) {
      setPlacing(false);
      setError(
        isNetworkError(err)
          ? 'انقطع الاتصال. اضغط «تأكيد الطلب» مرة أخرى — لن يتكرر طلبك.'
          : toArabicError(err),
      );
      return;
    }
    const result = data as PlaceOrderResult;
    clearCart();
    if (session) bindOwner(session.user.id);
    qc.invalidateQueries({ queryKey: qk.orders(session?.user.id) });
    qc.invalidateQueries({ queryKey: ['products'] });
    registerForPush({ ask: true }); // نطلب إذن الإشعارات بعد أول طلب: له سبب واضح للزبون
    router.dismissAll();
    router.push({
      pathname: '/order/success',
      params: {
        id: result.order_id,
        number: result.order_number,
        quote: result.needs_quote ? '1' : '0',
        total: String(result.total_iqd ?? ''),
        online: result.payment_method === 'online' ? '1' : '0',
        final: result.total_is_final === false ? '0' : '1',
        saved: String((result.pro_discount_iqd ?? 0) + (result.delivery_discount_iqd ?? 0)),
      },
    });
  };

  if (step === 'review') {
    return (
      <Screen
        back
        title="مراجعة الطلب"
        footer={
          <>
            {error ? <Notice tone="danger" icon="alert-circle-outline">{error}</Notice> : null}
            <Button title="تأكيد الطلب" icon="checkmark-circle-outline" onPress={place} loading={placing} />
            <Button title="تعديل" variant="ghost" size="md" onPress={() => setStep('details')} disabled={placing} />
            <Pressable onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'refund' } })} hitSlop={8} accessibilityRole="link">
              <AppText variant="caption" tone="muted" align="center">
                بتأكيد الطلب توافق على <AppText variant="caption" tone="primary">سياسة الاسترجاع</AppText>
              </AppText>
            </Pressable>
          </>
        }
      >
        <Sheet style={{ gap: space.sm }}>
          <AppText variant="heading">ملخص</AppText>
          {items.map((i) => {
            const line = itemLineEstimate(i);
            const pe = proActive ? itemProEstimate(i, pro.terms) : null;
            const value =
              line == null
                ? pe && pe.pct > 0 && pro.terms?.quote_discount
                  ? `بعد المراجعة (خصم Pro ${pe.pct}%)`
                  : 'بعد المراجعة'
                : pe && pe.discount > 0
                  ? `${formatIQD(line - pe.discount)} بدل ${formatIQD(line)}`
                  : formatIQD(line);
            return <KeyValue key={i.key} label={i.kind === 'print' ? `طباعة: ${i.fileName}` : `${i.name}${i.quantity > 1 ? ` × ${i.quantity}` : ''}`} value={value} />;
          })}
          <Divider />
          <KeyValue label="الإجمالي قبل الخصم" value={formatIQD(sum.subtotal)} />
          {proActive ? (
            <>
              <KeyValue label="خصم Pro" value={proDiscount ? `− ${formatIQD(proDiscount)}` : 'لا خصم على هذه العناصر'} />
              <KeyValue label="الإجمالي بعد الخصم" value={formatIQD(afterDiscount)} />
            </>
          ) : null}
          {mode === 'delivery' ? <KeyValue label={`أجرة التوصيل (${zone?.area ?? ''})`} value={formatIQD(fee)} /> : null}
          {mode === 'delivery' && fd?.state === 'free' ? <KeyValue label="التوصيل: مجاني مع Pro" value={`− ${formatIQD(deliveryDiscount)}`} /> : null}
          <KeyValue label={sum.needsQuote ? 'المبلغ الحالي (غير نهائي)' : 'المبلغ النهائي المطلوب'} value={formatIQD(finalTotal)} strong />
          {fd?.state === 'min' ? (
            <Notice tone="info" icon="bicycle-outline">
              {`التوصيل المجاني مع Pro يحتاج طلبًا بقيمة ${formatIQD(fd.minIqd)} بعد الخصم. أضف ${formatIQD(fd.shortBy)} لتحصل عليه.`}
            </Notice>
          ) : fd?.state === 'zone' ? (
            <Notice tone="info" icon="bicycle-outline">التوصيل المجاني مع Pro لا يشمل هذه المنطقة، فتُحتسب أجرتها.</Notice>
          ) : null}
          {proActive ? (
            <AppText variant="caption" tone="muted">يتحقق المكتب من اشتراكك ويحسب السعر النهائي عند تأكيد الطلب.</AppText>
          ) : pro.mode === 'offer' && sum.discount > 0 ? (
            <Pressable onPress={() => router.push('/pro')} accessibilityRole="link">
              <AppText variant="caption" tone="accent">
                {`مع Pro كنت ستدفع ${formatIQD(sum.subtotal - sum.discount)} لهذه العناصر.${describeFreeDelivery(pro.terms, pro.zoneNames) ? ' ' + describeFreeDelivery(pro.terms, pro.zoneNames) : ''} اعرف أكثر ←`}
              </AppText>
            </Pressable>
          ) : null}
          {sum.needsQuote ? <Notice tone="attention">الإجمالي غير نهائي: نرسل لك عرض سعر للعناصر التي تحتاج مراجعة قبل التنفيذ.</Notice> : null}
        </Sheet>
        <Sheet style={{ gap: space.sm }}>
          <AppText variant="heading">{mode === 'delivery' ? 'التوصيل إلى' : 'الاستلام من المكتب'}</AppText>
          {mode === 'delivery' && address ? (
            <>
              <AppText variant="body">{`${address.governorate}، ${address.area}، ${address.address_line}`}</AppText>
              {address.landmark ? <AppText variant="caption" tone="muted">أقرب نقطة: {address.landmark}</AppText> : null}
              <AppText variant="caption" tone="muted">
                المستلم: {address.recipient_name}
              </AppText>
              <LtrText variant="caption" tone="muted">{formatPhoneForDisplay(address.recipient_phone)}</LtrText>
            </>
          ) : (
            <>
              <AppText variant="body">{settings.data?.address ?? 'عنوان المكتب'}</AppText>
              <AppText variant="caption" tone="muted">
                المستلم: {profile?.full_name}
              </AppText>
              <LtrText variant="caption" tone="muted">{formatPhoneForDisplay(altPhone?.ok ? altPhone.e164 : profile?.phone)}</LtrText>
            </>
          )}
        </Sheet>
        <Sheet>
          <KeyValue label="طريقة الدفع" value={online ? 'إلكترونيًا عبر SwiftPay' : 'نقدًا عند الاستلام'} strong />
          {online ? (
            <AppText variant="caption" tone="muted">
              بعد تأكيد الطلب تدفع بالبطاقة من صفحة الطلب. الطلبات التي تحتاج عرض سعر تُدفع بعد موافقتك على السعر. لا يبدأ التجهيز قبل الدفع.
            </AppText>
          ) : null}
        </Sheet>
      </Screen>
    );
  }

  return (
    <Screen back title="إتمام الطلب" footer={<>{error ? <Notice tone="danger" icon="alert-circle-outline">{error}</Notice> : null}<Button title="مراجعة الطلب" onPress={toReview} /></>}>
      <View style={{ gap: space.sm }}>
        <AppText variant="heading">طريقة الاستلام</AppText>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'pickup', label: 'من المكتب', disabled: !pickup },
            { value: 'delivery', label: 'توصيل', disabled: !delivery },
          ]}
        />
      </View>

      {mode === 'pickup' ? (
        <Sheet style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Ionicons name="storefront-outline" size={20} color={c.primary} />
            <AppText variant="body" style={{ flex: 1 }}>
              {settings.data?.address ?? 'نبلغك أول ما يجهز طلبك لتستلمه من المكتب.'}
            </AppText>
          </View>
          <Field
            label="رقم هاتف المستلم"
            optional
            hint={`إذا تركته فارغًا نستخدم رقمك ${profile?.phone ? formatPhoneForDisplay(profile.phone) : ''}`}
            value={recipientPhone}
            onChangeText={setRecipientPhone}
            keyboardType="phone-pad"
            ltr
            error={altPhone && !altPhone.ok ? 'رقم غير صحيح' : null}
          />
        </Sheet>
      ) : (
        <View style={{ gap: space.sm }}>
          <AppText variant="heading">عنوان التوصيل</AppText>
          {addresses.isLoading ? <Loading /> : null}
          {addresses.data?.map((a) => {
            const z = zones.data?.find((x) => x.id === a.zone_id && x.is_active);
            const selected = a.id === addressId;
            return (
              <Pressable
                key={a.id}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => setAddressId(a.id)}
                style={{ borderWidth: selected ? 2 : 1, borderColor: selected ? c.primary : c.rule, backgroundColor: c.sheet, borderRadius: 10, padding: space.md, gap: 2 }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={20} color={selected ? c.primary : c.faint} />
                  <AppText variant="bodyStrong" style={{ flex: 1 }}>
                    {a.label ?? `${a.governorate}، ${a.area}`}
                  </AppText>
                  <AppText variant="label" tone={z ? 'primary' : 'danger'}>
                    {z ? formatIQD(z.fee_iqd) : 'المنطقة غير متاحة'}
                  </AppText>
                </View>
                <AppText variant="caption" tone="muted" numberOfLines={2}>
                  {a.address_line} — {a.recipient_name}
                </AppText>
              </Pressable>
            );
          })}
          <Button title="إضافة عنوان جديد" variant="outline" size="md" icon="add" onPress={() => router.push({ pathname: '/account/address-form', params: { from: 'checkout' } })} />
        </View>
      )}

      <Field label="ملاحظات للمكتب" optional value={notes} onChangeText={setNotes} multiline maxLength={1000} placeholder="مثال: أحتاجه قبل الساعة 4 العصر" />
      <Sheet>
        <KeyValue label="طريقة الدفع" value={online ? 'إلكترونيًا عبر SwiftPay' : 'نقدًا عند الاستلام'} />
        <AppText variant="caption" tone="faint">
          {online ? 'الدفع بالبطاقة عبر بوابة SwiftPay بعد تأكيد الطلب.' : 'الدفع الإلكتروني غير متاح حاليًا.'}
        </AppText>
      </Sheet>
    </Screen>
  );
}
