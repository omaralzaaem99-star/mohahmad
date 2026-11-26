import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { formatIQD, type ExtraOption, type OrderFile } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { CheckRow, Chip, ChipRow } from '@/components/Chip';
import { Field } from '@/components/Field';
import { Stepper } from '@/components/Stepper';
import { Sheet } from '@/components/Sheet';
import { CartButton, DateChips, Notice } from '@/components/Misc';
import { AttachFiles } from '@/components/AttachFiles';
import { ErrorState, Loading, EmptyState } from '@/components/States';
import { stockState } from '@/components/CatalogCards';
import { ProPriceBlock, ProPriceTag } from '@/components/ProPrice';
import { SectionClosedNotice } from '@/components/SectionClosed';
import { useSectionClosed } from '@/lib/sections';
import { useEducationMeta, useProduct } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { publicImageUrl } from '@/lib/supabase';
import { useColors } from '@/theme/theme';
import { space } from '@/theme/tokens';

const OCCASIONS = ['تخرج', 'نجاح', 'عيد ميلاد', 'مولود جديد', 'زواج', 'شكر وتقدير', 'أخرى'];

export default function ProductScreen() {
  const c = useColors();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useProduct(id);
  const meta = useEducationMeta();
  const add = useCart((s) => s.add);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [opts, setOpts] = useState<ExtraOption[]>([]);
  const [qty, setQty] = useState(1);
  const [occasion, setOccasion] = useState('');
  const [cardText, setCardText] = useState('');
  const [dueDate, setDueDate] = useState<string | undefined>();
  const [refFiles, setRefFiles] = useState<OrderFile[]>([]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const p = q.data;
  const closed = useSectionClosed({ categoryId: p?.category_id });
  const variants = useMemo(() => (p?.product_variants ?? []).filter((v) => v.is_active).sort((a, b) => a.sort - b.sort), [p]);
  const variant = variants.find((v) => v.id === variantId) ?? null;
  const images = useMemo(
    () => [p?.cover_path, ...(p?.product_images ?? []).sort((a, b) => a.sort - b.sort).map((i) => i.path)].map(publicImageUrl).filter(Boolean) as string[],
    [p],
  );

  if (q.isLoading) return <Screen back><Loading /></Screen>;
  if (q.error) return <Screen back><ErrorState error={q.error} onRetry={q.refetch} /></Screen>;
  if (!p || p.archived_at || !p.is_visible) return <Screen back><EmptyState icon="file-tray-outline" title="المنتج غير متوفر" /></Screen>;

  const fields = new Set(p.request_fields ?? []);
  const isQuote = p.pricing_mode === 'quote';
  const unit = isQuote ? null : (variant?.price_iqd ?? p.price_iqd ?? 0) + opts.reduce((s, o) => s + o.price_iqd, 0);
  const proItem = { kind: 'product' as const, productId: p.id, categoryId: p.category_id };
  const available = !p.track_stock ? Infinity : p.has_variants ? (variant?.stock_qty ?? 0) : p.stock_qty;
  const stock = stockState(p);
  const grade = meta.data?.grades.find((g) => g.id === p.grade_id)?.name;
  const subject = meta.data?.subjects.find((s) => s.id === p.subject_id)?.name;

  const addToCart = () => {
    if (p.has_variants && !variant) return setError('اختر اللون أو المقاس أولًا.');
    if (p.track_stock && qty > available) return setError(available > 0 ? `المتوفر ${available} فقط.` : 'نفدت الكمية.');
    if (fields.has('due_date') && !dueDate) return setError('اختر الموعد المطلوب.');
    setError(null);
    const f: Record<string, string> = {};
    if (occasion) f.occasion = occasion;
    if (cardText.trim()) f.card_text = cardText.trim();
    if (dueDate) f.due_date = dueDate;
    add({
      kind: 'product',
      productId: p.id,
      categoryId: p.category_id,
      variantId: variant?.id ?? null,
      name: p.name,
      variantName: variant?.name ?? null,
      coverPath: p.cover_path,
      pricingMode: p.pricing_mode,
      basePrice: isQuote ? null : (variant?.price_iqd ?? p.price_iqd),
      options: opts,
      quantity: qty,
      fields: Object.keys(f).length ? f : undefined,
      files: refFiles.length ? refFiles.map((x) => ({ id: x.id, name: x.original_name, path: x.path })) : undefined,
      notes: notes.trim() || undefined,
    });
    router.push('/cart');
  };

  return (
    <Screen
      back
      right={<CartButton />}
      footer={
        <>
          <SectionClosedNotice closed={closed} />
          {error ? <Notice tone="danger" icon="alert-circle-outline">{error}</Notice> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <View style={{ flex: 1 }}>
              <AppText variant="caption" tone="muted">
                {isQuote ? 'السعر' : 'المجموع'}
              </AppText>
              <AppText variant="number" tone="primary">
                {unit == null ? 'يحدد بعد المراجعة' : formatIQD(unit * qty)}
              </AppText>
              <ProPriceTag item={proItem} unit={unit} quantity={qty} />
            </View>
            <Button title="أضف إلى السلة" icon="bag-add-outline" full={false} onPress={addToCart} disabled={!!closed || (stock === 'out' && !p.has_variants)} />
          </View>
        </>
      }
    >
      {images.length ? (
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.lg }}>
          {images.map((u) => (
            <Image key={u} source={{ uri: u }} style={{ width, height: width * 0.9, backgroundColor: c.sheet }} contentFit="contain" accessibilityLabel={p.name} />
          ))}
        </ScrollView>
      ) : (
        <View style={[styles.placeholder, { backgroundColor: c.sheet, borderColor: c.rule }]}>
          <Ionicons name="image-outline" size={48} color={c.faint} />
        </View>
      )}

      <View style={{ gap: 6 }}>
        <AppText variant="display">{p.name}</AppText>
        {[p.teacher_name, p.author, grade, subject].filter(Boolean).length ? (
          <AppText variant="body" tone="muted">
            {[p.teacher_name, p.author, grade, subject].filter(Boolean).join('، ')}
          </AppText>
        ) : null}
        {p.track_stock ? (
          <AppText variant="label" tone={stock === 'out' ? 'danger' : stock === 'low' ? 'accent' : 'success'}>
            {stock === 'out' ? 'نفدت الكمية' : stock === 'low' ? 'كمية محدودة' : 'متوفر'}
          </AppText>
        ) : null}
        {p.description ? (
          <AppText variant="body" style={{ marginTop: 4 }}>
            {p.description}
          </AppText>
        ) : null}
      </View>

      <ProPriceBlock item={proItem} unit={unit} quantity={qty} />

      {variants.length ? (
        <View style={{ gap: space.sm }}>
          <AppText variant="heading">اختر النوع</AppText>
          <ChipRow>
            {variants.map((v) => (
              <Chip
                key={v.id}
                label={v.name}
                swatch={v.color_hex}
                selected={variantId === v.id}
                disabled={p.track_stock && v.stock_qty <= 0}
                trailing={v.price_iqd != null && v.price_iqd !== p.price_iqd ? formatIQD(v.price_iqd) : p.track_stock && v.stock_qty <= 0 ? 'نفد' : undefined}
                onPress={() => {
                  setVariantId(v.id);
                  setError(null);
                }}
              />
            ))}
          </ChipRow>
        </View>
      ) : null}

      {p.extra_options?.length ? (
        <Sheet>
          <AppText variant="heading">إضافات</AppText>
          {p.extra_options.map((o) => {
            const on = opts.some((x) => x.code === o.code);
            return (
              <CheckRow
                key={o.code}
                label={o.label}
                checked={on}
                trailing={`+ ${formatIQD(o.price_iqd)}`}
                onToggle={() => setOpts((xs) => (on ? xs.filter((x) => x.code !== o.code) : [...xs, o]))}
              />
            );
          })}
        </Sheet>
      ) : null}

      {fields.has('occasion') ? (
        <View style={{ gap: space.sm }}>
          <AppText variant="heading">المناسبة</AppText>
          <ChipRow>
            {OCCASIONS.map((o) => (
              <Chip key={o} label={o} selected={occasion === o} onPress={() => setOccasion(o)} />
            ))}
          </ChipRow>
        </View>
      ) : null}
      {fields.has('card_text') ? (
        <Field label="نص البطاقة" optional value={cardText} onChangeText={setCardText} multiline maxLength={300} placeholder="مثال: مبروك التخرج يا أحلى مهندسة" />
      ) : null}
      {fields.has('due_date') ? (
        <View style={{ gap: space.sm }}>
          <AppText variant="heading">متى تحتاجها؟</AppText>
          <DateChips value={dueDate} onChange={setDueDate} />
        </View>
      ) : null}
      {fields.has('reference_image') ? (
        <View style={{ gap: space.sm }}>
          <AppText variant="heading">صورة مرجعية</AppText>
          <AppText variant="caption" tone="muted">
            اختيارية — أرسل صورة للفكرة أو الصورة التي تريد طباعتها.
          </AppText>
          <AttachFiles kind="image" max={3} redirect={`/product/${p.id}`} onChange={setRefFiles} />
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <AppText variant="heading" style={{ flex: 1 }}>
          الكمية
        </AppText>
        <Stepper value={qty} onChange={setQty} max={p.track_stock && Number.isFinite(available) ? Math.max(1, available) : 100} />
      </View>
      <Field label="ملاحظات" optional value={notes} onChangeText={setNotes} multiline maxLength={1000} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  placeholder: { height: 220, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
