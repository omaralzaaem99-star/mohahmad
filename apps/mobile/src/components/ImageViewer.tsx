import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StatusBar, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { space } from '@/theme/tokens';

export type ViewerImage = { uri: string; key: string; label?: string | null };

/**
 * عارض صور بالشاشة الكاملة. التنقل بين الصور بأزرار جانبية (أوضح وأثبت من السحب مع اتجاه RTL على أندرويد)،
 * والإغلاق بزر ✕ أو زر الرجوع. التكبير بالأصابع على آيفون؛ على أندرويد الصورة تملأ الشاشة.
 */
export function ImageViewer({
  images,
  index,
  onClose,
}: {
  images: ViewerImage[];
  index: number | null;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(index ?? 0);
  const open = index != null && images.length > 0;

  useEffect(() => {
    if (index != null) setPage(Math.min(index, Math.max(0, images.length - 1)));
  }, [index, images.length]);

  const i = Math.min(page, Math.max(0, images.length - 1));
  const current = images[i];
  const many = images.length > 1;

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent supportedOrientations={['portrait']}>
      <StatusBar barStyle="light-content" />
      <View style={styles.backdrop}>
        {current ? (
          <ScrollView
            key={current.key}
            contentContainerStyle={styles.center}
            maximumZoomScale={Platform.OS === 'ios' ? 4 : 1}
            minimumZoomScale={1}
            centerContent
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
          >
            <Image
              source={{ uri: current.uri, cacheKey: current.key }}
              style={{ width, height: height - insets.top - insets.bottom - 140 }}
              contentFit="contain"
              transition={150}
              accessibilityLabel={current.label ?? 'صورة'}
            />
          </ScrollView>
        ) : null}

        <View style={[styles.top, { paddingTop: insets.top + space.sm }]} pointerEvents="box-none">
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="إغلاق" hitSlop={12} style={styles.round}>
            <Ionicons name="close" size={26} color="#fff" />
          </Pressable>
          {many ? <AppText variant="caption" style={styles.count}>{`${i + 1} / ${images.length}`}</AppText> : null}
        </View>

        {many ? (
          <>
            {/* التطبيق RTL: start = اليمين (السابقة)، end = اليسار (التالية) */}
            <Pressable
              onPress={() => setPage(Math.max(0, i - 1))}
              disabled={i === 0}
              accessibilityRole="button"
              accessibilityLabel="الصورة السابقة"
              hitSlop={10}
              style={[styles.round, styles.side, { start: space.md, opacity: i === 0 ? 0.3 : 1 }]}
            >
              <Ionicons name="chevron-forward" size={26} color="#fff" />
            </Pressable>
            <Pressable
              onPress={() => setPage(Math.min(images.length - 1, i + 1))}
              disabled={i === images.length - 1}
              accessibilityRole="button"
              accessibilityLabel="الصورة التالية"
              hitSlop={10}
              style={[styles.round, styles.side, { end: space.md, opacity: i === images.length - 1 ? 0.3 : 1 }]}
            >
              <Ionicons name="chevron-back" size={26} color="#fff" />
            </Pressable>
          </>
        ) : null}

        {current?.label ? (
          <View style={[styles.bottom, { paddingBottom: insets.bottom + space.lg }]} pointerEvents="none">
            <AppText variant="bodyStrong" style={styles.label} numberOfLines={2}>{current.label}</AppText>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000' },
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  side: { position: 'absolute', top: '50%', marginTop: -22 },
  count: { color: '#fff', backgroundColor: 'rgba(255,255,255,0.16)', paddingHorizontal: space.md, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, alignItems: 'center' },
  label: { color: '#fff', textAlign: 'center' },
});
