import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { formatIQD, type StoryPackage, type StorySample } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Notice } from '@/components/Misc';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { useStoryPage } from '@/lib/api';
import { publicImageUrl } from '@/lib/supabase';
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
        <EmptyState icon="book-outline" title={`${s.title} غير متاح حاليًا`} body="نجهز هذا القسم. تابعنا قريبًا." />
      </Screen>
    );
  }

  const main = page.packages.find((p) => p.is_featured) ?? page.packages[0]!;
  const start = (pkg: StoryPackage) => router.push({ pathname: '/hikayati/create', params: { pkg: pkg.id } });
  const cover = publicImageUrl(s.cover_path);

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

      {page.samples.length ? (
        <View style={{ gap: space.sm }}>
          <AppText variant="heading">نماذج من قصصنا</AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.lg }} contentContainerStyle={{ gap: space.md, paddingHorizontal: space.lg, paddingBottom: 6 }}>
            {page.samples.map((sm) => (
              <Pressable key={sm.id} onPress={() => setViewing(sm)} accessibilityRole="imagebutton" accessibilityLabel={sm.caption ?? 'صورة من قصة'} style={{ width: 148, gap: 6 }}>
                <View style={[styles.sample, paperShadow, { backgroundColor: c.sheet }]}>
                  <Image source={{ uri: publicImageUrl(sm.image_path)! }} style={StyleSheet.absoluteFill} contentFit="cover" />
                </View>
                {sm.caption ? <AppText variant="caption" tone="muted" numberOfLines={2}>{sm.caption}</AppText> : null}
              </Pressable>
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
          <PackageCard key={p.id} pkg={p} highlight={p.id === main.id} onChoose={() => start(p)} />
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

      <Modal visible={!!viewing} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <Pressable style={styles.viewer} onPress={() => setViewing(null)} accessibilityRole="button" accessibilityLabel="إغلاق">
          {viewing ? <Image source={{ uri: publicImageUrl(viewing.image_path)! }} style={{ width: '100%', height: '78%' }} contentFit="contain" /> : null}
          {viewing?.caption ? <AppText variant="body" color="#FFFFFF" align="center" style={{ paddingHorizontal: space.xl }}>{viewing.caption}</AppText> : null}
        </Pressable>
      </Modal>
    </Screen>
  );
}

function PackageCard({ pkg, highlight, onChoose }: { pkg: StoryPackage; highlight: boolean; onChoose: () => void }) {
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
      <Button title="اختر هذا الباكيج" variant={highlight ? 'primary' : 'outline'} size="md" onPress={onChoose} />
    </View>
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
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center', gap: space.lg },
});
