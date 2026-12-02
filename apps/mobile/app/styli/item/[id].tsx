import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import {
  STYLI_CATEGORIES,
  STYLI_COLORS,
  STYLI_REJECT_REASONS,
  type StyliCategory,
  type StyliColor,
  type StyliFormality,
  type StyliSeason,
} from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { ImageViewer } from '@/components/ImageViewer';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Chip, ChipRow } from '@/components/Chip';
import { Field } from '@/components/Field';
import { Notice } from '@/components/Misc';
import { Sheet } from '@/components/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { deleteStyliItem, tagStyliItem, updateStyliItem, useStyliItems, useStyliRefresh, useStyliUrls } from '@/lib/styli';
import { useColors } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';

const SEASONS: { value: StyliSeason; label: string }[] = [
  { value: 'summer', label: 'صيف' },
  { value: 'winter', label: 'شتاء' },
  { value: 'spring', label: 'ربيع' },
  { value: 'autumn', label: 'خريف' },
];
const FORMALITY: { value: StyliFormality; label: string }[] = [
  { value: 'casual', label: 'كاجوال' },
  { value: 'smart', label: 'مرتب' },
  { value: 'formal', label: 'رسمي' },
  { value: 'sport', label: 'رياضي' },
  { value: 'uniform', label: 'زي مدرسي/جامعي' },
];

