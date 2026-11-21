import { Alert, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { PRINT_LABELS, formatIQD, storyLabels } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Stepper } from '@/components/Stepper';
import { Sheet, KeyValue, Divider } from '@/components/Sheet';
import { EmptyState } from '@/components/States';
import { Notice } from '@/components/Misc';
import { cartProSummary, itemLineEstimate, itemProEstimate, useCart, type CartItem } from '@/lib/cart';
import { useProPricing } from '@/lib/api';
import type { ProTerms } from '@retaj/shared';
import { useRequireAuth } from '@/lib/auth';
import { publicImageUrl } from '@/lib/supabase';
import { deleteUploadedFile } from '@/lib/upload';
import { useColors } from '@/theme/theme';
import { space } from '@/theme/tokens';

export default function Cart() {
  const items = useCart((s) => s.items);
  const remove = useCart((s) => s.remove);
  const updateQty = useCart((s) => s.updateQty);
  const requireAuth = useRequireAuth();
  const pro = useProPricing();
  const sum = cartProSummary(items, pro.terms);
  const proActive = pro.mode === 'active';

  const onRemove = (i: CartItem) =>
    Alert.alert('حذف من السلة', 'هل تريد حذف هذا العنصر؟', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: () => {
          remove(i.key);
          // الملفات غير المرفقة بطلب تُحذف من التخزين فورًا
          const files = i.kind === 'print' ? [{ id: i.fileId, path: i.filePath }] : (i.files ?? []);
          files.forEach((f) => deleteUploadedFile(f).catch(() => undefined));
        },
      },
    ]);

  if (items.length === 0) {
    return (
      <Screen back title="السلة">
        <EmptyState icon="bag-handle-outline" title="سلتك فارغة" body="ارفع ملفًا للطباعة أو تصفح الأقسام." action="تصفح الأقسام" onAction={() => router.replace('/categories')} />
      </Screen>
    );
  }

  return (
    <Screen
      back
      title="السلة"
      subtitle={`${sum.count} ${sum.count === 1 ? 'عنصر' : 'عناصر'}`}
      footer={
        <>
          {proActive && sum.discount > 0 ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <AppText variant="caption" tone="muted" style={{ flex: 1 }}>الإجمالي قبل الخصم</AppText>
                <AppText variant="caption" tone="muted">{formatIQD(sum.subtotal)}</AppText>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <AppText variant="caption" tone="accent" style={{ flex: 1 }}>خصم Pro</AppText>
                <AppText variant="caption" tone="accent">− {formatIQD(sum.discount)}</AppText>
              </View>
            </>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <AppText variant="body" tone="muted" style={{ flex: 1 }}>
              {sum.needsQuote ? 'المجموع الحالي (غير نهائي)' : proActive && sum.discount > 0 ? 'الإجمالي بعد الخصم' : 'المجموع'}
            </AppText>
            <AppText variant="number">{formatIQD(proActive ? sum.after : sum.subtotal)}</AppText>
          </View>
          {pro.mode === 'offer' && sum.discount > 0 ? (
            <Pressable onPress={() => router.push('/pro')} accessibilityRole="link">
              <AppText variant="caption" tone="accent">
                {`مع Pro تدفع ${formatIQD(sum.after)} وتوفّر ${formatIQD(sum.discount)}. ${pro.pending ? 'طلبك بانتظار الدفع.' : 'اشترك في Pro واستفد من السعر ←'}`}
              </AppText>
            </Pressable>
          ) : null}
          <Button
            title="متابعة الطلب"
            icon="arrow-back"
            onPress={() => {
              if (requireAuth('/checkout')) router.push('/checkout');
            }}
          />
        </>
      }
    >
      {sum.needsQuote ? (
        <Notice tone="attention" icon="pricetag-outline">
          بعض العناصر يحدد سعرها بعد مراجعة المكتب. نرسل لك عرض سعر توافق عليه قبل التنفيذ، لذلك المجموع هنا غير نهائي.
        </Notice>
      ) : null}
      {items.map((i) => (
        <CartRow key={i.key} item={i} terms={pro.mode === 'none' ? null : pro.terms} onRemove={() => onRemove(i)} onQty={(q) => updateQty(i.key, q)} />
      ))}
      <Sheet>
        <KeyValue label="الأسعار" value={proActive ? 'تقديرية؛ الخادم يتحقق من اشتراكك ويحسب السعر عند التأكيد' : 'تقديرية ويُعاد حسابها عند التأكيد'} />
        <Divider />
        <KeyValue label="الدفع" value="عند الاستلام" />
      </Sheet>
    </Screen>
  );
}

