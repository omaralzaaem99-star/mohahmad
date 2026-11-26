import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import {
  ACCEPTED_UPLOAD_TYPES,
  PRINT_LABELS,
  PricingError,
  availablePrintOptions,
  formatBytes,
  formatIQD,
  pricePrintJob,
  validatePageRangeFor,
  type OrderFile,
  type PrintConfig,
  type PrintPriceRule,
} from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { CheckRow, Chip, ChipRow, Segmented } from '@/components/Chip';
import { Stepper } from '@/components/Stepper';
import { Sheet } from '@/components/Sheet';
import { Notice } from '@/components/Misc';
import { FilePreviewModal } from '@/components/FilePreview';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { CartButton } from '@/components/Misc';
import { usePrintRules, useStoreSettings } from '@/lib/api';
import { useAuth, useRequireAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { deleteUploadedFile, uploadCustomerFile, UploadError, type PickedFile } from '@/lib/upload';
import { uuid } from '@/lib/uuid';
import { useColors } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';
import { ProPriceBlock } from '@/components/ProPrice';
import { SectionClosedNotice } from '@/components/SectionClosed';
import { showSectionClosed } from '@/lib/nav';
import { useSectionClosed } from '@/lib/sections';

interface Job {
  id: string;
  file: PickedFile;
  progress: number;
  state: 'uploading' | 'ready' | 'error';
  error?: string;
  uploaded?: OrderFile;
  config: PrintConfig;
  notes: string;
  open: boolean;
}

function defaultConfig(rules: PrintPriceRule[]): PrintConfig {
  const first = rules.find((r) => r.rule_type === 'print' && r.is_active && r.paper_size === 'A4' && r.color_mode === 'bw' && r.sides === 'single') ??
    rules.find((r) => r.rule_type === 'print' && r.is_active);
  return {
    paper_size: (first?.paper_size ?? 'A4') as 'A4',
    color_mode: (first?.color_mode ?? 'bw') as 'bw',
    sides: (first?.sides ?? 'single') as 'single',
    paper_type: first?.paper_type ?? 'normal',
    copies: 1,
    page_range: '',
    finishing: [],
  };
}

/** عدد الصفحات الموثوق: من فحص الخادم فقط؛ Word بلا تحويل = غير معروف */
function trustedPages(f?: OrderFile): number | null {
  if (!f) return null;
  if (f.mime_type.startsWith('image/')) return 1;
  if (f.mime_type === 'application/pdf' && f.inspected_at) return f.page_count;
  return null;
}

export default function PrintScreen() {
  const c = useColors();
  const { session } = useAuth();
  const requireAuth = useRequireAuth();
  const settings = useStoreSettings();
  const rulesQ = usePrintRules();
  const addToCart = useCart((s) => s.add);
  const closed = useSectionClosed({ kind: 'print' });
  const [jobs, setJobs] = useState<Job[]>([]);
  const cancels = useRef(new Map<string, () => void>());
  const [preview, setPreview] = useState<Job | null>(null);

  const rules = rulesQ.data ?? [];
  const options = useMemo(() => availablePrintOptions(rules), [rules]);
  const maxFiles = settings.data?.upload_max_files ?? 10;
  const maxMb = settings.data?.upload_max_mb ?? 25;

  useEffect(() => () => cancels.current.forEach((fn) => fn()), []);

  const patch = (id: string, p: Partial<Job>) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...p } : j)));

  const startUpload = (job: Job) => {
    patch(job.id, { state: 'uploading', progress: 0, error: undefined });
    const task = uploadCustomerFile(job.file, { maxMb, onProgress: (r) => patch(job.id, { progress: r }) });
    cancels.current.set(job.id, task.cancel);
    task.promise
      .then((uploaded) => {
        const bad = uploaded.is_encrypted ? 'الملف محمي بكلمة سر. ارفع نسخة بدون حماية.' : uploaded.is_corrupt ? 'الملف تالف أو لا يُقرأ. ارفع نسخة سليمة.' : undefined;
        patch(job.id, { state: bad ? 'error' : 'ready', uploaded, progress: 1, error: bad, open: !bad });
      })
      .catch((e: unknown) => {
        if (e instanceof UploadError && e.code === 'CANCELLED') return;
        patch(job.id, { state: 'error', error: e instanceof UploadError ? e.message : 'تعذر رفع الملف.' });
      })
      .finally(() => cancels.current.delete(job.id));
  };

  const pick = async () => {
    if (closed) return showSectionClosed(closed.name, closed.note);
    if (!requireAuth('/print')) return;
    const room = maxFiles - jobs.length;
    if (room <= 0) {
      Alert.alert('وصلت للحد الأعلى', `يمكنك رفع ${maxFiles} ملفات في الطلب الواحد.`);
      return;
    }
    const res = await DocumentPicker.getDocumentAsync({
      type: Object.keys(ACCEPTED_UPLOAD_TYPES),
      multiple: true,
      copyToCacheDirectory: true,
    });
    if (res.canceled) return;
    const picked = res.assets.slice(0, room);
    if (res.assets.length > room) Alert.alert('تم اختيار جزء من الملفات', `أضفنا ${room} فقط حسب الحد المسموح.`);
    const base = defaultConfig(rules);
    const newJobs: Job[] = picked.map((a) => ({
      id: uuid(),
      file: { uri: a.uri, name: a.name, mimeType: a.mimeType, size: a.size },
      progress: 0,
      state: 'uploading',
      config: { ...base },
      notes: '',
      open: false,
    }));
    setJobs((js) => [...js, ...newJobs]);
    newJobs.forEach(startUpload);
  };

  const removeJob = async (job: Job) => {
    cancels.current.get(job.id)?.();
    setJobs((js) => js.filter((j) => j.id !== job.id));
    if (job.uploaded) await deleteUploadedFile(job.uploaded).catch(() => undefined);
  };

  const priced = jobs.map((j) => {
    if (j.state !== 'ready' || !j.uploaded) return { job: j, price: null as number | null, err: null as string | null };
    const pages = trustedPages(j.uploaded);
    const rangeErr = validatePageRangeFor(pages)(j.config.page_range);
    if (rangeErr) return { job: j, price: null, err: rangeErr };
    try {
      const r = pricePrintJob(j.config, pages, rules);
      return { job: j, price: r.needsQuote ? null : r.lineTotal, err: null };
    } catch (e) {
      return { job: j, price: null, err: e instanceof PricingError && e.code === 'PRINT_OPTION_UNAVAILABLE' ? 'هذا الخيار غير متاح، غيّر المقاس أو نوع الورق.' : 'تحقق من الإعدادات.' };
    }
  });
  const ready = priced.filter((p) => p.job.state === 'ready' && !p.err);
  const busy = jobs.some((j) => j.state === 'uploading');
  const total = ready.reduce((s, p) => s + (p.price ?? 0), 0);
  const anyQuote = ready.some((p) => p.price == null);

  const addAll = () => {
    for (const { job, price } of ready) {
      addToCart({
        kind: 'print',
        fileId: job.uploaded!.id,
        filePath: job.uploaded!.path,
        fileName: job.file.name,
        mime: job.uploaded!.mime_type,
        pageCount: trustedPages(job.uploaded),
        config: { ...job.config, page_range: job.config.page_range?.trim() || null },
        estimate: price,
        notes: job.notes.trim() || undefined,
      });
    }
    setJobs((js) => js.filter((j) => !ready.some((r) => r.job.id === j.id)));
    router.push('/cart');
  };

  if (rulesQ.isLoading || settings.isLoading) return <Screen back title="اطبع ملفاتك"><Loading /></Screen>;
  if (rulesQ.error) return <Screen back title="اطبع ملفاتك"><ErrorState error={rulesQ.error} onRetry={rulesQ.refetch} /></Screen>;

  return (
    <Screen
      back
      title="اطبع ملفاتك"
      subtitle={`PDF وWord وصور — حتى ${maxFiles} ملفات، ${maxMb} م.ب للملف`}
      right={<CartButton />}
      footer={
        ready.length ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <AppText variant="body" tone="muted" style={{ flex: 1 }}>
                {ready.length} {ready.length === 1 ? 'ملف جاهز' : 'ملفات جاهزة'}
              </AppText>
              <AppText variant="number">{anyQuote ? (total ? `${formatIQD(total)} + مراجعة` : 'يحدد بعد المراجعة') : formatIQD(total)}</AppText>
            </View>
            <Button title="أضف إلى السلة" icon="bag-add-outline" onPress={addAll} disabled={busy || !!closed} />
          </>
        ) : undefined
      }
    >
      <SectionClosedNotice closed={closed} />
      {!session ? (
        <EmptyState
          icon="cloud-upload-outline"
          title="ملفاتك تُحفظ بشكل خاص"
          body="سجّل الدخول برقم هاتفك حتى نربط الملفات بحسابك ولا يراها غيرك وغير موظفي المكتب."
          action="تسجيل الدخول للرفع"
          onAction={() => requireAuth('/print')}
        />
      ) : (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="اختيار ملفات للرفع"
            onPress={pick}
            style={({ pressed }) => [styles.drop, { borderColor: c.primary, backgroundColor: pressed ? c.sheet : 'transparent' }]}
          >
            <Ionicons name="cloud-upload-outline" size={34} color={c.primary} />
            <AppText variant="heading" align="center">
              اختر ملفاتك
            </AppText>
            <AppText variant="caption" tone="muted" align="center">
              تقدر تختار أكثر من ملف مرة وحدة
            </AppText>
          </Pressable>

          {priced.map(({ job, price, err }) => (
            <JobCard
              key={job.id}
              job={job}
              price={price}
              err={err}
              rules={rules}
              options={options}
              onChange={(p) => patch(job.id, p)}
              onRemove={() => removeJob(job)}
              onRetry={() => startUpload(job)}
              onPreview={() => setPreview(job)}
            />
          ))}

          {jobs.length === 0 ? (
            <Notice tone="info">
              ملفات Word يُحسب عدد صفحاتها في المكتب بعد التحويل، فيظهر سعرها بعد المراجعة ونرسل لك عرض سعر للموافقة.
            </Notice>
          ) : null}
        </>
      )}

      <FilePreviewModal
        visible={!!preview}
        uri={preview?.file.uri ?? null}
        mime={preview?.uploaded?.mime_type ?? preview?.file.mimeType ?? ''}
        name={preview?.file.name ?? ''}
        onClose={() => setPreview(null)}
      />
    </Screen>
  );
}

