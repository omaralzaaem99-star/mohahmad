import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { IconButton } from './Button';
import { useColors } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';
import { useCart, cartSummary } from '@/lib/cart';
import { publicImageUrl } from '@/lib/supabase';

const BRAND_MARK = require('../../assets/brand-mark.png');

/**
 * علامة ريتاج المدمجة في التطبيق، أو شعار مرفوع من لوحة الإدارة إن كان بصيغة شفافة (PNG/WebP).
 * صور JPG تأتي بخلفية بيضاء تكسر الواجهة الداكنة، فنعرض بدلها العلامة المدمجة.
 */
export function Logo({ path, size = 44 }: { path?: string | null; size?: number }) {
  const c = useColors();
  const url = path && /\.(png|webp)$/i.test(path) ? publicImageUrl(path) : null;
  return (
    <View
      accessibilityLabel="شعار مكتب ريتاج"
      accessibilityRole="image"
      style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: c.sheet, borderWidth: 1, borderColor: c.rule, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}
    >
      <Image source={url ? { uri: url } : BRAND_MARK} style={{ width: size * 0.78, height: size * 0.78 }} contentFit="contain" />
    </View>
  );
}

export function CartButton() {
  const count = useCart((s) => cartSummary(s.items).count);
  return <IconButton icon="bag-handle-outline" label={count ? `السلة، ${count} عنصر` : 'السلة'} badge={count} onPress={() => router.push('/cart')} />;
}

export function ListRow({
  icon,
  title,
  subtitle,
  onPress,
  danger,
  trailing,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  danger?: boolean;
  trailing?: React.ReactNode;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && onPress ? { backgroundColor: c.raised } : null]}
    >
      {icon ? (
        <View style={[styles.rowIcon, { backgroundColor: danger ? c.dangerSoft : c.primarySoft }]}>
          <Ionicons name={icon} size={20} color={danger ? c.danger : c.primary} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <AppText variant="body" tone={danger ? 'danger' : 'default'}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="muted">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {trailing ?? (onPress ? <Ionicons name="chevron-back" size={18} color={c.faint} /> : null)}
    </Pressable>
  );
}

const DAY_FMT = new Intl.DateTimeFormat('ar-IQ-u-nu-latn', { weekday: 'short', timeZone: 'Asia/Baghdad' });
const NUM_FMT = new Intl.DateTimeFormat('ar-IQ-u-nu-latn', { day: 'numeric', month: 'short', timeZone: 'Asia/Baghdad' });

/** اختيار موعد خلال الأسبوعين القادمين بدون مكتبات تقويم إضافية */
export function DateChips({ value, onChange, days = 14 }: { value?: string; onChange: (iso: string) => void; days?: number }) {
  const c = useColors();
  const list = Array.from({ length: days }).map((_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i + 1);
    return d.toISOString().slice(0, 10);
  });
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {list.map((iso) => {
        const d = new Date(iso + 'T12:00:00');
        const active = value === iso;
        return (
          <Pressable
            key={iso}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${DAY_FMT.format(d)} ${NUM_FMT.format(d)}`}
            onPress={() => onChange(iso)}
            style={[styles.day, { borderColor: active ? c.primary : c.ruleStrong, backgroundColor: active ? c.primary : c.sheet }]}
          >
            <AppText variant="caption" align="center" color={active ? c.onPrimary : c.muted} style={active ? { opacity: 0.8 } : undefined}>
              {DAY_FMT.format(d)}
            </AppText>
            <AppText variant="label" align="center" color={active ? c.onPrimary : c.inkText}>
              {NUM_FMT.format(d)}
            </AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Notice({ tone = 'info', icon = 'information-circle-outline', children }: { tone?: 'info' | 'attention' | 'danger'; icon?: keyof typeof Ionicons.glyphMap; children: React.ReactNode }) {
  const c = useColors();
  const t = { info: { bg: c.infoSoft, fg: c.info }, attention: { bg: c.accentSoft, fg: c.attention }, danger: { bg: c.dangerSoft, fg: c.danger } }[tone];
  return (
    <View style={[styles.notice, { backgroundColor: t.bg }]}>
      <Ionicons name={icon} size={20} color={t.fg} />
      <AppText variant="caption" color={t.fg} style={{ flex: 1 }}>
        {children}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 60, paddingHorizontal: space.lg, paddingVertical: space.sm },
  rowIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  day: { width: 72, borderRadius: radius.control, borderWidth: 1.5, paddingVertical: 8, gap: 2 },
  notice: { flexDirection: 'row', gap: 10, padding: space.md, borderRadius: radius.sheet, alignItems: 'flex-start' },
});
