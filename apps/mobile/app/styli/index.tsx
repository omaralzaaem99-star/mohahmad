import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { STYLI_OCCASIONS, styliLabel, type StyliItem, type StyliOccasion, type StyliOutfit, type StyliStatus } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Button, IconButton } from '@/components/Button';
import { Chip, ChipRow } from '@/components/Chip';
import { Notice } from '@/components/Misc';
import { OutfitCollage } from '@/components/OutfitCollage';
import { OutfitLook, OutfitLookPending } from '@/components/OutfitLook';
import { ImageViewer, type ViewerImage } from '@/components/ImageViewer';
import { Sheet, SectionTitle } from '@/components/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import {
  addStyliPhoto,
  markStyliOutfit,
  requestStyliOutfit,
  sortOutfitItems,
  touchStyli,
  useStyliItems,
  useStyliLookPolling,
  useStyliOutfits,
  useStyliRefresh,
  useStyliStatus,
  useStyliUrls,
  type PickedPhoto,
} from '@/lib/styli';
import { useColors } from '@/theme/theme';
import { paperShadow, radius, space } from '@/theme/tokens';

type Upload = { key: string; uri: string; stage: 'waiting' | 'uploading' | 'tagging' | 'error'; error?: string };

export default function StyliHome() {
  const c = useColors();
  const { width } = useWindowDimensions();
  const status = useStyliStatus();
  const ok = status.data?.access === 'OK' && !!status.data.profile;
  const items = useStyliItems(ok);
  const outfits = useStyliOutfits(ok);
  const refresh = useStyliRefresh();
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [occasion, setOccasion] = useState<StyliOccasion>('study');
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const running = useRef(0);
  const queue = useRef<{ key: string; photo: PickedPhoto }[]>([]);

  // فتح القسم يسجّل النشاط حتى تشمله تنسيقة الصباح
  useFocusEffect(
    useCallback(() => {
      if (ok) touchStyli().catch(() => undefined);
    }, [ok]),
  );

  // صور القطع + صور التنسيقات الجاهزة (كلها بمجلد الطالب الخاص)
  const shown = useMemo(() => [status.data?.today, ...(outfits.data ?? [])].filter((o): o is StyliOutfit => !!o), [status.data?.today, outfits.data]);
  const paths = useMemo(
    () => [
      ...(items.data ?? []).filter((i) => i.status !== 'rejected').map((i) => i.image_path),
      ...shown.filter((o) => o.look_status === 'ready' && o.look_path).map((o) => o.look_path!),
    ],
    [items.data, shown],
  );
  useStyliLookPolling(ok && shown.some((o) => o.look_status === 'pending'));
  const urls = useStyliUrls(paths);
  const byId = useMemo(() => new Map((items.data ?? []).map((i) => [i.id, i])), [items.data]);

  const setStage = (key: string, patch: Partial<Upload>) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  // رفع على دفعات: صورتين بنفس الوقت
  const pump = () => {
    while (running.current < 2 && queue.current.length) {
      const job = queue.current.shift()!;
      running.current++;
      addStyliPhoto(job.photo, (stage) => setStage(job.key, { stage }))
        .then(() => {
          setUploads((u) => u.filter((x) => x.key !== job.key));
          refresh();
        })
        .catch((e) => setStage(job.key, { stage: 'error', error: e instanceof Error ? e.message : 'تعذر الرفع.' }))
        .finally(() => {
          running.current--;
          pump();
        });
    }
  };

  const enqueue = (assets: ImagePicker.ImagePickerAsset[]) => {
    const jobs = assets.map((a, i) => ({ key: `${Date.now()}-${i}-${a.uri.slice(-12)}`, photo: { uri: a.uri, mimeType: a.mimeType, fileSize: a.fileSize } }));
    setUploads((u) => [...u, ...jobs.map((j) => ({ key: j.key, uri: j.photo.uri, stage: 'waiting' as const }))]);
    queue.current.push(...jobs);
    pump();
  };

  const fromCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return Alert.alert('الكاميرا مقفولة', 'اسمح للتطبيق باستخدام الكاميرا من إعدادات الجهاز حتى تصوّر قطعك.');
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.55, allowsEditing: true, aspect: [1, 1] });
    if (!r.canceled && r.assets.length) enqueue(r.assets);
  };

  const fromLibrary = async (left: number) => {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.55,
      allowsMultipleSelection: true,
      selectionLimit: Math.max(1, Math.min(10, left)),
    });
    if (!r.canceled && r.assets.length) enqueue(r.assets.slice(0, Math.max(1, left)));
  };

  if (status.isLoading) return <Screen back title="ستايلي"><Loading /></Screen>;
  if (status.error) return <Screen back title="ستايلي"><ErrorState error={status.error} onRetry={status.refetch} /></Screen>;
  const s = status.data!;
  if (s.access === 'NOT_PRO') {
    return (
      <Screen back title="ستايلي">
        <EmptyState
          icon="sparkles-outline"
          title="ستايلي لمشتركين Pro"
          body="اشترك بـ Pro حتى تفتح ستايلي وتوصلك كل صبح تنسيقة من ملابسك."
          action="اشتراك Pro"
          onAction={() => router.push('/pro')}
        />
      </Screen>
    );
  }
  if (s.access !== 'OK') {
    return (
      <Screen back title="ستايلي">
        <EmptyState icon="shirt-outline" title="ستايلي غير متاح لحسابك حاليًا" body="نجرّب القسم مع عدد قليل من الطلاب، ويفتح للجميع قريبًا." />
      </Screen>
    );
  }
  if (!s.profile) return <Intro status={s} />;

  const all = items.data ?? [];
  const counts = s.counts!;
  const left = Math.max(0, (s.max_items ?? 60) - counts.total);
  const today = s.today ?? null;
  const history = (outfits.data ?? []).filter((o) => o.id !== today?.id);
  const collage = Math.min(width - space.lg * 2 - space.lg * 2, 360);
  const itemsOf = (o: StyliOutfit) => sortOutfitItems(o.item_ids.map((id) => byId.get(id)).filter((x): x is StyliItem => !!x));

  const ask = async () => {
    setAsking(true);
    setAskError(null);
    try {
      await requestStyliOutfit(occasion);
      refresh();
    } catch (e) {
      setAskError(e instanceof Error ? e.message : 'تعذر تجهيز التنسيقة.');
    } finally {
      setAsking(false);
    }
  };

  return (
    <Screen
      back
      title="ستايلي"
      subtitle="تنسيقتك من ملابسك أنت"
      right={<IconButton icon="options-outline" label="ملف أسلوبك" onPress={() => router.push('/styli/profile')} />}
      refreshing={status.isRefetching || items.isRefetching}
      onRefresh={() => {
        status.refetch();
        items.refetch();
        outfits.refetch();
      }}
    >
      {/* تنسيقة اليوم أو تقدم الخزانة */}
      {today ? (
        <OutfitCard outfit={today} items={itemsOf(today)} urls={urls.data} size={collage} headline="تنسيقة اليوم" onChange={refresh} />
      ) : s.ready ? (
        <Sheet style={{ gap: space.sm }}>
          <View style={styles.rowCenter}>
            <Ionicons name="sunny-outline" size={22} color={c.primary} />
            <AppText variant="heading">خزانتك جاهزة</AppText>
          </View>
          <AppText variant="body" tone="muted">
            {s.notify_enabled && s.profile.notify ? `تنسيقة باچر توصلك بإشعار الساعة ${s.notify_time} الصبح. وتگدر تطلب وحدة هسه تحت.` : 'اطلب تنسيقة من تحت لأي مناسبة.'}
          </AppText>
        </Sheet>
      ) : (
        <Progress status={s} />
      )}

      {/* نسّق لي هسه */}
      {s.ready ? (
        <Sheet style={{ gap: space.md }}>
          <View style={styles.rowBetween}>
            <AppText variant="heading">نسّق لي هسه</AppText>
            <AppText variant="caption" tone="muted">{`باقي لك اليوم ${s.outfits_left ?? 0}`}</AppText>
          </View>
          <ChipRow scroll>
            {STYLI_OCCASIONS.map((o) => (
              <Chip key={o.value} label={o.label} selected={occasion === o.value} onPress={() => setOccasion(o.value)} />
            ))}
          </ChipRow>
          <Button
            title={asking ? 'ستايلي يفكّر…' : 'اقترح عليّ تنسيقة'}
            icon="sparkles-outline"
            loading={asking}
            disabled={asking || (s.outfits_left ?? 0) <= 0}
            onPress={ask}
          />
          {(s.outfits_left ?? 0) <= 0 ? <AppText variant="caption" tone="muted">خلصت تنسيقات اليوم. ترجع باچر.</AppText> : null}
          {askError ? <Notice tone="danger">{askError}</Notice> : null}
        </Sheet>
      ) : null}

      {/* الخزانة */}
      <SectionTitle title={`خزانتي (${counts.total})`} />
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <Button title="صوّر قطعة" icon="camera-outline" variant="outline" size="md" disabled={left <= 0} onPress={fromCamera} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="من الصور" icon="images-outline" variant="outline" size="md" disabled={left <= 0} onPress={() => fromLibrary(left)} />
        </View>
      </View>
      <Notice tone="info" icon="shield-checkmark-outline">
        صوّر القطعة لوحدها على السرير أو على علاّقة. الصور اللي بيها أشخاص تنحذف فورًا، وصورك ما يشوفها غيرك.
      </Notice>

      {uploads.length ? (
        <View style={styles.grid}>
          {uploads.map((u) => (
            <Pressable key={u.key} onPress={u.stage === 'error' ? () => setUploads((x) => x.filter((y) => y.key !== u.key)) : undefined} style={[styles.cell, { width: (width - space.lg * 2 - space.sm * 2) / 3, height: (width - space.lg * 2 - space.sm * 2) / 3, backgroundColor: c.raised, borderColor: u.stage === 'error' ? c.danger : c.rule }]}>
              <Image source={{ uri: u.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
              <View style={[StyleSheet.absoluteFill, styles.veil]}>
                {u.stage === 'error' ? <Ionicons name="alert-circle" size={26} color="#FFFFFF" /> : <ActivityIndicator color="#FFFFFF" />}
                <AppText variant="caption" color="#FFFFFF" align="center" numberOfLines={3}>
                  {u.stage === 'error' ? u.error : u.stage === 'tagging' ? 'يتعرف عليها…' : u.stage === 'uploading' ? 'يرفع…' : 'بالانتظار'}
                </AppText>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}

      {items.isLoading ? (
        <Loading />
      ) : all.length === 0 && !uploads.length ? (
        <EmptyState icon="shirt-outline" title="خزانتك فارغة" body={`ابدأ بتصوير ملابسك. نحتاج ${s.min_items} قطعة على الأقل حتى نبدأ ننسّق لك.`} />
      ) : (
        <View style={styles.grid}>
          {all.map((it) => (
            <ItemCell key={it.id} item={it} uri={urls.data?.[it.image_path]} size={(width - space.lg * 2 - space.sm * 2) / 3} />
          ))}
        </View>
      )}

      {/* التنسيقات السابقة */}
      {history.length ? (
        <>
          <SectionTitle title="تنسيقاتك الأخيرة" />
          {history.slice(0, 6).map((o) => (
            <OutfitCard key={o.id} outfit={o} items={itemsOf(o)} urls={urls.data} size={collage} onChange={refresh} compact />
          ))}
        </>
      ) : null}
    </Screen>
  );
}

function Intro({ status }: { status: StyliStatus }) {
  const c = useColors();
  const steps: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string }[] = [
    { icon: 'camera-outline', title: 'صوّر ملابسك', body: `قطعة قطعة، على الأقل ${status.min_items} قطعة: تيشرتات وبنطلونات وأحذية.` },
    { icon: 'sparkles-outline', title: 'ستايلي يتعرف عليها', body: 'يعرف نوع كل قطعة ولونها وموسمها، وتگدر تصحّح أي شي.' },
    { icon: 'sunny-outline', title: 'تنسيقة كل صبح', body: `توصلك بإشعار الساعة ${status.notify_time ?? '07:00'} من ملابسك أنت، تناسب الجو والدوام.` },
  ];
  return (
    <Screen back title="ستايلي" footer={<Button title="ابدأ" icon="arrow-back" onPress={() => router.push('/styli/profile')} />}>
      <View style={[styles.hero, { backgroundColor: c.primaryDeep }]}>
        <Ionicons name="shirt" size={34} color={c.accentFill} />
        <AppText variant="display" tone="inverse">شنو ألبس اليوم؟</AppText>
        <AppText variant="body" color="rgba(255,255,255,0.88)">ستايلي ينسّق لك من ملابسك أنت، مجانًا.</AppText>
      </View>
      {steps.map((st) => (
        <Sheet key={st.title} style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
          <View style={[styles.stepIcon, { backgroundColor: c.primarySoft }]}>
            <Ionicons name={st.icon} size={22} color={c.primary} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="bodyStrong">{st.title}</AppText>
            <AppText variant="caption" tone="muted">{st.body}</AppText>
          </View>
        </Sheet>
      ))}
      <Notice tone="info" icon="lock-closed-outline">صور ملابسك خاصة بحسابك فقط، وما نحفظ أي صورة بيها أشخاص.</Notice>
    </Screen>
  );
}

function Progress({ status }: { status: StyliStatus }) {
  const c = useColors();
  const k = status.counts!;
  const one = k.one_piece;
  const rows = [
    { label: 'تيشرتات', have: k.tops + one, need: status.min_tops ?? 0 },
    { label: 'بنطلون', have: k.bottoms + one, need: status.min_bottoms ?? 0 },
    { label: 'أحذية', have: k.shoes, need: status.min_shoes ?? 0 },
  ];
  const ratio = Math.min(1, k.ready / Math.max(1, status.min_items));
  // شنو الناقص بالضبط (حتى لو العدد الكلي مكتمل)
  const missing = [
    ...rows.filter((r) => r.have < r.need).map((r) => `${r.need - r.have} ${r.label}`),
    ...(k.ready < status.min_items ? [`${status.min_items - k.ready} قطعة`] : []),
  ];
  return (
    <Sheet style={{ gap: space.md }}>
      <AppText variant="heading">كمّل خزانتك حتى نبدأ</AppText>
      <View style={{ gap: 6 }}>
        <View style={styles.rowBetween}>
          <AppText variant="label">القطع الجاهزة</AppText>
          <AppText variant="number">{`${k.ready} / ${status.min_items}`}</AppText>
        </View>
        <View style={[styles.bar, { backgroundColor: c.raised }]}>
          <View style={{ width: `${Math.round(ratio * 100)}%`, height: '100%', borderRadius: radius.pill, backgroundColor: c.primary }} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {rows.map((r) => (
          <View key={r.label} style={[styles.count, { backgroundColor: r.have >= r.need ? c.primarySoft : c.raised }]}>
            <AppText variant="number" tone={r.have >= r.need ? 'primary' : 'default'}>{`${Math.min(r.have, 99)}/${r.need}`}</AppText>
            <AppText variant="caption" tone="muted">{r.label}</AppText>
          </View>
        ))}
      </View>
      {missing.length ? (
        <View style={[styles.tip, { backgroundColor: c.accentSoft }]}>
          <Ionicons name="alert-circle-outline" size={18} color={c.inkText} />
          <AppText variant="caption" style={{ flex: 1 }}>{`باقي ${missing.join(' و')} حتى تبدي التنسيقات وصورها.`}</AppText>
        </View>
      ) : null}
      {k.pending ? <AppText variant="caption" tone="muted">{`${k.pending} قطعة بعدها تتصنّف…`}</AppText> : null}
      <AppText variant="caption" tone="faint">الفستان والعباية والدشداشة تنحسب تيشرت وبنطلون.</AppText>
    </Sheet>
  );
}

function ItemCell({ item, uri, size }: { item: StyliItem; uri?: string; size: number }) {
  const c = useColors();
  const rejected = item.status === 'rejected';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.label ?? 'قطعة'}
      onPress={() => router.push({ pathname: '/styli/item/[id]', params: { id: item.id } })}
      style={({ pressed }) => [styles.cell, { width: size, height: size, backgroundColor: c.raised, borderColor: rejected ? c.danger : c.rule, opacity: pressed ? 0.85 : 1 }]}
    >
      {uri && !rejected ? <Image source={{ uri, cacheKey: item.image_path }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} /> : null}
      {rejected ? (
        <View style={[StyleSheet.absoluteFill, styles.center, { padding: 6 }]}>
          <Ionicons name="close-circle-outline" size={26} color={c.danger} />
          <AppText variant="caption" tone="danger" align="center" numberOfLines={3}>
            {item.reject_reason === 'PERSON' ? 'فيها شخص' : 'مو ملابس'}
          </AppText>
        </View>
      ) : item.status === 'pending' ? (
        <View style={[StyleSheet.absoluteFill, styles.veil]}>
          <ActivityIndicator color="#FFFFFF" />
        </View>
      ) : null}
    </Pressable>
  );
}

function OutfitCard({
  outfit,
  items,
  urls,
  size,
  headline,
  compact,
  onChange,
}: {
  outfit: StyliOutfit;
  items: StyliItem[];
  urls: Record<string, string> | undefined;
  size: number;
  headline?: string;
  compact?: boolean;
  onChange: () => void;
}) {
  const c = useColors();
  const [liked, setLiked] = useState(outfit.liked);
  const [worn, setWorn] = useState(outfit.worn);
  const mark = (p: { liked?: boolean; worn?: boolean }) => {
    if (p.liked !== undefined) setLiked(p.liked);
    if (p.worn !== undefined) setWorn(p.worn);
    markStyliOutfit(outfit.id, p).then(onChange).catch(() => undefined);
  };
  const missing = outfit.item_ids.length - items.length;
  const collage = compact ? Math.round(size * 0.42) : size;
  const look = outfit.look_status === 'ready' && outfit.look_path ? outfit.look_path : null;
  // صور العارض: صورة التنسيقة أولًا ثم القطع من الرأس للقدم
  const [viewer, setViewer] = useState<number | null>(null);
  const gallery: ViewerImage[] = [
    ...(look && urls?.[look] ? [{ uri: urls[look]!, key: look, label: outfit.title }] : []),
    ...items.filter((it) => urls?.[it.image_path]).map((it) => ({ uri: urls![it.image_path]!, key: it.image_path, label: it.label })),
  ];
  const openAt = (key: string) => {
    const i = gallery.findIndex((g) => g.key === key);
    if (i >= 0) setViewer(i);
  };
  return (
    <Sheet style={compact ? { gap: space.md } : { gap: space.md, ...paperShadow }}>
      <ImageViewer images={gallery} index={viewer} onClose={() => setViewer(null)} />
      {headline ? (
        <View style={styles.rowBetween}>
          <AppText variant="label" tone="primary">{headline}</AppText>
          <AppText variant="caption" tone="muted">{styliLabel(STYLI_OCCASIONS, outfit.occasion)}</AppText>
        </View>
      ) : null}
      <View style={compact ? { flexDirection: 'row', gap: space.md } : { gap: space.md, alignItems: 'center' }}>
        {look ? (
          <View style={{ gap: space.sm, alignItems: 'center' }}>
            <OutfitLook uri={urls?.[look]} path={look} width={compact ? collage : Math.round(size * 0.86)} onPress={() => openAt(look)} />
            {compact ? null : (
              <>
                <AppText variant="caption" tone="muted">القطع من خزانتك</AppText>
                <OutfitCollage items={items} urls={urls} size={Math.round(size * 0.5)} onOpen={(it) => openAt(it.image_path)} />
              </>
            )}
          </View>
        ) : (
          <OutfitCollage items={items} urls={urls} size={collage} onOpen={(it) => openAt(it.image_path)} />
        )}
        <View style={{ flex: compact ? 1 : undefined, gap: 4, alignSelf: 'stretch' }}>
          <AppText variant={compact ? 'bodyStrong' : 'title'}>{outfit.title}</AppText>
          {compact ? (
            <AppText variant="caption" tone="muted" numberOfLines={3}>{outfit.explanation}</AppText>
          ) : (
            <>
              <AppText variant="body">{outfit.explanation}</AppText>
              {outfit.color_tip ? (
                <View style={[styles.tip, { backgroundColor: c.accentSoft }]}>
                  <Ionicons name="color-palette-outline" size={18} color={c.inkText} />
                  <AppText variant="caption" style={{ flex: 1 }}>{outfit.color_tip}</AppText>
                </View>
              ) : null}
            </>
          )}
          {missing > 0 ? <AppText variant="caption" tone="faint">{`${missing} من قطعها انحذفت من خزانتك`}</AppText> : null}
          {compact && outfit.look_status === 'pending' ? <OutfitLookPending compact /> : null}
        </View>
      </View>
      {!compact && outfit.look_status === 'pending' ? <OutfitLookPending /> : null}
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
        <Chip label="عجبتني" selected={liked === true} onPress={() => mark({ liked: liked === true ? false : true })} />
        <Chip label="ما عجبتني" selected={liked === false} onPress={() => mark({ liked: false })} />
        <Chip label={worn ? 'لبستها ✓' : 'لبستها'} selected={worn} onPress={() => mark({ worn: !worn })} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  cell: { borderRadius: radius.control, overflow: 'hidden', borderWidth: 1 },
  veil: { backgroundColor: 'rgba(10,20,18,0.5)', alignItems: 'center', justifyContent: 'center', gap: 4, padding: 6 },
  center: { alignItems: 'center', justifyContent: 'center', gap: 4 },
  bar: { height: 10, borderRadius: radius.pill, overflow: 'hidden' },
  count: { flex: 1, borderRadius: radius.control, paddingVertical: space.sm, alignItems: 'center', gap: 2 },
  hero: { borderRadius: radius.sheet, padding: space.xl, gap: space.sm },
  stepIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  tip: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', padding: space.md, borderRadius: radius.control },
});
