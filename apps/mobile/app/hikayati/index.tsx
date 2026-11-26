import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { Ionicons } from '@expo/vector-icons';
import { formatIQD, storySampleKindLabel, type StoryPackage, type StorySample } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { FilePreviewModal } from '@/components/FilePreview';
import { Notice } from '@/components/Misc';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { useStoryPage } from '@/lib/api';
import { publicImageUrl, storySampleUrl } from '@/lib/supabase';
import { useColors } from '@/theme/theme';
import { fonts, paperShadow, radius, space } from '@/theme/tokens';

export default function StoryLanding() {
  const c = useColors();
  const q = useStoryPage();
  const [viewing, setViewing] = useState<StorySample | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  if (q.isLoading) return <Screen back title="حكايتي"><Loading /></Screen>;
  if (q.error) return <Screen back title="حكايتي"><ErrorState error={q.error} onRetry={q.refetch} /></Screen>;
  const page = q.data!;
  const s = page.settings;
  if (!s.is_open || page.packages.length === 0) {
    return (
      <Screen back title={s.title}>
        <EmptyState icon="book-outline" title={`${s.title} غير متاح حاليًا`} body={s.unavailable_note?.trim() || 'نجهز هذا القسم. تابعنا قريبًا.'} />
      </Screen>
    );
  }

  const main = page.packages.find((p) => p.is_featured) ?? page.packages[0]!;
  const start = (pkg: StoryPackage) => router.push({ pathname: '/hikayati/create', params: { pkg: pkg.id } });
  const cover = publicImageUrl(s.cover_path);
  // الفيديو يُشغَّل في المتصفح داخل التطبيق؛ الصور وPDF في العارض
  const openSample = (sm: StorySample) => {
    const url = storySampleUrl(sm.image_path);
    if (!url) return;
    if (sm.kind === 'video') WebBrowser.openBrowserAsync(url, { showTitle: false, enableBarCollapsing: true }).catch(() => undefined);
    else setViewing(sm);
  };
  const promoPkg = s.promo_package_id ? page.packages.find((p) => p.id === s.promo_package_id) : undefined;
  const showPromo = s.promo_enabled && !!s.promo_title && !!s.promo_body;
  const promoImage = storySampleUrl(s.promo_image_path);

  return (
    <Screen
      back
      title={s.title}
      refreshing={q.isRefetching}
      onRefresh={q.refetch}
      footer={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ flex: 1 }}>
            <AppText variant="caption" tone="muted">{main.name}</AppText>
            <AppText variant="number" tone="primary">{formatIQD(main.price_iqd)}</AppText>
          </View>
          <Button title="اصنع قصة طفلك" icon="sparkles-outline" full={false} onPress={() => start(main)} />
        </View>
      }
    >
      {/* الغلاف: كتاب مفتوح بلون المكتب، أو صورة الغلاف إن رفعها المكتب */}
      <View style={[styles.cover, { backgroundColor: c.primaryDeep }]}>
        {cover ? (
          <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
        ) : (
          <BookArt gold={c.accentFill} />
        )}
        <View style={[styles.coverText, cover ? { backgroundColor: 'rgba(7,40,36,0.58)' } : null]}>
          <AppText style={{ fontFamily: fonts.display, fontSize: 34, lineHeight: 46 }} color="#FFFFFF">
            {s.title}
          </AppText>
          {s.tagline ? (
            <AppText variant="body" color="rgba(255,255,255,0.9)">
              {s.tagline}
            </AppText>
          ) : null}
        </View>
      </View>

      {s.intro ? <AppText variant="body">{s.intro}</AppText> : null}

      {showPromo ? (
        <View style={[styles.promo, { backgroundColor: c.accentSoft, borderColor: c.accentFill }]}>
          {promoImage ? (
            <Image source={{ uri: promoImage }} style={styles.promoImage} contentFit="cover" accessibilityIgnoresInvertColors />
          ) : null}
          <View style={{ padding: space.lg, gap: space.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <View style={[styles.promoIcon, { backgroundColor: c.accentFill }]}>
                <Ionicons name="musical-notes" size={20} color={c.onAccent} />
              </View>
              <AppText variant="title" style={{ flex: 1 }}>{s.promo_title}</AppText>
            </View>
            <AppText variant="body">{s.promo_body}</AppText>
            {promoPkg ? (
              <Button
                title={`اطلب ${promoPkg.name} — ${formatIQD(promoPkg.price_iqd)}`}
                variant="accent"
                size="md"
                onPress={() => start(promoPkg)}
              />
            ) : null}
          </View>
        </View>
      ) : null}

      {page.samples.length ? (
        <View style={{ gap: space.sm }}>
          <AppText variant="heading">نماذج من قصصنا</AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.lg }} contentContainerStyle={{ gap: space.md, paddingHorizontal: space.lg, paddingBottom: 6 }}>
            {page.samples.map((sm) => (
              <SampleCard key={sm.id} sample={sm} onPress={() => openSample(sm)} />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {s.steps.length ? (
        <View style={[styles.panel, paperShadow, { backgroundColor: c.sheet }]}>
          <AppText variant="heading">كيف تعمل</AppText>
          {s.steps.map((st, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: space.md }}>
              <View style={{ alignItems: 'center' }}>
                <View style={[styles.stepNo, { backgroundColor: c.accentSoft }]}>
                  <AppText variant="label" color={c.accent}>{String(i + 1)}</AppText>
                </View>
                {i < s.steps.length - 1 ? <View style={{ flex: 1, width: 2, backgroundColor: c.rule, marginVertical: 4 }} /> : null}
              </View>
              <View style={{ flex: 1, paddingBottom: i < s.steps.length - 1 ? space.md : 0 }}>
                <AppText variant="bodyStrong">{st.title}</AppText>
                <AppText variant="caption" tone="muted">{st.body}</AppText>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      <View style={{ gap: space.md }}>
        <AppText variant="heading">{page.packages.length > 1 ? 'الباكيجات' : 'السعر'}</AppText>
        {page.packages.map((p) => (
          <PackageCard
            key={p.id}
            pkg={p}
            highlight={p.id === main.id}
            samples={page.samples.filter((sm) => sm.package_id === p.id)}
            onOpen={openSample}
            onChoose={() => start(p)}
          />
        ))}
        {s.production_note ? <Notice icon="time-outline">{s.production_note}</Notice> : null}
      </View>

      {s.faq.length ? (
        <View style={[styles.panel, paperShadow, { backgroundColor: c.sheet, gap: 0 }]}>
          <AppText variant="heading" style={{ marginBottom: space.sm }}>أسئلة شائعة</AppText>
          {s.faq.map((f, i) => {
            const open = openFaq === i;
            return (
              <View key={i} style={{ borderTopWidth: i ? 1 : 0, borderColor: c.rule }}>
                <Pressable onPress={() => setOpenFaq(open ? null : i)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.faqRow}>
                  <AppText variant="bodyStrong" style={{ flex: 1 }}>{f.q}</AppText>
                  <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
                </Pressable>
                {open ? <AppText variant="body" tone="muted" style={{ paddingBottom: space.md }}>{f.a}</AppText> : null}
              </View>
            );
          })}
        </View>
      ) : null}

      <FilePreviewModal
        visible={!!viewing}
        uri={viewing ? storySampleUrl(viewing.image_path) : null}
        mime={viewing?.kind === 'pdf' ? 'application/pdf' : 'image/jpeg'}
        name={viewing ? viewing.label ?? viewing.caption ?? 'نموذج' : ''}
        onClose={() => setViewing(null)}
      />
    </Screen>
  );
}

function PackageCard({
  pkg,
  highlight,
  samples,
  onOpen,
  onChoose,
}: {
  pkg: StoryPackage;
  highlight: boolean;
  samples: StorySample[];
  onOpen: (sm: StorySample) => void;
  onChoose: () => void;
}) {
  const c = useColors();
  return (
    <View style={[styles.pkg, paperShadow, { backgroundColor: c.sheet, borderColor: highlight ? c.accentFill : c.rule }]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="title">{pkg.name}</AppText>
          {pkg.description ? <AppText variant="caption" tone="muted">{pkg.description}</AppText> : null}
        </View>
        <AppText style={{ fontFamily: fonts.display, fontSize: 22, lineHeight: 32 }} color={c.primary}>
          {formatIQD(pkg.price_iqd)}
        </AppText>
      </View>
      {pkg.features.map((f, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
          <Ionicons name="checkmark-circle" size={18} color={c.success} style={{ marginTop: 3 }} />
          <AppText variant="body" style={{ flex: 1 }}>{f}</AppText>
        </View>
      ))}
      {samples.length ? (
        <View style={{ gap: 6, marginTop: space.xs }}>
          <AppText variant="label" tone="muted">شاهد نماذج من هذا الباكيج</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {samples.map((sm) => (
              <Pressable
                key={sm.id}
                onPress={() => onOpen(sm)}
                accessibilityRole="button"
                accessibilityLabel={`${sm.kind === 'video' ? 'تشغيل' : 'فتح'} ${sm.label ?? storySampleKindLabel[sm.kind]}`}
                style={({ pressed }) => [styles.chip, { borderColor: c.ruleStrong, backgroundColor: pressed ? c.raised : c.sheet }]}
              >
                <Ionicons name={sm.kind === 'video' ? 'play-circle' : sm.kind === 'pdf' ? 'document-text-outline' : 'image-outline'} size={16} color={c.primary} />
                <AppText variant="label" tone="primary">{sm.label ?? storySampleKindLabel[sm.kind]}</AppText>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      <Button title="اختر هذا الباكيج" variant={highlight ? 'primary' : 'outline'} size="md" onPress={onChoose} />
    </View>
  );
}

/** بطاقة نموذج عمودية (3:4): صورة، أو غلاف PDF/فيديو، أو رمز النوع */
function SampleCard({ sample: sm, onPress }: { sample: StorySample; onPress: () => void }) {
  const c = useColors();
  const thumb = sm.kind === 'image' ? storySampleUrl(sm.image_path) : storySampleUrl(sm.cover_path);
  const title = sm.label ?? sm.caption;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${sm.kind === 'video' ? 'تشغيل' : 'فتح'} ${title ?? storySampleKindLabel[sm.kind]}`}
      style={{ width: 148, gap: 6 }}
    >
      <View style={[styles.sample, paperShadow, { backgroundColor: sm.kind === 'image' ? c.sheet : c.primaryDeep }]}>
        {thumb ? (
          <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <View style={styles.sampleBlank}>
            <Ionicons name={sm.kind === 'video' ? 'musical-notes' : 'book'} size={34} color={c.accentFill} />
          </View>
        )}
        {sm.kind !== 'image' ? (
          <View style={[styles.kindBadge, { backgroundColor: sm.kind === 'video' ? c.accentFill : 'rgba(255,255,255,0.92)' }]}>
            <Ionicons name={sm.kind === 'video' ? 'play' : 'document-text'} size={12} color={sm.kind === 'video' ? c.onAccent : c.primary} />
            <AppText variant="caption" color={sm.kind === 'video' ? c.onAccent : c.primary} style={{ fontSize: 11, lineHeight: 16 }}>
              {storySampleKindLabel[sm.kind]}
            </AppText>
          </View>
        ) : null}
      </View>
      {title ? <AppText variant="label" numberOfLines={1}>{title}</AppText> : null}
      {sm.label && sm.caption ? <AppText variant="caption" tone="muted" numberOfLines={2}>{sm.caption}</AppText> : null}
    </Pressable>
  );
}

/** كتاب مفتوح: صفحتان وشريط ذهبي في المنتصف (زخرفة فقط) */
function BookArt({ gold }: { gold: string }) {
  return (
    <View style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={[styles.page, { start: '12%', transform: [{ rotate: '-7deg' }] }]} />
      <View style={[styles.page, { end: '12%', transform: [{ rotate: '7deg' }] }]} />
      <View style={[styles.spine, { backgroundColor: gold }]} />
      <Ionicons name="star" size={18} color={gold} style={{ position: 'absolute', top: 26, end: 34, opacity: 0.9 }} />
      <Ionicons name="moon" size={22} color={gold} style={{ position: 'absolute', top: 40, start: 30, opacity: 0.75 }} />
      <Ionicons name="star" size={11} color="#FFFFFF" style={{ position: 'absolute', top: 70, end: 70, opacity: 0.6 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { height: 230, borderRadius: radius.sheet, overflow: 'hidden', justifyContent: 'flex-end' },
  coverText: { padding: space.lg, gap: 2 },
  page: { position: 'absolute', top: 22, width: '38%', height: 132, borderRadius: 10, backgroundColor: '#FFFFFF', opacity: 0.1 },
  spine: { position: 'absolute', top: 18, start: '50%', marginStart: -2, width: 4, height: 140, borderRadius: 2, opacity: 0.8 },
  sample: { width: 148, height: 196, borderRadius: 12, overflow: 'hidden' },
  panel: { borderRadius: radius.sheet, padding: space.lg, gap: space.md },
  stepNo: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  faqRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52 },
  pkg: { borderRadius: radius.sheet, borderWidth: 2, padding: space.lg, gap: space.sm },
  sampleBlank: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  kindBadge: { position: 'absolute', bottom: 8, start: 8, flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, minHeight: 36 },
  promo: { borderRadius: radius.sheet, borderWidth: 2, overflow: 'hidden' },
  promoImage: { width: '100%', aspectRatio: 16 / 9 },
  promoIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
