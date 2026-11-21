import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import {
  FULFILLMENT_LABELS,
  PAYMENT_STATUS_LABELS,
  PRINT_LABELS,
  QUOTE_STATUS_LABELS,
  formatDate,
  formatDateTime,
  formatIQD,
  formatPhoneForDisplay,
  messageSchema,
  toArabicError,
  type OrderFile,
} from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText, LtrText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Divider, KeyValue, Sheet } from '@/components/Sheet';
import { StatusStamp, Ticket } from '@/components/Ticket';
import { StatusTimeline } from '@/components/StatusTimeline';
import { FilePreviewModal } from '@/components/FilePreview';
import { Notice } from '@/components/Misc';
import { PayNowCard } from '@/components/PayNow';
import { StoryOrder } from '@/components/StoryOrder';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { qk, useMessages, useOrder, useStoreSettings } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { signedFileUrl, supabase } from '@/lib/supabase';
import { openWhatsApp } from '@/lib/nav';
import { useColors } from '@/theme/theme';
import { fonts, radius, space } from '@/theme/tokens';

export default function OrderScreen() {
  const c = useColors();
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const q = useOrder(session ? id : undefined);
  const settings = useStoreSettings();
  const messages = useMessages(q.data ? id : undefined);
  const add = useCart((s) => s.add);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [draft, setDraft] = useState('');
  const [preview, setPreview] = useState<{ uri: string; file: OrderFile } | null>(null);

  const o = q.data;
  const quotes = useMemo(() => [...(o?.quotes ?? [])].sort((a, b) => b.version - a.version), [o]);
  const latest = quotes[0];
  const pendingQuote = latest && latest.status === 'sent' && o?.status === 'awaiting_customer_approval' ? latest : null;
  const canCancel = !!o && o.payment_status !== 'paid' && !!settings.data?.customer_cancellable_statuses.includes(o.status);
  const isOnline = o?.payment_method === 'online';
  const canPay = !!o && isOnline && o.payment_status === 'unpaid' && o.status !== 'cancelled' && o.total_is_final && o.total_iqd > 0;

  useEffect(() => {
    if (o?.id) supabase.rpc('mark_messages_read', { p_order_id: o.id }).then(() => undefined);
  }, [o?.id, messages.data?.length]);

  if (!session) {
    return (
      <Screen back title="الطلب">
        <EmptyState icon="lock-closed-outline" title="سجّل الدخول لعرض الطلب" action="تسجيل الدخول" onAction={() => router.push({ pathname: '/auth/phone', params: { redirect: `/order/${id}` } })} />
      </Screen>
    );
  }
  if (q.isLoading) return <Screen back title="الطلب"><Loading /></Screen>;
  if (q.error) return <Screen back title="الطلب"><ErrorState error={q.error} onRetry={q.refetch} /></Screen>;
  // RLS تعيد null لطلب لا يخص المستخدم
  if (!o) return <Screen back title="الطلب"><EmptyState icon="search-outline" title="الطلب غير موجود" body="ربما يخص حسابًا آخر أو تم حذفه." /></Screen>;

  const run = async (key: string, fn: () => PromiseLike<{ error: unknown }>, after?: () => void) => {
    setBusy(key);
    setError(null);
    const { error: err } = await fn();
    setBusy(null);
    if (err) return setError(toArabicError(err));
    after?.();
    qc.invalidateQueries({ queryKey: qk.order(o.id) });
    qc.invalidateQueries({ queryKey: qk.orders(session.user.id) });
  };

  const accept = () =>
    Alert.alert('الموافقة على العرض', `الإجمالي ${formatIQD(pendingQuote!.total_iqd)}. نبدأ التنفيذ بعد موافقتك.`, [
      { text: 'رجوع', style: 'cancel' },
      { text: 'أوافق', onPress: () => run('accept', () => supabase.rpc('respond_to_quote', { p_quote_id: pendingQuote!.id, p_accept: true, p_note: null })) },
    ]);

  const openFile = async (f: OrderFile) => {
    try {
      const uri = await signedFileUrl(f.path, 120);
      setPreview({ uri, file: f });
    } catch (e) {
      setError(toArabicError(e, 'تعذر فتح الملف.'));
    }
  };

  const reorder = async () => {
    setBusy('reorder');
    const { data, error: err } = await supabase.rpc('get_reorder_items', { p_order_id: o.id });
    setBusy(null);
    if (err) return setError(toArabicError(err));
    const list = (data ?? []) as { product_id: string; variant_id: string | null; name: string; variant_name: string | null; quantity: number; unit_price_iqd: number | null; pricing_mode: 'fixed' | 'quote'; available: boolean; cover_path: string | null }[];
    const ok = list.filter((x) => x.available);
    ok.forEach((x) =>
      add({ kind: 'product', productId: x.product_id, variantId: x.variant_id, name: x.name, variantName: x.variant_name, coverPath: x.cover_path, pricingMode: x.pricing_mode, basePrice: x.unit_price_iqd, options: [], quantity: x.quantity }),
    );
    const skipped = list.length - ok.length;
    Alert.alert(
      ok.length ? 'أضفنا العناصر للسلة' : 'لا توجد عناصر متاحة',
      [ok.length ? 'الأسعار الحالية قد تختلف عن طلبك السابق.' : '', skipped ? `${skipped} عنصر غير متوفر حاليًا.` : '', 'ملفات الطباعة والخدمات تحتاج رفعًا وطلبًا جديدًا.'].filter(Boolean).join('\n'),
      ok.length ? [{ text: 'عرض السلة', onPress: () => router.push('/cart') }] : undefined,
    );
  };

  const send = async () => {
    const parsed = messageSchema.safeParse({ body: draft });
    if (!parsed.success) return;
    setBusy('msg');
    const { error: err } = await supabase.from('messages').insert({ order_id: o.id, body: parsed.data.body });
    setBusy(null);
    if (err) return setError(toArabicError(err));
    setDraft('');
    qc.invalidateQueries({ queryKey: qk.messages(o.id) });
  };

  const filesByItem = (itemId: string) => o.order_files.filter((f) => f.order_item_id === itemId);
  const addr = o.address_snapshot as { governorate?: string; area?: string; address_line?: string; landmark?: string } | null;

  return (
    <Screen back title="تفاصيل الطلب" refreshing={q.isRefetching} onRefresh={() => { q.refetch(); messages.refetch(); }}>
      <Ticket
        top={
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
            <View style={{ flex: 1, gap: 2 }}>
              <LtrText style={{ fontFamily: fonts.display, fontSize: 24, lineHeight: 34 }} color={c.primary}>
                {o.order_number}
              </LtrText>
              <AppText variant="caption" tone="muted">
                {formatDateTime(o.created_at)} — {FULFILLMENT_LABELS[o.fulfillment]}
              </AppText>
            </View>
            <StatusStamp status={o.status} />
          </View>
        }
        bottom={
          <View style={{ gap: 4 }}>
            <KeyValue label={o.pro_discount_iqd ? 'الإجمالي قبل الخصم' : 'المجموع الفرعي'} value={formatIQD(o.subtotal_iqd)} />
            {o.pro_discount_iqd ? (
              <>
                <KeyValue label="خصم Pro" value={`− ${formatIQD(o.pro_discount_iqd)}`} />
                <KeyValue label="الإجمالي بعد الخصم" value={formatIQD(o.subtotal_iqd - o.pro_discount_iqd)} />
              </>
            ) : null}
            {o.fulfillment === 'delivery' ? <KeyValue label="أجرة التوصيل" value={formatIQD(o.delivery_fee_iqd)} /> : null}
            {o.delivery_discount_iqd ? <KeyValue label="التوصيل: مجاني مع Pro" value={`− ${formatIQD(o.delivery_discount_iqd)}`} /> : null}
            <KeyValue label={o.total_is_final ? 'المبلغ النهائي' : 'الإجمالي (غير نهائي)'} value={formatIQD(o.total_iqd)} strong />
            {o.pro_applied && !o.total_is_final ? (
              <AppText variant="caption" tone="accent">طلبك مشمول باشتراك Pro: يُطبق الخصم على عرض السعر عند إرساله.</AppText>
            ) : null}
            <KeyValue label="الدفع" value={`${isOnline ? 'إلكتروني' : 'عند الاستلام'} — ${PAYMENT_STATUS_LABELS[o.payment_status]}`} />
            {o.expected_ready_at ? <KeyValue label="الموعد المتوقع" value={formatDateTime(o.expected_ready_at)} /> : null}
          </View>
        }
      />

      {error ? <Notice tone="danger" icon="alert-circle-outline">{error}</Notice> : null}

      {/* الدفع الإلكتروني: لا يبدأ التجهيز قبل الدفع */}
      {canPay ? <PayNowCard target={{ kind: 'order', id: o.id }} amount={o.total_iqd} title="ادفع طلبك" note="لا يبدأ المكتب بالتجهيز قبل الدفع. ادفع بالبطاقة عبر بوابة SwiftPay الآمنة، ويتأكد الدفع تلقائيًا." /> : null}
      {isOnline && o.payment_status === 'unpaid' && o.status !== 'cancelled' && !o.total_is_final ? (
        <Notice tone="info" icon="card-outline">تدفع إلكترونيًا بعد موافقتك على عرض السعر.</Notice>
      ) : null}

      {/* «حكايتي»: المعاينة والموافقة قبل الطباعة */}
      {(o.story_requests ?? []).map((r) => (
        <StoryOrder key={r.id} request={r} closed={['cancelled', 'completed'].includes(o.status)} />
      ))}

      {/* عرض السعر بانتظار الموافقة */}
      {pendingQuote ? (
        <View style={{ borderRadius: radius.sheet, borderWidth: 2, borderColor: c.accent, backgroundColor: c.sheet, padding: space.lg, gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="pricetag" size={20} color={c.accent} />
            <AppText variant="heading" style={{ flex: 1 }}>
              عرض سعر رقم {pendingQuote.version}
            </AppText>
          </View>
          {[...(pendingQuote.quote_items ?? [])].sort((a, b) => a.sort - b.sort).map((qi) => (
            <View key={qi.id} style={{ flexDirection: 'row', gap: 8 }}>
              <AppText variant="body" style={{ flex: 1 }}>
                {qi.description}
                <AppText variant="caption" tone="muted">{`  ${qi.quantity} × ${formatIQD(qi.unit_price_iqd)}`}</AppText>
              </AppText>
              <View style={{ alignItems: 'flex-end' }}>
                <AppText variant="bodyStrong">{formatIQD(qi.line_total_iqd)}</AppText>
                {qi.pro_discount_iqd ? <AppText variant="label" tone="accent">{`Pro −${qi.pro_discount_pct ?? ''}%`}</AppText> : null}
              </View>
            </View>
          ))}
          <Divider />
          {pendingQuote.pro_discount_iqd ? (
            <>
              <KeyValue label="الإجمالي قبل الخصم" value={formatIQD(pendingQuote.subtotal_iqd)} />
              <KeyValue label="خصم Pro" value={`− ${formatIQD(pendingQuote.pro_discount_iqd)}`} />
            </>
          ) : null}
          {pendingQuote.delivery_fee_iqd ? <KeyValue label="أجرة التوصيل" value={formatIQD(pendingQuote.delivery_fee_iqd)} /> : null}
          {pendingQuote.delivery_discount_iqd ? <KeyValue label="التوصيل: مجاني مع Pro" value={`− ${formatIQD(pendingQuote.delivery_discount_iqd)}`} /> : null}
          <KeyValue label="الإجمالي" value={formatIQD(pendingQuote.total_iqd)} strong />
          {pendingQuote.notes ? <AppText variant="caption" tone="muted">ملاحظة المكتب: {pendingQuote.notes}</AppText> : null}
          {pendingQuote.valid_until ? <AppText variant="caption" tone="muted">صالح حتى {formatDate(pendingQuote.valid_until)}</AppText> : null}
          {!rejecting ? (
            <>
              <Button title="أوافق على العرض" variant="primary" onPress={accept} loading={busy === 'accept'} />
              <Button title="رفض العرض" variant="outline" size="md" onPress={() => setRejecting(true)} disabled={!!busy} />
            </>
          ) : (
            <>
              <Field label="سبب الرفض" optional value={rejectReason} onChangeText={setRejectReason} placeholder="مثال: السعر أعلى من المتوقع" multiline />
              <Button
                title="تأكيد الرفض"
                variant="danger"
                size="md"
                loading={busy === 'reject'}
                onPress={() => run('reject', () => supabase.rpc('respond_to_quote', { p_quote_id: pendingQuote.id, p_accept: false, p_note: rejectReason.trim() || null }), () => setRejecting(false))}
              />
              <Button title="رجوع" variant="ghost" size="md" onPress={() => setRejecting(false)} />
            </>
          )}
        </View>
      ) : null}

      <Sheet style={{ gap: space.md }}>
        <AppText variant="heading">مسار الطلب</AppText>
        <StatusTimeline status={o.status} fulfillment={o.fulfillment} history={o.order_status_history} />
        {o.cancel_reason ? <AppText variant="caption" tone="muted">سبب الإلغاء: {o.cancel_reason}</AppText> : null}
      </Sheet>

      <Sheet style={{ gap: space.md }}>
        <AppText variant="heading">العناصر</AppText>
        {[...o.order_items].sort((a, b) => a.sort - b.sort).map((it, idx) => (
          <View key={it.id} style={{ gap: 4 }}>
            {idx > 0 ? <Divider /> : null}
            <View style={{ flexDirection: 'row', gap: 8, paddingTop: idx > 0 ? space.sm : 0 }}>
              <AppText variant="bodyStrong" style={{ flex: 1 }}>
                {it.kind === 'print' ? `طباعة: ${it.name_snapshot}` : it.name_snapshot}
                {it.kind !== 'print' && it.quantity > 1 ? ` × ${it.quantity}` : ''}
              </AppText>
              <View style={{ alignItems: 'flex-end' }}>
                <AppText variant="bodyStrong" tone={it.line_total_iqd == null ? 'accent' : 'default'}>
                  {it.line_total_iqd == null ? 'بعد المراجعة' : formatIQD(it.line_total_iqd)}
                </AppText>
                {it.pro_discount_iqd && it.line_total_iqd != null ? (
                  <AppText variant="label" tone="accent">{`Pro −${it.pro_discount_pct ?? ''}%: ${formatIQD(it.line_total_iqd - it.pro_discount_iqd)}`}</AppText>
                ) : null}
              </View>
            </View>
            {it.print_config ? (
              <AppText variant="caption" tone="muted">
                {`${it.print_config.paper_size}، ${PRINT_LABELS.color_mode[it.print_config.color_mode]}، ${PRINT_LABELS.sides[it.print_config.sides]}، ${it.print_config.copies} نسخة${it.print_config.page_range ? `، الصفحات ${it.print_config.page_range}` : ''}`}
              </AppText>
            ) : null}
            {Array.isArray(it.options_snapshot?.extras)
              ? it.options_snapshot.extras.map((e: { code: string; label: string }) => <AppText key={e.code} variant="caption" tone="muted">{e.label}</AppText>)
              : null}
            {Array.isArray(it.options_snapshot?.finishing)
              ? it.options_snapshot.finishing.map((e: { code: string; label: string }) => <AppText key={e.code} variant="caption" tone="muted">{e.label}</AppText>)
              : null}
            {Object.entries(it.fields ?? {}).map(([k, v]) => (
              <AppText key={k} variant="caption" tone="muted">
                {({ title: 'العنوان', due_date: 'الموعد', occasion: 'المناسبة', card_text: 'نص البطاقة', details: 'تفاصيل' } as Record<string, string>)[k] ?? k}: {v}
              </AppText>
            ))}
            {it.pricing_note ? <AppText variant="caption" tone="accent">{it.pricing_note}</AppText> : null}
            {it.notes ? <AppText variant="caption" tone="muted">ملاحظتك: {it.notes}</AppText> : null}
            {filesByItem(it.id).map((f) => (
              <Pressable key={f.id} onPress={() => openFile(f)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 }}>
                <Ionicons name="document-attach-outline" size={16} color={c.primary} />
                <AppText variant="label" tone="primary" numberOfLines={1} style={{ flex: 1 }}>
                  {f.original_name}
                </AppText>
              </Pressable>
            ))}
          </View>
        ))}
      </Sheet>

      <Sheet style={{ gap: 6 }}>
        <AppText variant="heading">{o.fulfillment === 'delivery' ? 'التوصيل' : 'الاستلام'}</AppText>
        {o.fulfillment === 'delivery' && addr ? (
          <>
            <AppText variant="body">{[addr.governorate, addr.area, addr.address_line].filter(Boolean).join('، ')}</AppText>
            {addr.landmark ? <AppText variant="caption" tone="muted">أقرب نقطة: {addr.landmark}</AppText> : null}
          </>
        ) : (
          <AppText variant="body">{settings.data?.address ?? 'من المكتب'}</AppText>
        )}
        <AppText variant="caption" tone="muted">المستلم: {o.recipient_name}</AppText>
        {o.recipient_phone ? <LtrText variant="caption" tone="muted">{formatPhoneForDisplay(o.recipient_phone)}</LtrText> : null}
      </Sheet>

      {/* المحادثة */}
      <Sheet style={{ gap: space.md }}>
        <AppText variant="heading">المراسلة مع المكتب</AppText>
        {messages.data?.length ? (
          messages.data.map((m) => {
            const mine = m.sender_role === 'customer';
            return (
              <View key={m.id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '85%', backgroundColor: mine ? c.primary : c.raised, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 }}>
                <AppText variant="body" color={mine ? c.onPrimary : undefined}>
                  {m.body}
                </AppText>
                <AppText variant="caption" color={mine ? c.onPrimary : c.muted} style={mine ? { opacity: 0.75 } : undefined}>
                  {mine ? 'أنت' : 'المكتب'} — {formatDateTime(m.created_at)}
                </AppText>
              </View>
            );
          })
        ) : (
          <AppText variant="caption" tone="muted">
            عندك سؤال عن الطلب؟ اكتب للمكتب هنا.
          </AppText>
        )}
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="اكتب رسالتك"
            placeholderTextColor={c.faint}
            multiline
            maxLength={2000}
            accessibilityLabel="نص الرسالة"
            style={{ flex: 1, minHeight: 48, maxHeight: 120, borderWidth: 1.5, borderColor: c.ruleStrong, borderRadius: radius.control, paddingHorizontal: 12, paddingVertical: 10, fontFamily: fonts.regular, fontSize: 15, color: c.inkText, textAlign: 'left', backgroundColor: c.raised }}
          />
          <Button title="إرسال" size="md" full={false} onPress={send} loading={busy === 'msg'} disabled={!draft.trim()} />
        </View>
      </Sheet>

      {quotes.length > 1 || (latest && !pendingQuote) ? (
        <Sheet style={{ gap: 6 }}>
          <AppText variant="heading">عروض الأسعار</AppText>
          {quotes.map((qq) => (
            <KeyValue key={qq.id} label={`النسخة ${qq.version} — ${QUOTE_STATUS_LABELS[qq.status]}`} value={formatIQD(qq.total_iqd)} />
          ))}
        </Sheet>
      ) : null}

      {/* الإجراءات */}
      <View style={{ gap: space.sm }}>
        {o.order_items.some((i) => i.kind === 'product') && ['completed', 'cancelled'].includes(o.status) ? (
          <Button title="أعد الطلب" variant="outline" icon="repeat" onPress={reorder} loading={busy === 'reorder'} />
        ) : null}
        {settings.data?.whatsapp ? (
          <Button title="تواصل مع المكتب على واتساب" variant="outline" icon="logo-whatsapp" onPress={() => openWhatsApp(settings.data!.whatsapp!, `بخصوص طلبي رقم ${o.order_number}`)} />
        ) : null}
        {canCancel ? (
          cancelling ? (
            <Sheet style={{ gap: space.md }}>
              <Field label="سبب الإلغاء" value={cancelReason} onChangeText={setCancelReason} multiline placeholder="مثال: طلبت بالغلط" />
              <Button
                title="تأكيد إلغاء الطلب"
                variant="danger"
                loading={busy === 'cancel'}
                disabled={cancelReason.trim().length < 3}
                onPress={() => run('cancel', () => supabase.rpc('cancel_my_order', { p_order_id: o.id, p_reason: cancelReason.trim() }), () => setCancelling(false))}
              />
              <Button title="رجوع" variant="ghost" size="md" onPress={() => setCancelling(false)} />
            </Sheet>
          ) : (
            <Button title="إلغاء الطلب" variant="ghost" size="md" onPress={() => setCancelling(true)} />
          )
        ) : null}
      </View>

      <FilePreviewModal visible={!!preview} uri={preview?.uri ?? null} mime={preview?.file.mime_type ?? ''} name={preview?.file.original_name ?? ''} onClose={() => setPreview(null)} />
    </Screen>
  );
}