function JobCard({
  job,
  price,
  err,
  rules,
  options,
  onChange,
  onRemove,
  onRetry,
  onPreview,
}: {
  job: Job;
  price: number | null;
  err: string | null;
  rules: PrintPriceRule[];
  options: ReturnType<typeof availablePrintOptions>;
  onChange: (p: Partial<Job>) => void;
  onRemove: () => void;
  onRetry: () => void;
  onPreview: () => void;
}) {
  const c = useColors();
  const pages = trustedPages(job.uploaded);
  const isWord = job.uploaded?.mime_type.includes('wordprocessingml') || /\.docx$/i.test(job.file.name);
  const set = (p: Partial<PrintConfig>) => onChange({ config: { ...job.config, ...p } });
  const avail = (p: Partial<PrintConfig>) => options.isAvailable({ ...job.config, ...p });
  const rangeError = validatePageRangeFor(pages)(job.config.page_range);

  return (
    <Sheet style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={[styles.fileIcon, { backgroundColor: c.raised }]}>
          <Ionicons name={job.file.mimeType?.startsWith('image/') ? 'image-outline' : 'document-text-outline'} size={22} color={c.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong" numberOfLines={1}>
            {job.file.name}
          </AppText>
          <AppText variant="caption" tone="muted">
            {job.file.size ? formatBytes(job.file.size) : ''}
            {job.state === 'ready' ? (pages ? ` — ${pages} صفحة` : isWord ? ' — الصفحات تُحسب في المكتب' : '') : ''}
          </AppText>
        </View>
        <Pressable onPress={onPreview} hitSlop={8} accessibilityRole="button" accessibilityLabel="معاينة الملف">
          <Ionicons name="eye-outline" size={22} color={c.primary} />
        </Pressable>
        <Pressable onPress={onRemove} hitSlop={8} accessibilityRole="button" accessibilityLabel="حذف الملف">
          <Ionicons name="trash-outline" size={22} color={c.danger} />
        </Pressable>
      </View>

      {job.state === 'uploading' ? (
        <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(job.progress * 100) }}>
          <View style={[styles.track, { backgroundColor: c.rule }]}>
            <View style={[styles.bar, { backgroundColor: c.primary, width: `${Math.max(4, job.progress * 100)}%` }]} />
          </View>
          <AppText variant="caption" tone="muted">
            {job.progress >= 1 ? 'نفحص الملف…' : `جارٍ الرفع ${Math.round(job.progress * 100)}%`}
          </AppText>
        </View>
      ) : null}

      {job.state === 'error' ? (
        <View style={{ gap: space.sm }}>
          <Notice tone="danger" icon="alert-circle-outline">{job.error}</Notice>
          {!job.uploaded ? <Button title="إعادة المحاولة" variant="outline" size="md" icon="refresh" onPress={onRetry} /> : null}
        </View>
      ) : null}

      {job.state === 'ready' ? (
        <>
          <Pressable onPress={() => onChange({ open: !job.open })} style={styles.summary} accessibilityRole="button" accessibilityState={{ expanded: job.open }}>
            <AppText variant="body" style={{ flex: 1 }} numberOfLines={1}>
              {`${job.config.paper_size}، ${PRINT_LABELS.color_mode[job.config.color_mode]}، ${PRINT_LABELS.sides[job.config.sides]}، ${job.config.copies} نسخة`}
            </AppText>
            <AppText variant="number" tone="primary">
              {err ? '—' : price != null ? formatIQD(price) : 'بعد المراجعة'}
            </AppText>
            <Ionicons name={job.open ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
          </Pressable>

          {job.open ? (
            <View style={{ gap: space.lg }}>
              {options.sizes.length > 1 ? (
                <Segmented value={job.config.paper_size} onChange={(v) => set({ paper_size: v })} options={options.sizes.map((s) => ({ value: s, label: s, disabled: !avail({ paper_size: s }) }))} />
              ) : null}
              <Segmented
                value={job.config.color_mode}
                onChange={(v) => set({ color_mode: v })}
                options={(['bw', 'color'] as const).filter((m) => options.colorModes.includes(m)).map((m) => ({ value: m, label: PRINT_LABELS.color_mode[m], disabled: !avail({ color_mode: m }) }))}
              />
              <Segmented
                value={job.config.sides}
                onChange={(v) => set({ sides: v })}
                options={(['single', 'double'] as const).filter((m) => options.sides.includes(m)).map((m) => ({ value: m, label: PRINT_LABELS.sides[m], disabled: !avail({ sides: m }) }))}
              />
              <View style={{ gap: 6 }}>
                <AppText variant="label">نوع الورق</AppText>
                <ChipRow>
                  {options.paperTypes.map((p) => (
                    <Chip key={p.code} label={p.label} selected={job.config.paper_type === p.code} disabled={!avail({ paper_type: p.code })} onPress={() => set({ paper_type: p.code })} />
                  ))}
                </ChipRow>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <AppText variant="label" style={{ flex: 1 }}>
                  عدد النسخ
                </AppText>
                <Stepper value={job.config.copies} onChange={(v) => set({ copies: v })} max={500} label="عدد النسخ" />
              </View>
              <Field
                label="الصفحات"
                optional
                value={job.config.page_range ?? ''}
                onChangeText={(t) => set({ page_range: t })}
                placeholder={pages ? `كل الصفحات (1-${pages})` : 'كل الصفحات'}
                hint="مثال: 1-5,8,10 — اتركه فارغًا لطباعة الكل"
                error={rangeError}
                ltr
                keyboardType="numbers-and-punctuation"
              />
              {options.finishing.length ? (
                <View>
                  <AppText variant="label">التجليد والتغليف</AppText>
                  {options.finishing.map((f) => {
                    const on = job.config.finishing?.includes(f.code) ?? false;
                    return (
                      <CheckRow
                        key={f.code}
                        label={f.label}
                        checked={on}
                        trailing={`${formatIQD(f.price)} ${f.basis === 'per_copy' ? 'للنسخة' : 'للملف'}`}
                        onToggle={() => set({ finishing: on ? job.config.finishing!.filter((x) => x !== f.code) : [...(job.config.finishing ?? []), f.code] })}
                      />
                    );
                  })}
                </View>
              ) : null}
              <Field label="ملاحظات لهذا الملف" optional value={job.notes} onChangeText={(t) => onChange({ notes: t })} placeholder="مثال: الغلاف ملون والباقي أبيض وأسود" multiline maxLength={1000} />
              <PriceBreakdown job={job} pages={pages} rules={rules} err={err} />
            </View>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}

function PriceBreakdown({ job, pages, rules, err }: { job: Job; pages: number | null; rules: PrintPriceRule[]; err: string | null }) {
  const c = useColors();
  if (err) return <Notice tone="danger">{err}</Notice>;
  let r: ReturnType<typeof pricePrintJob> | null = null;
  try {
    r = pricePrintJob(job.config, pages, rules);
  } catch {
    return null;
  }
  if (r.needsQuote) {
    return (
      <>
        <Notice tone="attention">يحدد السعر بعد مراجعة المكتب لأن عدد صفحات الملف يُحسب بعد التحويل. نرسل لك عرض سعر قبل التنفيذ.</Notice>
        <ProPriceBlock item={{ kind: 'print' }} unit={null} />
      </>
    );
  }
  return (
    <View style={[styles.breakdown, { backgroundColor: c.raised }]}>
      <AppText variant="caption" tone="muted">
        {r.basis === 'per_sheet'
          ? `${r.selectedPages} صفحة على ${r.sheets / r.copies} ورقة × ${r.copies} نسخة = ${r.sheets} ورقة × ${formatIQD(r.unitPrice)}`
          : `${r.selectedPages} صفحة × ${r.copies} نسخة = ${r.printedPages} صفحة مطبوعة × ${formatIQD(r.unitPrice)}`}
      </AppText>
      {r.printCost > (r.basis === 'per_sheet' ? r.sheets : r.printedPages) * r.unitPrice ? (
        <AppText variant="caption" tone="muted">
          طُبق الحد الأدنى للطباعة: {formatIQD(r.minCharge)}
        </AppText>
      ) : null}
      {r.finishing.map((f) => (
        <AppText key={f.code} variant="caption" tone="muted">
          {f.label}: {formatIQD(f.total)}
        </AppText>
      ))}
      <AppText variant="bodyStrong">المجموع التقديري: {formatIQD(r.lineTotal)}</AppText>
      {/* يتحدث السعران مع تغيير الصفحات والنسخ والألوان والتجليد */}
      <View style={{ marginTop: space.sm }}>
        <ProPriceBlock item={{ kind: 'print' }} unit={r.lineTotal} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  drop: { borderWidth: 2, borderStyle: 'dashed', borderRadius: radius.tile, paddingVertical: space.xl, alignItems: 'center', gap: 6 },
  fileIcon: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginBottom: 6 },
  bar: { height: 6, borderRadius: 3 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  breakdown: { padding: space.md, borderRadius: 8, gap: 2 },
});
