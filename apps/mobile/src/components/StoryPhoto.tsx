import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import type { OrderFile } from '@retaj/shared';
import { AppText } from './AppText';
import { useColors } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';
import { useRequireAuth } from '@/lib/auth';
import { useStoreSettings } from '@/lib/api';
import { deleteUploadedFile, uploadCustomerFile, UploadError } from '@/lib/upload';

/**
 * صورة واحدة لـ«حكايتي» (وجه الطفل أو المرافق): تظهر مصغرة فور اختيارها
 * وتُرفع مباشرة للحاوية الخاصة. الإزالة تحذفها من التخزين لأنها غير مرفقة بطلب بعد.
 */
export function StoryPhoto({
  label,
  hint,
  redirect,
  onChange,
}: {
  label: string;
  hint: string;
  redirect: string;
  onChange: (file: OrderFile | null) => void;
}) {
  const c = useColors();
  const requireAuth = useRequireAuth();
  const settings = useStoreSettings();
  const [uri, setUri] = useState<string | null>(null);
  const [file, setFile] = useState<OrderFile | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);

  useEffect(() => () => cancelRef.current?.(), []);

  const pick = async () => {
    if (!requireAuth(redirect)) return;
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85, allowsEditing: false });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    if (file) deleteUploadedFile(file).catch(() => undefined);
    setFile(null);
    onChange(null);
    setError(null);
    setUri(a.uri);
    setProgress(0);
    const name = a.fileName && /\.(jpe?g|png)$/i.test(a.fileName) ? a.fileName : 'photo.jpg';
    const up = uploadCustomerFile(
      { uri: a.uri, name, mimeType: a.mimeType === 'image/png' ? 'image/png' : 'image/jpeg', size: a.fileSize },
      { maxMb: settings.data?.upload_max_mb ?? 25, onProgress: setProgress },
    );
    cancelRef.current = up.cancel;
    up.promise
      .then((f) => {
        setFile(f);
        onChange(f);
      })
      .catch((e) => {
        if (e instanceof UploadError && e.code === 'CANCELLED') return;
        setError(e instanceof UploadError ? e.message : 'تعذر رفع الصورة. حاول مرة أخرى.');
      })
      .finally(() => {
        cancelRef.current = null;
        setProgress(null);
      });
  };

  const remove = () => {
    cancelRef.current?.();
    if (file) deleteUploadedFile(file).catch(() => undefined);
    setFile(null);
    setUri(null);
    setError(null);
    onChange(null);
  };

  const uploading = progress != null;
  return (
    <View style={{ gap: space.sm }}>
      <View style={[styles.row, { backgroundColor: c.raised, borderColor: error ? c.danger : c.rule }]}>
        <Pressable onPress={pick} accessibilityRole="button" accessibilityLabel={uri ? `تغيير ${label}` : `اختيار ${label}`} style={[styles.thumb, { backgroundColor: c.sheet, borderColor: c.ruleStrong }]}>
          {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Ionicons name="happy-outline" size={30} color={c.primary} />}
          {uploading ? (
            <View style={[StyleSheet.absoluteFill, styles.veil]}>
              <ActivityIndicator color="#FFFFFF" />
            </View>
          ) : null}
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyStrong">{label}</AppText>
          <AppText variant="caption" tone={error ? 'danger' : file ? 'success' : 'muted'}>
            {error ?? (uploading ? `جارٍ الرفع ${Math.round((progress ?? 0) * 100)}%` : file ? 'تم رفع الصورة' : hint)}
          </AppText>
          <View style={{ flexDirection: 'row', gap: space.lg, marginTop: 2 }}>
            <Pressable onPress={pick} hitSlop={8} accessibilityRole="button">
              <AppText variant="label" tone="primary">{uri ? 'تغيير الصورة' : 'اختيار صورة'}</AppText>
            </Pressable>
            {uri ? (
              <Pressable onPress={remove} hitSlop={8} accessibilityRole="button">
                <AppText variant="label" tone="danger">إزالة</AppText>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.control, borderWidth: 1 },
  thumb: { width: 72, height: 72, borderRadius: 36, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  veil: { backgroundColor: 'rgba(10,20,18,0.45)', alignItems: 'center', justifyContent: 'center' },
});
