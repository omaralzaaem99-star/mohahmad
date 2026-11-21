import Link from 'next/link';
import { formatIQD, type StoryPackage, type StorySample, type StorySettings } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { publicUrl } from '@/lib/storage';
import { FAQ_ROWS, STEP_ROWS } from '@/lib/story';
import { ActionForm, Check, Input, Submit, Textarea } from '@/components/forms';
import { ImageUpload } from '@/components/ImageUpload';
import { Notice, PageHeader, Pill, Section } from '@/components/ui';
import { addStorySample, deleteStoryPackage, deleteStorySample, saveStoryPackage, saveStorySettings, updateStorySample } from '../actions';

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
        subtitle="ما يراه الزبون في التطبيق: التعريف، صور النماذج، الخطوات، الباكيجات، والأسئلة الشائعة"
        actions={<Link href="/hikayati/requests" className="btn-outline">طلبات حكايتي</Link>}
      />

      {!s.is_open ? (
        <div className="mb-6">
          <Notice tone="attention">
            القسم مخفي عن الزبائن الآن. راجع النص وأضف صور نماذج، ثم فعّل «إظهار القسم واستقبال الطلبات» واحفظ.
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

          <Section title="صور نماذج من قصص سابقة">
            <p className="mb-3 text-[13px] text-muted">تظهر أفقيًا في الصفحة ويكبّرها الزبون بالضغط. استخدم صورًا عمودية (3:4) لصفحات أو أغلفة حقيقية.</p>
            {samples.length ? (
              <ul className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {samples.map((sm) => (
                  <li key={sm.id} className="rounded-lg border border-rule p-2">
                    <div className="mb-2 aspect-[3/4] overflow-hidden rounded bg-paper">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={publicUrl(sm.image_path) ?? ''} alt={sm.caption ?? ''} className={`size-full object-cover ${sm.is_visible ? '' : 'opacity-40'}`} />
                    </div>
                    <ActionForm action={updateStorySample} className="space-y-1">
                      <input type="hidden" name="id" value={sm.id} />
                      <input name="caption" defaultValue={sm.caption ?? ''} maxLength={120} placeholder="وصف قصير" className="field" aria-label="وصف الصورة" />
                      <div className="flex items-center gap-2">
                        <input name="sort" type="number" defaultValue={sm.sort} className="field w-20" dir="ltr" aria-label="الترتيب" />
                        <Check label="ظاهرة" name="is_visible" defaultChecked={sm.is_visible} />
                      </div>
                      <Submit variant="outline">حفظ</Submit>
                    </ActionForm>
                    <ActionForm action={deleteStorySample} confirm="حذف الصورة نهائيًا؟">
                      <input type="hidden" name="id" value={sm.id} />
                      <Submit variant="ghost">حذف</Submit>
                    </ActionForm>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mb-4 text-[13px] text-faint">لا توجد صور بعد. الصفحة تعمل بدونها، لكن الزبون يقتنع أكثر حين يرى نماذج.</p>
            )}
            <ActionForm action={addStorySample} resetOnSuccess className="space-y-3 rounded-lg border border-dashed border-rule-strong p-3">
              <ImageUpload name="image_path" label="صورة جديدة" folder="hikayati/samples" />
              <Input label="وصف قصير" name="caption" maxLength={120} placeholder="مثال: غلاف قصة «علي في الفضاء»" />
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
