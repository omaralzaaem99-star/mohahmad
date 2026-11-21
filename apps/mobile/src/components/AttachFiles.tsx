import { useState } from 'react';
import { Pressable, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { ACCEPTED_UPLOAD_TYPES, type OrderFile } from '@retaj/shared';
import { AppText } from './AppText';
import { Button } from './Button';
import { Notice } from './Misc';
import { useColors } from '@/theme/theme';
import { deleteUploadedFile, uploadCustomerFile, UploadError } from '@/lib/upload';
import { useRequireAuth } from '@/lib/auth';
import { useStoreSettings } from '@/lib/api';
import { uuid } from '@/lib/uuid';

interface Item {
  id: string;
  name: string;
  progress: number;
  file?: OrderFile;
  error?: string;
}

/** إرفاق ملفات أو صورة مرجعية لخدمة أو هدية — ترفع فورًا للحاوية الخاصة */
export function AttachFiles({
  kind,
  max,
  redirect,
  onChange,
}: {
  kind: 'documents' | 'image';
  max: number;
  redirect: string;
  onChange: (files: OrderFile[]) => void;
}) {
  const c = useColors();
  const requireAuth = useRequireAuth();
  const settings = useStoreSettings();
  const [items, setItems] = useState<Item[]>([]);

  const emit = (list: Item[]) => onChange(list.filter((i) => i.file && !i.error).map((i) => i.file!));
  const update = (id: string, p: Partial<Item>) =>
    setItems((xs) => {
      const next = xs.map((x) => (x.id === id ? { ...x, ...p } : x));
      emit(next);
      return next;
    });

  const add = async () => {
    if (!requireAuth(redirect)) return;
    let picked: { uri: string; name: string; mimeType?: string | null; size?: number | null }[] = [];
    if (kind === 'image') {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85, allowsMultipleSelection: false });
      if (r.canceled) return;
      picked = r.assets.map((a) => ({ uri: a.uri, name: a.fileName ?? 'image.jpg', mimeType: a.mimeType ?? 'image/jpeg', size: a.fileSize }));
    } else {
      const r = await DocumentPicker.getDocumentAsync({ type: Object.keys(ACCEPTED_UPLOAD_TYPES), multiple: true, copyToCacheDirectory: true });
      if (r.canceled) return;
      picked = r.assets.map((a) => ({ uri: a.uri, name: a.name, mimeType: a.mimeType, size: a.size }));
    }
    picked = picked.slice(0, Math.max(0, max - items.length));
    for (const f of picked) {
      const id = uuid();
      setItems((xs) => [...xs, { id, name: f.name, progress: 0 }]);
      uploadCustomerFile(f, { maxMb: settings.data?.upload_max_mb ?? 25, onProgress: (p) => update(id, { progress: p }) })
        .promise.then((file) => update(id, { file, progress: 1, error: file.is_encrypted || file.is_corrupt ? 'الملف محمي أو تالف.' : undefined }))
        .catch((e) => update(id, { error: e instanceof UploadError ? e.message : 'تعذر الرفع.' }));
    }
  };

  const remove = (it: Item) => {
    setItems((xs) => {
      const next = xs.filter((x) => x.id !== it.id);
      emit(next);
      return next;
    });
    if (it.file) deleteUploadedFile(it.file).catch(() => undefined);
  };

  return (
    <View style={{ gap: 8 }}>
      {items.map((it) => (
        <View key={it.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 10, backgroundColor: c.raised }}>
          <Ionicons name={it.error ? 'alert-circle' : it.file ? 'checkmark-circle' : 'cloud-upload-outline'} size={20} color={it.error ? c.danger : it.file ? c.success : c.primary} />
          <View style={{ flex: 1 }}>
            <AppText variant="label" numberOfLines={1}>
              {it.name}
            </AppText>
            <AppText variant="caption" tone={it.error ? 'danger' : 'muted'}>
              {it.error ?? (it.file ? 'تم الرفع' : `جارٍ الرفع ${Math.round(it.progress * 100)}%`)}
            </AppText>
          </View>
          <Pressable onPress={() => remove(it)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`حذف ${it.name}`}>
            <Ionicons name="close" size={20} color={c.muted} />
          </Pressable>
        </View>
      ))}
      {items.length < max ? (
        <Button title={kind === 'image' ? 'إرفاق صورة مرجعية' : 'إرفاق ملفات'} variant="outline" size="md" icon="attach" onPress={add} />
      ) : (
        <Notice>وصلت للحد الأعلى للمرفقات.</Notice>
      )}
    </View>
  );
}
