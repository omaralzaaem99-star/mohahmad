import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { formatIQD, type OrderFile, type ServiceOption } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Chip, ChipRow } from '@/components/Chip';
import { Field } from '@/components/Field';
import { Stepper } from '@/components/Stepper';
import { CartButton, DateChips, Notice } from '@/components/Misc';
import { AttachFiles } from '@/components/AttachFiles';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { useService } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { space } from '@/theme/tokens';
import { ProPriceBlock, ProPriceTag } from '@/components/ProPrice';
import { SectionClosedNotice } from '@/components/SectionClosed';
import { useSectionClosed } from '@/lib/sections';

export default function ServiceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useService(id);
  const add = useCart((s) => s.add);
  const [chosen, setChosen] = useState<Record<string, ServiceOption>>({});
  const [qty, setQty] = useState(1);
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState<string | undefined>();
  const [details, setDetails] = useState('');
  const [files, setFiles] = useState<OrderFile[]>([]);
  const [error, setError] = useState<string | null>(null);

  const s = q.data;
  const closed = useSectionClosed({ categoryId: s?.category_id });
  const groups = useMemo(() => {
    const m = new Map<string, { label: string; options: ServiceOption[] }>();
    for (const o of (s?.service_options ?? []).filter((x) => x.is_visible).sort((a, b) => a.sort - b.sort)) {
      if (!m.has(o.group_key)) m.set(o.group_key, { label: o.group_label, options: [] });
      m.get(o.group_key)!.options.push(o);
    }
    return [...m.entries()];
  }, [s]);

  // الخيار الافتراضي لكل مجموعة
  useEffect(() => {
    const d: Record<string, ServiceOption> = {};
    for (const [k, g] of groups) {
      const def = g.options.find((o) => o.is_default) ?? g.options[0];
      if (def) d[k] = def;
    }
    setChosen(d);
  }, [groups]);

  if (q.isLoading) return <Screen back><Loading /></Screen>;
  if (q.error) return <Screen back><ErrorState error={q.error} onRetry={q.refetch} /></Screen>;
  if (!s || s.archived_at || !s.is_visible) return <Screen back><EmptyState icon="file-tray-outline" title="الخدمة غير متاحة" /></Screen>;

  const isQuote = s.pricing_mode === 'quote';
  const unit = isQuote || s.base_price_iqd == null ? null : s.base_price_iqd + Object.values(chosen).reduce((x, o) => x + o.price_delta_iqd, 0);
  const proItem = { kind: 'service' as const, serviceId: s.id, categoryId: s.category_id };

  const submit = () => {
    if (s.needs_title && !title.trim()) return setError('اكتب العنوان.');
    if (s.needs_due_date && !dueDate) return setError('اختر الموعد المطلوب.');
    if (s.requires_file && files.length === 0) return setError('أرفق الملف المطلوب.');
    setError(null);
    const fields: Record<string, string> = {};
    if (title.trim()) fields.title = title.trim();
    if (dueDate) fields.due_date = dueDate;
    if (details.trim()) fields.details = details.trim();
    add({
      kind: 'service',
      serviceId: s.id,
      categoryId: s.category_id,
      name: s.name,
      pricingMode: s.pricing_mode,
      basePrice: s.base_price_iqd,
      options: Object.values(chosen).map((o) => ({ id: o.id, label: o.label, group: o.group_label, delta: o.price_delta_iqd })),
      quantity: qty,
      fields: Object.keys(fields).length ? fields : undefined,
      files: files.length ? files.map((f) => ({ id: f.id, name: f.original_name, path: f.path })) : undefined,
    });
    router.push('/cart');
  };

  return (
    <Screen
      back
      title={s.name}
      right={<CartButton />}
      footer={
        <>
          <SectionClosedNotice closed={closed} />
          {error ? <Notice tone="danger" icon="alert-circle-outline">{error}</Notice> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <View style={{ flex: 1 }}>
              <AppText variant="caption" tone="muted">
                السعر
              </AppText>
              <AppText variant="number" tone="primary">
                {unit == null ? 'عرض سعر بعد المراجعة' : formatIQD(unit * qty)}
              </AppText>
              <ProPriceTag item={proItem} unit={unit} quantity={qty} />
            </View>
            <Button title="أضف إلى السلة" icon="bag-add-outline" full={false} onPress={submit} disabled={!!closed} />
          </View>
        </>
      }
    >
      {s.description ? <AppText variant="body">{s.description}</AppText> : null}
      {s.requires_visit ? <Notice tone="attention" icon="walk-outline">{s.visit_note ?? 'هذه الخدمة تحتاج حضورك للمكتب.'}</Notice> : null}
      {isQuote ? <Notice>نراجع طلبك ونرسل لك عرض سعر توافق عليه قبل أن نبدأ.</Notice> : null}
      <ProPriceBlock item={proItem} unit={unit} quantity={qty} />

      {groups.map(([key, g]) => (
        <View key={key} style={{ gap: space.sm }}>
          <AppText variant="heading">{g.label}</AppText>
          <ChipRow>
            {g.options.map((o) => (
              <Chip
                key={o.id}
                label={o.label}
                selected={chosen[key]?.id === o.id}
                trailing={o.price_delta_iqd ? `+ ${formatIQD(o.price_delta_iqd)}` : undefined}
                onPress={() => setChosen((cur) => ({ ...cur, [key]: o }))}
              />
            ))}
          </ChipRow>
        </View>
      ))}

      {s.needs_title ? <Field label="العنوان" value={title} onChangeText={setTitle} placeholder="مثال: أثر التلوث على المياه الجوفية" maxLength={200} /> : null}
      {s.needs_due_date ? (
        <View style={{ gap: space.sm }}>
          <AppText variant="heading">الموعد المطلوب</AppText>
          <DateChips value={dueDate} onChange={setDueDate} />
        </View>
      ) : null}
      {s.allows_files || s.requires_file ? (
        <View style={{ gap: space.sm }}>
          <AppText variant="heading">الملفات {s.requires_file ? '' : '(اختياري)'}</AppText>
          <AttachFiles kind="documents" max={10} redirect={`/service/${s.id}`} onChange={setFiles} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <AppText variant="heading" style={{ flex: 1 }}>
          العدد
        </AppText>
        <Stepper value={qty} onChange={setQty} max={s.max_quantity} />
      </View>
      <Field label="تفاصيل إضافية" optional value={details} onChangeText={setDetails} multiline maxLength={500} placeholder="اسم الجامعة، القسم، اسم الأستاذ، متطلبات التنسيق…" />
    </Screen>
  );
}
