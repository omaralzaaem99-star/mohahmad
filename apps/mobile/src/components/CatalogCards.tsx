import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { formatIQD, type Category } from '@retaj/shared';
import { AppText } from './AppText';
import { useColors } from '@/theme/theme';
import { inkOnPaper, mix, paperShadow, radius, readableOn, space } from '@/theme/tokens';
import { publicImageUrl } from '@/lib/supabase';
import type { ProductWithVariants } from '@/lib/api';
import { ProPriceTag } from './ProPrice';

function categoryColors(category: Category, fallback: string) {
  const tint = category.tint && /^#[0-9A-Fa-f]{6}$/.test(category.tint) ? category.tint : fallback;
  const fg = inkOnPaper(tint);
  return { fg, bg: mix(fg, '#FFFFFF', 0.88) };
}

type IconName = keyof typeof Ionicons.glyphMap;

/** صف في صفحة الأقسام (للأقسام ولحكايتي): أيقونة ملونة، الاسم، ووصف قصير */
export function CategoryRow({
  label,
  description,
  icon,
  tint,
  onPress,
  unavailable,
}: {
  label: string;
  description?: string | null;
  icon: IconName;
  tint: string;
  onPress: () => void;
  /** القسم ظاهر لكنه لا يستقبل طلبات: باهت مع «غير متوفر» */
  unavailable?: boolean;
}) {
  const c = useColors();
  const fg = inkOnPaper(tint);
  const bg = mix(fg, '#FFFFFF', 0.88);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unavailable ? `${label}، غير متوفر حاليًا` : label}
      accessibilityHint={description ?? undefined}
      onPress={onPress}
      style={({ pressed }) => [styles.rowTile, paperShadow, { backgroundColor: pressed ? c.raised : c.sheet }]}
    >
      <View style={[styles.iconWrap, { backgroundColor: bg, marginBottom: 0, opacity: unavailable ? 0.45 : 1 }]}>
        <Ionicons name={icon} size={24} color={fg} />
      </View>
      <View style={{ flex: 1, opacity: unavailable ? 0.6 : 1 }}>
        <AppText variant="heading" numberOfLines={1}>
          {label}
        </AppText>
        {description ? (
          <AppText variant="caption" tone="muted" numberOfLines={2}>
            {description}
          </AppText>
        ) : null}
      </View>
      {unavailable ? <ClosedTag /> : <Ionicons name="chevron-back" size={18} color={c.faint} />}
    </Pressable>
  );
}

/** شارة «غير متوفر» الصغيرة */
function ClosedTag({ style }: { style?: object }) {
  const c = useColors();
  return (
    <View style={[styles.closedTag, { backgroundColor: c.sheet, borderColor: c.rule }, style]}>
      <AppText variant="caption" tone="muted" style={{ fontSize: 11, lineHeight: 15 }}>
        غير متوفر
      </AppText>
    </View>
  );
}

/** بطاقة قسم في صفحة الأقسام: أيقونة ملونة، الاسم، ووصف قصير */
export function CategoryTile({ category, onPress, wide }: { category: Category; onPress: () => void; wide?: boolean }) {
  const c = useColors();
  const col = categoryColors(category, c.primary);
  if (wide) {
    // في صفحة الأقسام: صف أفقي كقوائم الهاتف
    const tint = category.tint && /^#[0-9A-Fa-f]{6}$/.test(category.tint) ? category.tint : c.primary;
    return (
      <CategoryRow
        label={category.name}
        description={category.description}
        icon={(category.icon as IconName) ?? 'albums-outline'}
        tint={tint}
        onPress={onPress}
        unavailable={category.is_available === false}
      />
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={category.name}
      accessibilityHint={category.description ?? undefined}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, paperShadow, { backgroundColor: pressed ? c.raised : c.sheet, minWidth: '46%' }]}
    >
      <View style={[styles.iconWrap, { backgroundColor: col.bg }]}>
        <Ionicons name={(category.icon as IconName) ?? 'albums-outline'} size={24} color={col.fg} />
      </View>
      <AppText variant="heading" numberOfLines={1}>
        {category.name}
      </AppText>
      {category.description ? (
        <AppText variant="caption" tone="muted" numberOfLines={2}>
          {category.description}
        </AppText>
      ) : null}
    </Pressable>
  );
}

/** اختصار خدمة في الرئيسية: أيقونة في مربع ملون واسم قصير تحتها */
export function ServiceShortcut({ category, onPress }: { category: Category; onPress: () => void }) {
  const c = useColors();
  const tint = category.tint && /^#[0-9A-Fa-f]{6}$/.test(category.tint) ? category.tint : c.primary;
  return (
    <ShortcutTile
      label={category.name}
      icon={(category.icon as IconName) ?? 'albums-outline'}
      tint={tint}
      onPress={onPress}
      unavailable={category.is_available === false}
    />
  );
}

