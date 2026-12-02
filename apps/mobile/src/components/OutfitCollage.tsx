import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import type { StyliItem } from '@retaj/shared';
import { useColors } from '@/theme/theme';
import { radius } from '@/theme/tokens';

/**
 * صورة التنسيقة: تجميع صور قطع الطالب نفسها (لا صور مولّدة).
 * قطعة كبيرة للجسم (التيشرت أو الفستان) وبجانبها الباقي من الرأس للقدم.
 */
export function OutfitCollage({
  items,
  urls,
  size,
  onOpen,
}: {
  items: StyliItem[];
  urls: Record<string, string> | undefined;
  size: number;
  /** الضغط على صورة قطعة يفتحها بالشاشة الكاملة */
  onOpen?: (item: StyliItem) => void;
}) {
  const c = useColors();
  const gap = 6;
  const tile = (it: StyliItem | undefined, w: number, h: number, key: string) => {
    const uri = it ? urls?.[it.image_path] : undefined;
    return (
      <Pressable
        key={key}
        disabled={!onOpen || !uri}
        onPress={it && onOpen ? () => onOpen(it) : undefined}
        accessibilityRole={onOpen && uri ? 'imagebutton' : undefined}
        accessibilityLabel={onOpen && uri ? `كبّر صورة ${it?.label ?? 'القطعة'}` : undefined}
        style={[styles.tile, { width: w, height: h, backgroundColor: c.raised, borderColor: c.rule }]}
      >
        {uri ? (
          <Image source={{ uri, cacheKey: it!.image_path }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
        ) : (
          <Ionicons name="shirt-outline" size={Math.min(w, h) / 3} color={c.ruleStrong} />
        )}
      </Pressable>
    );
  };

  if (items.length === 0) return <View style={{ width: size, height: size }} />;
  if (items.length === 1) return tile(items[0], size, size, 'only');
  if (items.length === 2) {
    const w = (size - gap) / 2;
    return <View style={[styles.row, { gap }]}>{items.map((it, i) => tile(it, w, size, `t${i}`))}</View>;
  }

  // البطل: أول قطعة للجسم، والبقية عمود جانبي
  const heroIdx = Math.max(0, items.findIndex((i) => ['dress', 'abaya', 'top', 'outerwear'].includes(i.category ?? '')));
  const hero = items[heroIdx]!;
  const rest = items.filter((_, i) => i !== heroIdx).slice(0, 4);
  const heroW = Math.round(size * 0.58);
  const sideW = size - heroW - gap;
  const sideH = (size - gap * (rest.length - 1)) / rest.length;
  return (
    <View style={[styles.row, { gap, width: size, height: size }]}>
      {tile(hero, heroW, size, 'hero')}
      <View style={{ gap }}>{rest.map((it, i) => tile(it, sideW, sideH, `s${i}`))}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  tile: { borderRadius: radius.control, overflow: 'hidden', borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