function CartRow({ item, terms, onRemove, onQty }: { item: CartItem; terms: ProTerms | null; onRemove: () => void; onQty: (q: number) => void }) {
  const c = useColors();
  const line = itemLineEstimate(item);
  const pro = terms ? itemProEstimate(item, terms) : null;
  const img = item.kind === 'product' ? publicImageUrl(item.coverPath) : null;
  const details: string[] = [];
  if (item.kind === 'product') {
    if (item.variantName) details.push(item.variantName);
    item.options.forEach((o) => details.push(o.label));
    if (item.fields?.occasion) details.push(`المناسبة: ${item.fields.occasion}`);
    if (item.fields?.due_date) details.push(`الموعد: ${item.fields.due_date}`);
  } else if (item.kind === 'print') {
    const cfg = item.config;
    details.push(`${cfg.paper_size}، ${PRINT_LABELS.color_mode[cfg.color_mode]}، ${PRINT_LABELS.sides[cfg.sides]}`);
    details.push(`${cfg.copies} نسخة${cfg.page_range ? `، الصفحات ${cfg.page_range}` : ''}${item.pageCount ? ` من ${item.pageCount}` : ''}`);
  } else if (item.kind === 'story') {
    details.push(item.packageName);
    details.push(`${storyLabels.world(item.story.world, item.story.world_custom)}، ${storyLabels.lesson(item.story.lesson)}`);
    details.push(item.childPhotoId ? 'مع صورة الطفل' : 'بدون صورة للطفل');
  } else {
    item.options.forEach((o) => details.push(`${o.group}: ${o.label}`));
    if (item.fields?.title) details.push(item.fields.title);
    if (item.fields?.due_date) details.push(`الموعد: ${item.fields.due_date}`);
  }
  const files = item.kind === 'print' ? [{ id: item.fileId, name: item.fileName }] : item.kind === 'story' ? [] : (item.files ?? []);
  const name = item.kind === 'print' ? 'طباعة ملف' : item.name;

  return (
    <Sheet style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ width: 56, height: 56, borderRadius: 10, backgroundColor: c.raised, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          {img ? <Image source={{ uri: img }} style={{ width: 56, height: 56 }} contentFit="cover" /> : <Ionicons name={item.kind === 'print' ? 'print-outline' : item.kind === 'service' ? 'construct-outline' : item.kind === 'story' ? 'book-outline' : 'pricetag-outline'} size={24} color={c.primary} />}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyStrong" numberOfLines={2}>
            {name}
          </AppText>
          {details.map((d, idx) => (
            <AppText key={idx} variant="caption" tone="muted" numberOfLines={1}>
              {d}
            </AppText>
          ))}
          {files.map((f) => (
            <View key={f.id} style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
              <Ionicons name="document-attach-outline" size={14} color={c.muted} />
              <AppText variant="caption" tone="muted" numberOfLines={1}>
                {f.name}
              </AppText>
            </View>
          ))}
        </View>
        <Pressable onPress={onRemove} hitSlop={8} accessibilityRole="button" accessibilityLabel={`حذف ${name}`}>
          <Ionicons name="trash-outline" size={20} color={c.danger} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {item.kind !== 'print' && item.kind !== 'story' ? <Stepper value={item.quantity} onChange={onQty} /> : <View />}
        <View style={{ flex: 1 }} />
        <View style={{ alignItems: 'flex-end' }}>
          <AppText variant="number" tone={line == null ? 'accent' : 'primary'}>
            {line == null ? 'بعد المراجعة' : formatIQD(line)}
          </AppText>
          {pro && line != null && pro.pct > 0 ? (
            <AppText variant="label" tone="accent">{`سعر Pro ${formatIQD(line - pro.discount)} (−${pro.pct}%)`}</AppText>
          ) : pro && line == null && pro.pct > 0 && terms?.quote_discount ? (
            <AppText variant="caption" tone="accent">{`خصم Pro ${pro.pct}% بعد المراجعة`}</AppText>
          ) : pro && pro.pct === 0 ? (
            <AppText variant="caption" tone="faint">غير مشمول بخصم Pro</AppText>
          ) : null}
        </View>
      </View>
    </Sheet>
  );
}