export default function StyliItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const { width } = useWindowDimensions();
  const items = useStyliItems();
  const refresh = useStyliRefresh();
  const item = items.data?.find((x) => x.id === id);
  const urls = useStyliUrls(item && item.status !== 'rejected' ? [item.image_path] : []);

  const [category, setCategory] = useState<StyliCategory>('top');
  const [zoom, setZoom] = useState(false);
  const [label, setLabel] = useState('');
  const [colors, setColors] = useState<StyliColor[]>([]);
  const [formality, setFormality] = useState<StyliFormality>('casual');
  const [seasons, setSeasons] = useState<StyliSeason[]>([]);
  const [busy, setBusy] = useState<'save' | 'delete' | 'tag' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);

  useEffect(() => {
    if (!item || loadedId === `${item.id}:${item.updated_at}`) return;
    setCategory(item.category ?? 'top');
    setLabel(item.label ?? '');
    setColors(item.colors ?? []);
    setFormality(item.formality ?? 'casual');
    setSeasons(item.seasons ?? []);
    setLoadedId(`${item.id}:${item.updated_at}`);
  }, [item, loadedId]);

  if (items.isLoading) return <Screen back title="القطعة"><Loading /></Screen>;
  if (items.error) return <Screen back title="القطعة"><ErrorState error={items.error} onRetry={items.refetch} /></Screen>;
  if (!item) return <Screen back title="القطعة"><EmptyState icon="shirt-outline" title="القطعة غير موجودة" body="ممكن انحذفت." /></Screen>;

  const remove = () =>
    Alert.alert('حذف القطعة؟', 'تنحذف الصورة من خزانتك نهائيًا.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: async () => {
          setBusy('delete');
          try {
            await deleteStyliItem(item);
            refresh();
            router.back();
          } catch (e) {
            setError(e instanceof Error ? e.message : 'تعذر الحذف.');
            setBusy(null);
          }
        },
      },
    ]);

  const save = async () => {
    if (colors.length === 0) return setError('اختر لون واحد على الأقل.');
    setBusy('save');
    setError(null);
    try {
      await updateStyliItem(item, { category, label: label.trim(), colors, formality, seasons });
      refresh();
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر الحفظ.');
    } finally {
      setBusy(null);
    }
  };

  const retag = async () => {
    setBusy('tag');
    setError(null);
    try {
      await tagStyliItem(item.id);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر التصنيف.');
    } finally {
      setBusy(null);
    }
  };

  const toggle = <T,>(list: T[], v: T, max: number) => (list.includes(v) ? list.filter((x) => x !== v) : list.length >= max ? list : [...list, v]);
  const photo = width - space.lg * 2;
  const uri = urls.data?.[item.image_path];

  if (item.status === 'rejected') {
    return (
      <Screen back title="صورة مرفوضة" footer={<Button title="إزالة من الخزانة" variant="danger" icon="trash-outline" loading={busy === 'delete'} onPress={remove} />}>
        <Notice tone="attention">{STYLI_REJECT_REASONS[item.reject_reason ?? 'UNREADABLE']}</Notice>
        {error ? <Notice tone="danger">{error}</Notice> : null}
      </Screen>
    );
  }

  return (
    <Screen
      back
      title={item.label || 'القطعة'}
      footer={
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Button title="حذف" variant="outline" icon="trash-outline" full={false} loading={busy === 'delete'} disabled={!!busy} onPress={remove} />
          <View style={{ flex: 1 }}>
            <Button title="حفظ" icon="checkmark" loading={busy === 'save'} disabled={!!busy} onPress={save} />
          </View>
        </View>
      }
    >
      <Pressable
        disabled={!uri}
        onPress={() => setZoom(true)}
        accessibilityRole="imagebutton"
        accessibilityLabel="كبّر الصورة"
        style={[styles.photo, { width: photo, height: photo, backgroundColor: c.raised, borderColor: c.rule }]}
      >
        {uri ? <Image source={{ uri, cacheKey: item.image_path }} style={StyleSheet.absoluteFill} contentFit="contain" /> : null}
      </Pressable>
      <ImageViewer images={uri ? [{ uri, key: item.image_path, label: item.label }] : []} index={zoom ? 0 : null} onClose={() => setZoom(false)} />

      {item.status === 'pending' ? (
        <Sheet style={{ gap: space.sm }}>
          <AppText variant="bodyStrong">بعدها ما تصنّفت</AppText>
          <AppText variant="caption" tone="muted">نعيد المحاولة، أو اختار نوعها وألوانها بنفسك واحفظ.</AppText>
          <Button title="أعد التصنيف" variant="outline" size="md" icon="refresh" loading={busy === 'tag'} disabled={!!busy} onPress={retag} />
        </Sheet>
      ) : null}

      <Sheet style={{ gap: space.md }}>
        <AppText variant="heading">النوع</AppText>
        <ChipRow>
          {STYLI_CATEGORIES.map((x) => (
            <Chip key={x.value} label={x.label} selected={category === x.value} onPress={() => setCategory(x.value)} />
          ))}
        </ChipRow>
        <Field label="الاسم" optional value={label} onChangeText={(t) => setLabel(t.slice(0, 60))} placeholder="مثلًا: قميص أبيض قطني" />
      </Sheet>

      <Sheet style={{ gap: space.md }}>
        <AppText variant="heading">الألوان</AppText>
        <AppText variant="caption" tone="muted">لحد 3 ألوان، الأوضح أولًا.</AppText>
        <ChipRow>
          {STYLI_COLORS.map((x) => (
            <Chip key={x.value} label={x.label} swatch={x.hex} selected={colors.includes(x.value)} onPress={() => setColors((cur) => toggle(cur, x.value, 3))} />
          ))}
        </ChipRow>
      </Sheet>

      <Sheet style={{ gap: space.md }}>
        <AppText variant="heading">متى تلبسها</AppText>
        <ChipRow>
          {SEASONS.map((x) => (
            <Chip key={x.value} label={x.label} selected={seasons.includes(x.value)} onPress={() => setSeasons((cur) => toggle(cur, x.value, 4))} />
          ))}
        </ChipRow>
        <ChipRow>
          {FORMALITY.map((x) => (
            <Chip key={x.value} label={x.label} selected={formality === x.value} onPress={() => setFormality(x.value)} />
          ))}
        </ChipRow>
      </Sheet>

      {error ? <Notice tone="danger">{error}</Notice> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  photo: { borderRadius: radius.sheet, overflow: 'hidden', borderWidth: 1, alignSelf: 'center' },
});
