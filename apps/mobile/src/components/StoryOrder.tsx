import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { STORY_LIMITS, formatDateTime, storyLabels, toArabicError, type StoryPreviewFile, type StoryRequest } from '@retaj/shared';
import { AppText } from './AppText';
import { Button } from './Button';
import { Field } from './Field';
import { Notice } from './Misc';
import { Divider, KeyValue, Sheet } from './Sheet';
import { FilePreviewModal } from './FilePreview';
import { qk } from '@/lib/api';
import { signedStoryPreviewUrl, supabase } from '@/lib/supabase';
import { useColors } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';

type Req = StoryRequest & { story_preview_files: StoryPreviewFile[] };

/** «حكايتي» داخل صفحة الطلب: ملخص النموذج، والمعاينة مع الموافقة أو طلب التعديل */
export function StoryOrder({ request: r, closed }: { request: Req; closed: boolean }) {
  const c = useColors();
  const qc = useQueryClient();
  const [changing, setChanging] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'approve' | 'changes' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ uri: string; file: StoryPreviewFile } | null>(null);
  const [details, setDetails] = useState(false);

  const files = [...(r.story_preview_files ?? [])].sort((a, b) => a.sort - b.sort);
  const images = files.filter((f) => f.mime_type.startsWith('image/'));
  // روابط موقّعة قصيرة لعرض صفحات المعاينة (تتجدد مع كل جولة)
  const thumbs = useQuery({
    queryKey: ['storyThumbs', r.id, r.preview_round, images.map((f) => f.id).join(',')],
    enabled: images.length > 0 && r.preview_status !== 'none',
    staleTime: 4 * 60_000,
    queryFn: async () => {
      const { data, error: err } = await supabase.storage.from('story-previews').createSignedUrls(images.map((f) => f.path), 300);
      if (err) throw err;
      return Object.fromEntries((data ?? []).map((d, i) => [images[i]!.id, d.signedUrl ?? '']));
    },
  });

  const respond = async (approve: boolean) => {
    setBusy(approve ? 'approve' : 'changes');
    setError(null);
    const { error: err } = await supabase.rpc('story_respond_preview', { p_request: r.id, p_approve: approve, p_note: approve ? null : note.trim() });
    setBusy(null);
    if (err) return setError(toArabicError(err));
    setChanging(false);
    setNote('');
    qc.invalidateQueries({ queryKey: qk.order(r.order_id) });
    qc.invalidateQueries({ queryKey: qk.messages(r.order_id) });
  };

  const openFile = async (f: StoryPreviewFile) => {
    try {
      const uri = await signedStoryPreviewUrl(f.path, f.mime_type === 'video/mp4' ? 1800 : 300);
      // فيديو الأغنية يُشغَّل في المتصفح داخل التطبيق؛ الصور وPDF في العارض
      if (f.mime_type === 'video/mp4') await WebBrowser.openBrowserAsync(uri, { showTitle: false, enableBarCollapsing: true });
      else setOpen({ uri, file: f });
    } catch (e) {
      setError(toArabicError(e, 'تعذر فتح الملف.'));
    }
  };

  const status = r.preview_status;
  const tone = status === 'approved' ? c.success : status === 'sent' ? c.accentFill : c.primary;

  return (
    <View style={[styles.card, { backgroundColor: c.sheet, borderColor: tone }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Ionicons name="book" size={22} color={c.primary} />
        <View style={{ flex: 1 }}>
          <AppText variant="heading">قصة {r.child_name}</AppText>
          <AppText variant="caption" tone="muted">{r.package_name}</AppText>
        </View>
      </View>

      {/* الحالة */}
      {status === 'none' ? (
        <Notice icon="color-palette-outline">نكتب قصة {r.child_name} ونرسمها الآن. ستصلك هنا معاينة الملفات قبل الطباعة.</Notice>
      ) : status === 'changes_requested' ? (
        <Notice tone="attention" icon="create-outline">{`أرسلت طلب تعديل: ${r.customer_response_note ?? ''}\nنعدّل القصة ونرسل لك معاينة جديدة.`}</Notice>
      ) : status === 'approved' ? (
        <Notice icon="checkmark-circle-outline">وافقت على المعاينة. نطبع القصة ونجهزها للتسليم.</Notice>
      ) : (
        <Notice tone="attention" icon="eye-outline">معاينة القصة جاهزة. شاهد الملفات ثم وافق أو اطلب تعديلًا — لا نطبع قبل موافقتك.</Notice>
      )}

      {status !== 'none' && files.length ? (
        <View style={{ gap: space.sm }}>
          <AppText variant="bodyStrong">{`المعاينة${r.preview_round > 1 ? ` (النسخة ${r.preview_round})` : ''}`}</AppText>
          {r.preview_note ? <AppText variant="caption" tone="muted">ملاحظة المكتب: {r.preview_note}</AppText> : null}
          {images.length ? (
            <>
            {images[0]?.label ? <AppText variant="label" tone="muted">{images[0].label}</AppText> : null}
            <View style={styles.grid}>
              {images.map((f, i) => {
                const uri = thumbs.data?.[f.id];
                return (
                  <Pressable key={f.id} onPress={() => openFile(f)} accessibilityRole="imagebutton" accessibilityLabel={`صفحة ${i + 1}`} style={[styles.page, { backgroundColor: c.raised }]}>
                    {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Ionicons name="image-outline" size={22} color={c.faint} />}
                  </Pressable>
                );
              })}
            </View>
            </>
          ) : null}
          {files.filter((f) => !f.mime_type.startsWith('image/')).map((f) => {
            const video = f.mime_type === 'video/mp4';
            return (
              <Pressable
                key={f.id}
                onPress={() => openFile(f)}
                accessibilityRole="button"
                accessibilityLabel={`${video ? 'تشغيل' : 'فتح'} ${f.label ?? f.name}`}
                style={[styles.fileCard, { backgroundColor: c.raised }]}
              >
                <View style={[styles.fileIcon, { backgroundColor: video ? c.accentFill : c.primarySoft }]}>
                  <Ionicons name={video ? 'play' : 'document-text-outline'} size={20} color={video ? c.onAccent : c.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyStrong" numberOfLines={1}>{f.label ?? (video ? 'فيديو' : 'ملف PDF')}</AppText>
                  <AppText variant="caption" tone="muted" numberOfLines={1}>{video ? 'اضغط للتشغيل' : 'اضغط لتصفّح الصفحات'}</AppText>
                </View>
                <Ionicons name="chevron-back" size={16} color={c.faint} />
              </Pressable>
            );
          })}
          {r.preview_sent_at ? <AppText variant="caption" tone="faint">أُرسلت {formatDateTime(r.preview_sent_at)}</AppText> : null}
        </View>
      ) : null}

      {error ? <Notice tone="danger" icon="alert-circle-outline">{error}</Notice> : null}

      {status === 'sent' && !closed ? (
        changing ? (
          <View style={{ gap: space.sm }}>
            <Field
              label="ما التعديل الذي تريده؟"
              value={note}
              onChangeText={setNote}
              multiline
              maxLength={STORY_LIMITS.responseNote}
              placeholder="مثال: كبّروا اسم سارة على الغلاف، وغيّروا لون فستانها إلى الوردي"
            />
            <Button title="إرسال طلب التعديل" size="md" loading={busy === 'changes'} disabled={note.trim().length < 3} onPress={() => respond(false)} />
            <Button title="رجوع" variant="ghost" size="md" onPress={() => setChanging(false)} />
          </View>
        ) : (
          <>
            <Button title="أوافق، اطبعوا القصة" icon="checkmark" loading={busy === 'approve'} onPress={() => respond(true)} />
            <Button title="أطلب تعديلًا" variant="outline" size="md" disabled={!!busy} onPress={() => setChanging(true)} />
          </>
        )
      ) : null}

      <Pressable onPress={() => setDetails((d) => !d)} accessibilityRole="button" accessibilityState={{ expanded: details }} style={styles.fileRow}>
        <AppText variant="label" tone="primary" style={{ flex: 1 }}>{details ? 'إخفاء تفاصيل القصة' : 'تفاصيل القصة التي طلبتها'}</AppText>
        <Ionicons name={details ? 'chevron-up' : 'chevron-down'} size={16} color={c.primary} />
      </Pressable>
      {details ? (
        <Sheet style={{ gap: 2, backgroundColor: c.raised }}>
          <KeyValue label="الطفل" value={`${r.child_name} — ${storyLabels.gender(r.child_gender)}، ${r.child_age} سنوات`} />
          <KeyValue label="عالم المغامرة" value={storyLabels.world(r.world, r.world_custom)} />
          <KeyValue label="القيمة" value={storyLabels.lesson(r.lesson)} />
          <KeyValue label="أسلوب الرسم" value={storyLabels.style(r.art_style)} />
          <KeyValue label="الملابس" value={storyLabels.outfit(r.outfit)} />
          {r.occasion !== 'none' ? <KeyValue label="المناسبة" value={storyLabels.occasion(r.occasion)} /> : null}
          {r.companion_relation ? <KeyValue label="المرافق" value={`${storyLabels.relation(r.companion_relation)}: ${r.companion_name ?? ''}`} /> : null}
          {r.dedication ? (
            <>
              <Divider />
              <AppText variant="caption" tone="muted">الإهداء: {r.dedication}</AppText>
            </>
          ) : null}
          {r.favorites ? <AppText variant="caption" tone="muted">يحب: {r.favorites}</AppText> : null}
          <AppText variant="caption" tone="faint">{r.child_photo_file_id ? 'أرفقت صورة الطفل' : 'بدون صورة للطفل'}</AppText>
        </Sheet>
      ) : null}

      <FilePreviewModal visible={!!open} uri={open?.uri ?? null} mime={open?.file.mime_type ?? ''} name={open?.file.name ?? ''} onClose={() => setOpen(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.sheet, borderWidth: 2, padding: space.lg, gap: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  page: { width: 96, height: 128, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40 },
  fileCard: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: 12, minHeight: 56 },
  fileIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
