import { createElement, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { Button } from './Button';
import { useColors } from '@/theme/theme';
import { space } from '@/theme/tokens';

// react-native-pdf وحدة أصلية: متاحة في Development Build، وغير متاحة في Expo Go.
// نحمّلها بحذر حتى لا يتوقف التطبيق، ونعرض بديلًا لفتح الملف بتطبيق آخر.
// في نسخة الموقع: المتصفح يعرض PDF بنفسه داخل إطار، وبقية الملفات تُفتح في تبويب جديد.
const isWeb = Platform.OS === 'web';
let PdfView: any = null;
if (!isWeb) {
  try {
    PdfView = require('react-native-pdf').default;
  } catch {
    PdfView = null;
  }
}

export function FilePreviewModal({
  uri,
  mime,
  name,
  visible,
  onClose,
}: {
  uri: string | null;
  mime: string;
  name: string;
  visible: boolean;
  onClose: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState<{ cur: number; total: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const isImage = mime.startsWith('image/');
  const isPdf = mime === 'application/pdf';

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: c.paper, paddingTop: insets.top }}>
        <View style={styles.head}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="إغلاق المعاينة" hitSlop={10}>
            <Ionicons name="close" size={26} color={c.inkText} />
          </Pressable>
          <AppText variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
            {name}
          </AppText>
          {page ? (
            <AppText variant="caption" tone="muted">
              {`${page.cur} / ${page.total}`}
            </AppText>
          ) : null}
        </View>
        <View style={{ flex: 1, backgroundColor: '#050D0C' }}>
          {!uri ? null : isImage ? (
            <Image source={{ uri }} style={{ flex: 1 }} contentFit="contain" />
          ) : isPdf && isWeb ? (
            createElement('iframe', { src: uri, title: name, style: { flex: 1, width: '100%', height: '100%', border: 0, background: '#fff' } })
          ) : isPdf && PdfView && !failed ? (
            <PdfView
              source={{ uri, cache: false }}
              style={{ flex: 1, backgroundColor: '#050D0C' }}
              trustAllCerts={false}
              onLoadComplete={(total: number) => setPage({ cur: 1, total })}
              onPageChanged={(cur: number, total: number) => setPage({ cur, total })}
              onError={() => setFailed(true)}
            />
          ) : (
            <View style={styles.fallback}>
              <Ionicons name="document-text-outline" size={56} color={c.muted} />
              <AppText variant="body" align="center">
                {isWeb ? 'افتح الملف في تبويب جديد لمعاينته.' : isPdf ? 'لا يمكن عرض الملف هنا. افتحه بتطبيق آخر للمعاينة.' : 'ملفات Word تُعاين بتطبيق آخر على جهازك.'}
              </AppText>
              <Button
                title={isWeb ? 'فتح الملف' : 'فتح بتطبيق آخر'}
                variant="accent"
                size="md"
                full={false}
                onPress={() => {
                  if (!uri) return;
                  if (isWeb) globalThis.open?.(uri, '_blank', 'noopener');
                  else Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: name }).catch(() => undefined);
                }}
              />
            </View>
          )}
        </View>
        <View style={{ height: insets.bottom }} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl },
});