/** أيقونة في شبكة «الخدمات» بالرئيسية — نفس الشكل للأقسام ولحكايتي */
export function ShortcutTile({
  label,
  icon,
  tint,
  onPress,
  unavailable,
}: {
  label: string;
  icon: IconName;
  tint: string;
  onPress: () => void;
  unavailable?: boolean;
}) {
  const fg = inkOnPaper(tint);
  const bg = mix(fg, '#FFFFFF', 0.88);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unavailable ? `${label}، غير متوفر حاليًا` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.shortcut, { opacity: pressed ? 0.7 : 1 }]}
    >
      <View>
        <View style={[styles.shortcutIcon, { backgroundColor: bg, opacity: unavailable ? 0.45 : 1 }]}>
          <Ionicons name={icon} size={26} color={fg} />
        </View>
        {unavailable ? <ClosedTag style={styles.shortcutTag} /> : null}
      </View>
      <AppText variant="label" align="center" numberOfLines={2} style={{ fontSize: 12.5, lineHeight: 18, opacity: unavailable ? 0.6 : 1 }}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function priceLabel(p: Pick<ProductWithVariants, 'pricing_mode' | 'price_iqd' | 'product_variants' | 'has_variants'>) {
  if (p.pricing_mode === 'quote' || p.price_iqd == null) return 'حسب الطلب';
  const prices = p.has_variants
    ? p.product_variants.filter((v) => v.is_active).map((v) => v.price_iqd ?? p.price_iqd!)
    : [p.price_iqd];
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return min === max ? formatIQD(min) : `من ${formatIQD(min)}`;
}

/** أقل سعر للمنتج (للبطاقة)، وهل تختلف أسعار متغيراته */
export function minPrice(p: Pick<ProductWithVariants, 'pricing_mode' | 'price_iqd' | 'product_variants' | 'has_variants'>) {
  if (p.pricing_mode === 'quote' || p.price_iqd == null) return { min: null, varies: false };
  const prices = p.has_variants
    ? p.product_variants.filter((v) => v.is_active).map((v) => v.price_iqd ?? p.price_iqd!)
    : [p.price_iqd];
  if (!prices.length) return { min: p.price_iqd, varies: false };
  return { min: Math.min(...prices), varies: Math.min(...prices) !== Math.max(...prices) };
}

export function stockState(p: ProductWithVariants): 'in' | 'low' | 'out' | 'untracked' {
  if (!p.track_stock) return 'untracked';
  const qty = p.has_variants ? p.product_variants.filter((v) => v.is_active).reduce((s, v) => s + v.stock_qty, 0) : p.stock_qty;
  if (qty <= 0) return 'out';
  if (qty <= p.low_stock_threshold) return 'low';
  return 'in';
}

export function ProductCard({ product, onPress, compact }: { product: ProductWithVariants; onPress: () => void; compact?: boolean }) {
  const c = useColors();
  const img = publicImageUrl(product.cover_path);
  const stock = stockState(product);
  const meta = product.teacher_name ?? product.author;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${product.name}، ${priceLabel(product)}${stock === 'out' ? '، نفدت الكمية' : ''}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, paperShadow, { backgroundColor: c.sheet, width: compact ? 156 : undefined, flex: compact ? undefined : 1 }, pressed && { backgroundColor: c.raised }]}
    >
      <View style={[styles.cover, { backgroundColor: c.raised }]}>
        {img ? (
          <Image source={{ uri: img }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
        ) : (
          <Ionicons name="book-outline" size={36} color={c.faint} />
        )}
        {stock === 'out' || stock === 'low' ? (
          <View style={[styles.flag, { backgroundColor: stock === 'out' ? c.danger : c.accentFill }]}>
            <AppText variant="label" color={readableOn(stock === 'out' ? c.danger : c.accentFill)} style={{ fontSize: 11, lineHeight: 16 }}>
              {stock === 'out' ? 'نفدت' : 'كمية محدودة'}
            </AppText>
          </View>
        ) : null}
      </View>
      <View style={{ padding: space.md, gap: 2 }}>
        <AppText variant="bodyStrong" numberOfLines={2} style={{ minHeight: 48, fontSize: 14.5, lineHeight: 24 }}>
          {product.name}
        </AppText>
        {meta ? (
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {meta}
          </AppText>
        ) : null}
        <AppText variant="number" tone="primary">
          {priceLabel(product)}
        </AppText>
        <ProPriceTag
          item={{ kind: 'product', productId: product.id, categoryId: product.category_id }}
          unit={minPrice(product).min}
          prefix={minPrice(product).varies ? 'من ' : ''}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { flex: 1, borderRadius: radius.tile, padding: space.lg, gap: 4, minHeight: 138 },
  rowTile: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.tile, padding: space.md, paddingVertical: 14 },
  iconWrap: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  shortcut: { width: '25%', alignItems: 'center', gap: 6, paddingHorizontal: 2, marginBottom: space.md },
  shortcutIcon: { width: 58, height: 58, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  shortcutTag: { position: 'absolute', bottom: -7, alignSelf: 'center' },
  closedTag: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1 },
  card: { borderRadius: radius.sheet, overflow: 'hidden' },
  cover: { aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  flag: { position: 'absolute', top: 8, start: 8, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
});
