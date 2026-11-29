import { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import {
  PARTNER_KIND_LABELS,
  PRO_REQUEST_STATUS_LABELS,
  describeFreeDelivery,
  formatDate,
  formatIQD,
  formatProDuration,
  isNetworkError,
  toArabicError,
  type MyPro,
  type ProRequestResult,
  type ProTerms,
} from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText, LtrText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Divider, KeyValue, SectionTitle, Sheet } from '@/components/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { Notice } from '@/components/Misc';
import { Ticket } from '@/components/Ticket';
import { qk, useMyPro, useProOffer, useProPartners, useStoreSettings, type ProPartner } from '@/lib/api';
import { PayNowCard } from '@/components/PayNow';
import { useAuth, useRequireAuth } from '@/lib/auth';
import { publicImageUrl, supabase } from '@/lib/supabase';
import { useColors } from '@/theme/theme';
import { fonts, radius, space } from '@/theme/tokens';

const PAY_MESSAGE = 'تم إرسال طلب اشتراكك. يرجى دفع المبلغ في محل ريتاج وذكر رقم الطلب. يتفعّل الاشتراك بعد تأكيد الإدارة.';
const PAY_MESSAGE_ONLINE = 'تم إرسال طلب اشتراكك. ادفع الآن بالبطاقة عبر SwiftPay، ويتفعّل اشتراكك تلقائيًا بعد الدفع.';

