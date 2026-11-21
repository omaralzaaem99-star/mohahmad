import Link from 'next/link';
import { formatBytes, formatIQD, STORY_FILE_LABELS, storySampleKindLabel, type StoryPackage, type StorySample, type StorySettings } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { storySampleUrl } from '@/lib/storage';
import { FAQ_ROWS, STEP_ROWS } from '@/lib/story';
import { ActionForm, Check, Input, Select, Submit, Textarea } from '@/components/forms';
import { ImageUpload } from '@/components/ImageUpload';
import { StoryFileUpload } from '@/components/StoryFileUpload';
import { Notice, PageHeader, Pill, Section } from '@/components/ui';
import { addStorySample, deleteStoryPackage, deleteStorySample, saveStoryPackage, saveStoryPromo, saveStorySettings, updateStorySample } from '../actions';

export default async function StoryContentPage() {
  await requirePermPage('content');
  const supabase = await createClient();
  const [{ data: settings }, { data: pkgs }, { data: smp }] = await Promise.all([
    supabase.from('story_settings').select('*').single(),
    supabase.from('story_packages').select('*').order('sort').order('price_iqd'),
    supabase.from('story_samples').select('*').order('sort').order('created_at'),
  ]);
  const s = settings as StorySettings | null;
  const packages = (pkgs ?? []) as StoryPackage[];
  const samples = (smp ?? []) as StorySample[];
  if (!s) return <Notice tone="danger">تعذر تحميل إعدادات «حكايتي».</Notice>;

  const activePkgs = packages.filter((p) => p.is_active).length;

  return (
    <>
      <PageHeader
        title="صفحة حكايتي والتسعير"
        subtitle="ما يراه الزبون في التطبيق: التعريف، النماذج، الخطوات، الباكيجات، الفقرة التسويقية، والأسئلة الشائعة"
        actions={<Link href="/hikayati/requests" className="btn-outline">طلبات حكايتي</Link>}
      />

      {!s.is_open ? (
        <div className="mb-6">
          <Notice tone="attention">
            القسم مخفي عن الزبائن الآن. راجع النص وأضف نماذج، ثم فعّل «إظهار القسم واستقبال الطلبات» واحفظ.
          </Notice>
        </div>
      ) : activePkgs === 0 ? (
        <div className="mb-6"><Notice tone="danger">القسم مفعّل لكن لا يوجد باكيج مفعّل، فلن يظهر للزبائن.</Notice></div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <Section title="المحتوى">
          <ActionForm action={saveStorySettings} className="space-y-4">
            <div className="rounded-lg border border-rule bg-paper px-3 py-2">
              <Check label="إظهار القسم في التطبيق واستقبال الطلبات" name="is_open" defaultChecked={s.is_open} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="اسم القسم" name="title" defaultValue={s.title} required maxLength={60} />
              <Input label="سطر تحت الاسم" name="tagline" defaultValue={s.tagline ?? ''} maxLength={140} />
            </div>
            <Textarea label="التعريف (فقرة في أعلى الصفحة)" name="intro" defaultValue={s.intro ?? ''} maxLength={1500} rows={4} />
            <ImageUpload name="cover_path" label="صورة الغلاف (اختيارية — بدونها يظهر رسم كتاب بلون المكتب)" defaultPath={s.cover_path} folder="hikayati/cover" />
            <Input label="مدة التجهيز والتسليم (تظهر تحت السعر)" name="production_note" defaultValue={s.production_note ?? ''} maxLength={300} placeholder="مثال: نرسل المعاينة خلال يومين، والكتاب المطبوع خلال 5 أيام من موافقتك" />

            <fieldset className="space-y-2">
              <legend className="label">كيف تعمل — الخطوات بالترتيب (الفارغ يُتجاهل)</legend>
              {Array.from({ length: STEP_ROWS }, (_, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[180px_1fr]">
                  <input name={`title_${i}`} defaultValue={s.steps[i]?.title ?? ''} maxLength={60} placeholder={`الخطوة ${i + 1}`} className="field" aria-label={`عنوان الخطوة ${i + 1}`} />
                  <input name={`body_${i}`} defaultValue={s.steps[i]?.body ?? ''} maxLength={300} placeholder="شرح قصير" className="field" aria-label={`شرح الخطوة ${i + 1}`} />
                </div>
              ))}
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="label">الأسئلة الشائعة (الفارغ يُتجاهل)</legend>
              {Array.from({ length: Math.min(FAQ_ROWS, Math.max(s.faq.length + 2, 4)) }, (_, i) => (
                <div key={i} className="space-y-1 rounded-lg border border-rule p-2">
                  <input name={`q_${i}`} defaultValue={s.faq[i]?.q ?? ''} maxLength={160} placeholder={`السؤال ${i + 1}`} className="field" aria-label={`السؤال ${i + 1}`} />
                  <textarea name={`a_${i}`} defaultValue={s.faq[i]?.a ?? ''} maxLength={600} rows={2} placeholder="الجواب" className="field" aria-label={`جواب السؤال ${i + 1}`} />
                </div>
              ))}
            </fieldset>
            <Submit>حفظ المحتوى</Submit>
          </ActionForm>
        </Section>

        <div className="space-y-6">
          <Section title="الباكيجات والأسعار">
            <div className="space-y-4">
              {packages.map((p) => (
                <div key={p.id} className="rounded-lg border border-rule p-3">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <p className="flex-1 font-semibold">{p.name} — {formatIQD(p.price_iqd)}</p>
                    {p.is_featured ? <Pill tone="attention">الأساسي</Pill> : null}
                    {!p.is_active ? <Pill>متوقف</Pill> : null}
                  </div>
                  <PackageForm p={p} />
                  <ActionForm action={deleteStoryPackage} confirm={`حذف «${p.name}»؟ الطلبات السابقة تحتفظ باسمه وسعره.`} className="mt-1">
                    <input type="hidden" name="id" value={p.id} />
                    <Submit variant="ghost">حذف الباكيج</Submit>
                  </ActionForm>
                </div>
              ))}
              <details className="rounded-lg border border-dashed border-rule-strong p-3">
                <summary className="cursor-pointer font-semibold">باكيج جديد</summary>
                <div className="mt-3"><PackageForm /></div>
              </details>
            </div>
          </Section>

          <Section title="الفقرة التسويقية">
            <p className="mb-3 text-[13px] text-muted">
              فقرة بارزة في صفحة حكايتي لعرض خاص، مثل باكيج الأغنية على فلاش ميموري. زرها يفتح النموذج بالباكيج الذي تختاره.
              أنشئ الباكيج أولًا بسعره من «الباكيجات والأسعار»، ثم اختره هنا.
            </p>
            <ActionForm action={saveStoryPromo} className="space-y-3">
              <div className="rounded-lg border border-rule bg-paper px-3 py-2">
                <Check label="إظهار الفقرة في صفحة حكايتي" name="promo_enabled" defaultChecked={s.promo_enabled} />
              </div>
              <Input label="العنوان" name="promo_title" defaultValue={s.promo_title ?? ''} maxLength={60} />
              <Textarea label="النص" name="promo_body" defaultValue={s.promo_body ?? ''} maxLength={600} rows={4} />
              <StoryFileUpload name="promo_image_path" label="صورة (اختيارية): الفلاش مع الكتاب، أو لقطة من فيديو الأغنية" folder="promo" kinds={['image']} defaultPath={s.promo_image_path} />
              <Select
                label="الزر يفتح باكيج"
                name="promo_package_id"
                defaultValue={s.promo_package_id ?? ''}
                options={[{ value: '', label: 'بدون زر' }, ...packages.map((p) => ({ value: p.id, label: `${p.name} — ${formatIQD(p.price_iqd)}${p.is_active ? '' : ' (متوقف)'}` }))]}
              />
              {s.promo_enabled && s.promo_package_id && !packages.find((p) => p.id === s.promo_package_id)?.is_active ? (
                <Notice tone="attention">الباكيج المختار متوقف، فلن يظهر زر الفقرة للزبون.</Notice>
              ) : null}
              <Submit>حفظ الفقرة</Submit>
            </ActionForm>
          </Section>

          <Section title="نماذج من قصص سابقة">
            <p className="mb-3 text-[13px] text-muted">
              يراها الزبون في صفحة حكايتي ويفتحها بالضغط: ملف PDF يتصفحه (كتاب القصة، كتاب الألعاب، الستيكرات)، فيديو الأغنية، أو صور عمودية (3:4).
              اربط النموذج بباكيج ليظهر تحته أيضًا.
            </p>
            {samples.length ? (
              <ul className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {samples.map((sm) => {
                  const url = storySampleUrl(sm.image_path);
                  const thumb = sm.kind === 'image' ? url : storySampleUrl(sm.cover_path);
                  return (
                    <li key={sm.id} className="rounded-lg border border-rule p-2">
                      <a href={url ?? '#'} target="_blank" rel="noreferrer" className={`mb-2 flex aspect-[3/4] items-center justify-center overflow-hidden rounded bg-paper text-[13px] font-semibold text-muted ${sm.is_visible ? '' : 'opacity-40'}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {thumb ? <img src={thumb} alt={sm.label ?? sm.caption ?? ''} className="size-full object-cover" /> : storySampleKindLabel[sm.kind]}
                      </a>
                      <div className="mb-1 flex flex-wrap items-center gap-1 text-[12px]">
                        <Pill>{storySampleKindLabel[sm.kind]}</Pill>
                        {sm.size_bytes ? <span className="text-faint">{formatBytes(sm.size_bytes)}</span> : null}
                      </div>
                      <ActionForm action={updateStorySample} className="space-y-1">
                        <input type="hidden" name="id" value={sm.id} />
                        <input name="label" list="story-file-labels" defaultValue={sm.label ?? ''} maxLength={60} placeholder="العنوان" className="field" aria-label="عنوان النموذج" />
                        <input name="caption" defaultValue={sm.caption ?? ''} maxLength={120} placeholder="وصف قصير" className="field" aria-label="وصف النموذج" />
                        <select name="package_id" defaultValue={sm.package_id ?? ''} className="field" aria-label="الباكيج">
                          <option value="">عام (كل الباكيجات)</option>
                          {packages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                        <div className="flex items-center gap-2">
                          <input name="sort" type="number" defaultValue={sm.sort} className="field w-20" dir="ltr" aria-label="الترتيب" />
                          <Check label="ظاهر" name="is_visible" defaultChecked={sm.is_visible} />
                        </div>
                        <Submit variant="outline">حفظ</Submit>
                      </ActionForm>
                      <ActionForm action={deleteStorySample} confirm="حذف النموذج وملفه نهائيًا؟">
                        <input type="hidden" name="id" value={sm.id} />
                        <Submit variant="ghost">حذف</Submit>
                      </ActionForm>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mb-4 text-[13px] text-faint">لا توجد نماذج بعد. الصفحة تعمل بدونها، لكن الزبون يقتنع أكثر حين يرى ملف قصة حقيقي أو فيديو أغنية.</p>
            )}
            <datalist id="story-file-labels">
              {STORY_FILE_LABELS.map((l) => <option key={l} value={l} />)}
            </datalist>
            <ActionForm action={addStorySample} resetOnSuccess className="space-y-3 rounded-lg border border-dashed border-rule-strong p-3">
              <StoryFileUpload name="image_path" label="ملف النموذج" folder="samples" kinds={['pdf', 'video', 'image']} hint="PDF أو فيديو MP4 أو صورة، حتى 50 م.ب. للفيديو: 720p يكفي." />
              <Input label="العنوان" name="label" list="story-file-labels" maxLength={60} placeholder="مثال: كتاب القصة، كتاب الألعاب، فيديو الأغنية" />
              <Input label="وصف قصير (اختياري)" name="caption" maxLength={120} placeholder="مثال: قصة «علي في الفضاء» — 16 صفحة" />
              <Select label="يظهر مع" name="package_id" options={[{ value: '', label: 'عام (كل الباكيجات)' }, ...packages.map((p) => ({ value: p.id, label: p.name }))]} />
              <StoryFileUpload name="cover_path" label="صورة غلاف للـPDF أو الفيديو (اختيارية)" folder="covers" kinds={['image']} hint="تظهر كمصغّرة في التطبيق. بدونها يظهر رمز PDF أو فيديو." />
              <Input label="الترتيب" name="sort" type="number" defaultValue={samples.length} ltr />
              <Submit>إضافة إلى النماذج</Submit>
            </ActionForm>
          </Section>
        </div>
      </div>
    </>
  );
}

function PackageForm({ p }: { p?: StoryPackage }) {
  return (
    <ActionForm action={saveStoryPackage} resetOnSuccess={!p} className="space-y-3">
      <input type="hidden" name="id" value={p?.id ?? ''} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="الاسم" name="name" defaultValue={p?.name ?? ''} required maxLength={60} />
        <Input label="السعر (دينار)" name="price_iqd" type="number" min={1} step={250} defaultValue={p?.price_iqd ?? ''} required ltr />
      </div>
      <Input label="وصف قصير" name="description" defaultValue={p?.description ?? ''} maxLength={300} />
      <Textarea label="ما يشمله (كل ميزة في سطر)" name="features" defaultValue={(p?.features ?? []).join('\n')} rows={5} />
      <div className="flex flex-wrap items-center gap-4">
        <Check label="مفعّل" name="is_active" defaultChecked={p?.is_active ?? true} />
        <Check label="الباكيج الأساسي (يظهر في الزر السفلي)" name="is_featured" defaultChecked={p?.is_featured ?? false} />
        <label className="flex items-center gap-2 text-[14px]">
          الترتيب
          <input name="sort" type="number" defaultValue={p?.sort ?? 0} className="field w-20" dir="ltr" />
        </label>
      </div>
      <Submit variant={p ? 'outline' : 'primary'}>{p ? 'حفظ الباكيج' : 'إضافة الباكيج'}</Submit>
    </ActionForm>
  );
}