export default function ProScreen() {
  const c = useColors();
  const qc = useQueryClient();
  const { user } = useAuth();
  const requireAuth = useRequireAuth();
  const offer = useProOffer();
  const mine = useMyPro();
  const online = !!useStoreSettings().data?.online_payment_active;
  const payMessage = online ? PAY_MESSAGE_ONLINE : PAY_MESSAGE;

  const [search, setSearch] = useState('');
  const partners = useProPartners(search);
  const [picked, setPicked] = useState<ProPartner | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const my: MyPro | undefined = mine.data;
  const sub = my?.subscription ?? null;
  const pending = my?.pending ?? null;
  const o = offer.data;

  // التجديد يقترح الجهة الحالية، ويمكن تغييرها
  useEffect(() => {
    if (!picked && sub) setPicked({ id: sub.partner_id, name: sub.partner_name, kind: 'other', logo_path: null });
  }, [sub, picked]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: qk.proOffer });
    qc.invalidateQueries({ queryKey: qk.myPro(user?.id) });
  };

  const send = () => {
    if (!requireAuth('/pro')) return;
    if (!picked) return setError('اختر جهتك التعليمية أولًا.');
    if (!o?.accepting || o.price_iqd == null) return setError('استقبال اشتراكات Pro متوقف حاليًا.');
    setError(null);
    const renewal = !!sub;
    Alert.alert(
      renewal ? 'تأكيد طلب التجديد' : 'تأكيد طلب الاشتراك',
      `${o.terms?.title ?? 'Pro'} — ${formatIQD(o.price_iqd)} لمدة ${formatProDuration(o.duration_days ?? 365)}\nالجهة: ${picked.name}\n\n${online ? 'تدفع بالبطاقة عبر SwiftPay بعد إرسال الطلب، ويتفعّل الاشتراك تلقائيًا.' : 'الدفع في محل ريتاج، ولا يتفعّل الاشتراك قبل تأكيد الإدارة.'}`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'تأكيد الطلب',
          onPress: async () => {
            setSending(true);
            const { data, error: err } = await supabase.rpc('request_pro', { p_partner_id: picked.id });
            setSending(false);
            if (err) {
              setError(isNetworkError(err) ? 'انقطع الاتصال. حدّث الصفحة وتأكد من حالة طلبك قبل الإرسال مرة أخرى.' : toArabicError(err));
              refresh();
              return;
            }
            const r = data as ProRequestResult;
            setSearch('');
            refresh();
            Alert.alert('أُرسل طلبك', `${payMessage}\n\nرقم الطلب: ${r.ref_number}`);
          },
        },
      ],
    );
  };

  const cancelPending = () => {
    if (!pending) return;
    Alert.alert('إلغاء طلب الاشتراك', `سيُلغى الطلب ${pending.ref_number}. إن كنت دفعت المبلغ فلا تلغه وراجع ${online ? 'المكتب' : 'المحل'}.`, [
      { text: 'رجوع', style: 'cancel' },
      {
        text: 'إلغاء الطلب',
        style: 'destructive',
        onPress: async () => {
          const { error: err } = await supabase.rpc('cancel_my_pro_request', { p_request_id: pending.id });
          if (err) Alert.alert('تعذر الإلغاء', toArabicError(err));
          refresh();
        },
      },
    ]);
  };

  if (offer.isLoading || (user && mine.isLoading)) return <Screen back title="اشتراك Pro"><Loading /></Screen>;
  if (offer.error) return <Screen back title="اشتراك Pro"><ErrorState error={offer.error} onRetry={offer.refetch} /></Screen>;
  if (mine.error) return <Screen back title="اشتراك Pro"><ErrorState error={mine.error} onRetry={mine.refetch} /></Screen>;

  if (!o?.accepting && !sub && !pending && !my?.history.length) {
    return (
      <Screen back title="اشتراك Pro">
        <EmptyState icon="sparkles-outline" title="اشتراك Pro غير متاح حاليًا" body="نعلن عنه هنا حين يبدأ استقبال الاشتراكات." />
      </Screen>
    );
  }

  // اشتراك فعّال: زر التجديد يظهر بالشهر الأخير فقط (والخادم يرفض الطلب المبكر)
  const renewLocked = sub?.state === 'active' && sub.renewal_open === false;
  const canRequest = !!o?.accepting && !pending && !renewLocked;
  const renewal = !!sub;

  return (
    <Screen
      back
      title="اشتراك Pro"
      subtitle={o?.terms?.title && o.terms.title !== 'Pro' ? o.terms.title : undefined}
      refreshing={offer.isRefetching || mine.isRefetching}
      onRefresh={refresh}
      footer={
        canRequest ? (
          <>
            {error ? <Notice tone="danger" icon="alert-circle-outline">{error}</Notice> : null}
            <Button
              title={!user ? 'سجّل الدخول للاشتراك' : renewal ? 'أرسل طلب التجديد' : 'أرسل طلب الاشتراك'}
              icon="sparkles-outline"
              onPress={send}
              loading={sending}
              disabled={!!user && !picked}
            />
          </>
        ) : undefined
      }
    >
      {/* الحالة */}
      {pending ? (
        <Ticket
          top={
            <View style={{ alignItems: 'center', gap: 4 }}>
              <AppText variant="caption" tone="muted" align="center">
                {pending.kind === 'renewal' ? 'رقم طلب التجديد' : 'رقم طلب الاشتراك'}
              </AppText>
              <LtrText align="center" color={c.primary} style={{ fontFamily: fonts.display, fontSize: 30, lineHeight: 42 }}>
                {pending.ref_number}
              </LtrText>
              <AppText variant="label" tone="accent" align="center">
                {PRO_REQUEST_STATUS_LABELS.pending_payment}
              </AppText>
            </View>
          }
          bottom={
            <View style={{ gap: space.sm }}>
              <AppText variant="body" align="center">{payMessage}</AppText>
              <KeyValue label="المبلغ" value={formatIQD(pending.price_iqd)} strong />
              <KeyValue label="المدة" value={formatProDuration(pending.duration_days)} />
              <KeyValue label="الجهة" value={pending.partner_name} />
              <KeyValue label="تاريخ الطلب" value={formatDate(pending.created_at)} />
              <Button title="إلغاء الطلب" variant="ghost" size="md" onPress={cancelPending} />
            </View>
          }
        />
      ) : null}

      {pending && online && pending.price_iqd > 0 ? (
        <PayNowCard target={{ kind: 'pro', id: pending.id }} amount={pending.price_iqd} title="ادفع اشتراك Pro" note="ادفع بالبطاقة عبر بوابة SwiftPay الآمنة. يتفعّل اشتراكك تلقائيًا فور تأكيد الدفع." />
      ) : null}

      {sub ? <SubscriptionCard sub={sub} /> : null}

      {/* العرض الحالي */}
      {renewLocked && sub ? (
        o?.accepting ? (
          pending ? null : (
            <Notice icon="calendar-outline">
              {`اشتراكك فعّال حتى ${formatDate(sub.expires_at)}. زر التجديد يظهر هنا من ${formatDate(sub.renewal_opens_at ?? sub.expires_at)}، يعني قبل شهر من انتهاء الاشتراك.`}
            </Notice>
          )
        ) : (
          <Notice icon="information-circle-outline">استقبال طلبات Pro الجديدة والتجديد متوقف حاليًا. اشتراكك الحالي يبقى كما هو حتى نهايته.</Notice>
        )
      ) : o?.accepting && o.terms ? (
        <>
          <SectionTitle title={renewal ? 'شروط التجديد' : 'تفاصيل الاشتراك'} />
          <Sheet style={{ gap: space.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
              <AppText variant="display" tone="primary">{formatIQD(o.price_iqd)}</AppText>
              <AppText variant="body" tone="muted" style={{ paddingBottom: 4 }}>
                {`لمدة ${formatProDuration(o.duration_days ?? 365)}`}
              </AppText>
            </View>
            {o.terms.description ? <AppText variant="body">{o.terms.description}</AppText> : null}
            <TermsList terms={o.terms} zoneNames={o.free_delivery_zone_names ?? []} />
            <AppText variant="caption" tone="muted">
              {renewal
                ? 'تجديد اشتراك فعّال يضيف المدة إلى تاريخ انتهائه الحالي؛ وتجديد اشتراك منتهٍ يبدأ من يوم التفعيل الجديد.'
                : 'تبدأ المدة من يوم تفعيل الإدارة للاشتراك بعد استلام المبلغ.'}
            </AppText>
          </Sheet>
        </>
      ) : sub ? (
        <Notice icon="information-circle-outline">استقبال طلبات Pro الجديدة والتجديد متوقف حاليًا. اشتراكك الحالي يبقى كما هو حتى نهايته.</Notice>
      ) : null}

      {/* اختيار الجهة */}
      {canRequest && user ? (
        <>
          <SectionTitle title="جهتك التعليمية" />
          <Field label="ابحث عن مدرستك أو كليتك أو جامعتك أو معهدك" value={search} onChangeText={setSearch} placeholder="اكتب جزءًا من الاسم" returnKeyType="search" />
          {partners.isLoading ? (
            <Loading />
          ) : partners.error ? (
            <ErrorState error={partners.error} onRetry={partners.refetch} />
          ) : (
            <Sheet padded={false}>
              {(partners.data ?? []).length === 0 ? (
                <View style={{ padding: space.lg }}>
                  <AppText variant="body" tone="muted">
                    {search.trim() ? 'لا توجد جهة بهذا الاسم. جرّب كلمة أخرى أو اسأل في المحل.' : 'لا توجد جهات متاحة حاليًا.'}
                  </AppText>
                </View>
              ) : (
                (partners.data ?? []).map((p, i) => (
                  <View key={p.id}>
                    {i > 0 ? <Divider /> : null}
                    <PartnerRow p={p} selected={picked?.id === p.id} onPress={() => { setPicked(p); setError(null); }} />
                  </View>
                ))
              )}
            </Sheet>
          )}
          {picked && !(partners.data ?? []).some((p) => p.id === picked.id) ? (
            <AppText variant="caption" tone="muted">{`الجهة المختارة: ${picked.name}`}</AppText>
          ) : null}
        </>
      ) : null}

      {!o?.accepting && !sub && !pending ? (
        <Notice icon="information-circle-outline">استقبال اشتراكات Pro متوقف حاليًا.</Notice>
      ) : null}

      {/* السجل */}
      {my?.history.length ? (
        <>
          <SectionTitle title="سجل الاشتراك" />
          <Sheet padded={false}>
            {my.history.map((h, i) => (
              <View key={h.id}>
                {i > 0 ? <Divider /> : null}
                <View style={{ padding: space.md, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                    <LtrText variant="bodyStrong">{h.ref_number}</LtrText>
                    <AppText variant="caption" tone="muted" style={{ flex: 1 }}>
                      {h.kind === 'renewal' ? 'تجديد' : 'اشتراك جديد'}
                    </AppText>
                    <AppText variant="label" tone={h.status === 'approved' ? (h.refunded_at ? 'danger' : 'success') : h.status === 'pending_payment' ? 'accent' : 'muted'}>
                      {h.refunded_at ? 'مسترد' : PRO_REQUEST_STATUS_LABELS[h.status]}
                    </AppText>
                  </View>
                  <AppText variant="caption" tone="muted">
                    {`${formatIQD(h.price_iqd)} · ${h.partner_name} · ${formatDate(h.created_at)}`}
                  </AppText>
                  {h.period_start && h.period_end ? (
                    <AppText variant="caption" tone="muted">{`المدة: ${formatDate(h.period_start)} ← ${formatDate(h.period_end)}`}</AppText>
                  ) : null}
                  {h.reject_reason ? <AppText variant="caption" tone="danger">{`السبب: ${h.reject_reason}`}</AppText> : null}
                </View>
              </View>
            ))}
          </Sheet>
        </>
      ) : null}
    </Screen>
  );
}

function SubscriptionCard({ sub }: { sub: NonNullable<MyPro['subscription']> }) {
  const c = useColors();
  const active = sub.state === 'active';
  const tone = active ? c.success : sub.state === 'cancelled' ? c.danger : c.muted;
  return (
    <View style={{ borderRadius: radius.sheet, borderWidth: 2, borderColor: active ? c.accent : c.rule, backgroundColor: c.sheet, padding: space.lg, gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Ionicons name={active ? 'sparkles' : 'time-outline'} size={22} color={active ? c.accent : tone} />
        <AppText variant="heading" style={{ flex: 1 }}>
          {active ? 'اشتراكك في Pro فعّال' : sub.state === 'expired' ? 'انتهى اشتراكك في Pro' : 'أُلغي اشتراكك في Pro'}
        </AppText>
      </View>
      <KeyValue label="الجهة" value={sub.partner_name} />
      <KeyValue label="أول تفعيل" value={formatDate(sub.first_activated_at)} />
      <KeyValue label="بداية المدة الحالية" value={formatDate(sub.current_period_start)} />
      <KeyValue label={active ? 'ينتهي في' : 'انتهى في'} value={formatDate(sub.cancelled_at ?? sub.expires_at)} strong />
      {sub.cancel_reason ? <AppText variant="caption" tone="danger">{`سبب الإلغاء: ${sub.cancel_reason}`}</AppText> : null}
      <AppText variant="caption" tone="muted">
        {active
          ? 'تُطبق أسعار Pro تلقائيًا على طلباتك الجديدة، ويتحقق المكتب من الاشتراك عند تأكيد كل طلب.'
          : 'لا تُطبق مزايا Pro على الطلبات الجديدة. الطلبات السابقة تحتفظ بأسعارها.'}
      </AppText>
      <Divider />
      <AppText variant="bodyStrong">{active ? 'مزايا اشتراكك' : 'المزايا التي كانت في اشتراكك'}</AppText>
      <TermsList terms={sub.terms} zoneNames={sub.free_delivery_zone_names ?? []} />
    </View>
  );
}

function TermsList({ terms, zoneNames }: { terms: ProTerms; zoneNames: string[] }) {
  const c = useColors();
  const lines: string[] = [];
  if (terms.default_pct > 0) {
    lines.push(
      terms.scope === 'all'
        ? `خصم ${terms.default_pct}% على المنتجات والخدمات${Object.values(terms.rules).some((r) => r.m === 'exclude') ? ' (عدا عناصر غير مشمولة يظهر عليها ذلك)' : ''}.`
        : `خصم على منتجات وخدمات مختارة — يظهر سعر Pro على كل عنصر مشمول.`,
    );
  } else if (Object.values(terms.rules).some((r) => r.m === 'include')) {
    lines.push('خصم على منتجات وخدمات مختارة — يظهر سعر Pro على كل عنصر مشمول.');
  }
  lines.push(terms.quote_discount ? 'يشمل الخصم العناصر التي يحدد المكتب سعرها بعد المراجعة.' : 'العناصر التي يُحدد سعرها بعد المراجعة غير مشمولة بالخصم.');
  const fd = describeFreeDelivery(terms, zoneNames);
  if (fd) lines.push(`${fd} ولا يشمل المناطق غير المدعومة بالتوصيل.`);
  terms.benefits.forEach((b) => lines.push(b));

  return (
    <View style={{ gap: 6 }}>
      {lines.map((l, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
          <Ionicons name="checkmark-circle" size={18} color={c.accent} style={{ marginTop: 2 }} />
          <AppText variant="body" style={{ flex: 1 }}>{l}</AppText>
        </View>
      ))}
      {terms.terms_note ? (
        <AppText variant="caption" tone="muted">{terms.terms_note}</AppText>
      ) : null}
    </View>
  );
}

function PartnerRow({ p, selected, onPress }: { p: ProPartner; selected: boolean; onPress: () => void }) {
  const c = useColors();
  const logo = publicImageUrl(p.logo_path);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, backgroundColor: selected ? c.accentSoft : pressed ? c.raised : 'transparent' })}
    >
      <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: c.raised, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {logo ? <Image source={{ uri: logo }} style={{ width: 40, height: 40 }} contentFit="cover" /> : <Ionicons name="school-outline" size={20} color={c.primary} />}
      </View>
      <View style={{ flex: 1 }}>
        <AppText variant="bodyStrong" numberOfLines={2}>{p.name}</AppText>
        <AppText variant="caption" tone="muted">{PARTNER_KIND_LABELS[p.kind]}</AppText>
      </View>
      <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={22} color={selected ? c.accent : c.muted} />
    </Pressable>
  );
}
