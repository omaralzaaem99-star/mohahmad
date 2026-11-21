import Link from 'next/link';
import { formatDate, formatIQD, formatProDuration, proLine } from '@retaj/shared';
import { requireAdminPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ActionForm, Check, Input, Submit, Textarea } from '@/components/forms';
import { Empty, Notice, PageHeader, Pill, Section } from '@/components/ui';
import { addProRule, deleteProRule, saveProSettings } from '../actions';

type Rule = {
  id: string;
  target_type: 'category' | 'product' | 'service' | 'print';
  category_id: string | null;
  product_id: string | null;
  service_id: string | null;
  mode: 'include' | 'exclude';
  discount_pct: number | null;
};

export default async function ProSettingsPage() {
  await requireAdminPage();
  const supabase = await createClient();
  const [{ data: s }, { data: rules }, { data: cats }, { data: products }, { data: services }, { data: versions }] = await Promise.all([
    supabase.from('pro_settings').select('*').single(),
    supabase.from('pro_discount_rules').select('*').order('created_at'),
    supabase.from('categories').select('id, name, kind').order('sort'),
    supabase.from('products').select('id, name, category_id, price_iqd, pricing_mode').is('archived_at', null).order('name'),
    supabase.from('services').select('id, name, category_id, base_price_iqd, pricing_mode').is('archived_at', null).order('name'),
    supabase.from('pro_plan_versions').select('id, version, price_iqd, duration_days, created_at').order('version', { ascending: false }).limit(5),
  ]);
  if (!s) return <Empty title="تعذر تحميل إعدادات Pro" body="تأكد من تطبيق migration الاشتراكات على قاعدة البيانات." />;

  const catName = new Map((cats ?? []).map((c) => [c.id, c.name as string]));
  const nameOf = (r: Rule) =>
    r.target_type === 'print'
      ? 'طباعة الملفات'
      : r.target_type === 'category'
        ? `قسم: ${catName.get(r.category_id!) ?? '—'}`
        : r.target_type === 'product'
          ? `منتج: ${(products ?? []).find((p) => p.id === r.product_id)?.name ?? 'مؤرشف'}`
          : `خدمة: ${(services ?? []).find((x) => x.id === r.service_id)?.name ?? 'مؤرشفة'}`;
  const list = (rules ?? []) as Rule[];
  const example = proLine(10000, 1, s.default_discount_pct);

  return (
    <>
      <PageHeader
        title="إعدادات Pro والخصومات"
        subtitle="السعر والمدة والمزايا ونسب الخصم. كل تغيير يسري على طلبات الاشتراك الجديدة والتجديدات؛ المشترك الحالي يحتفظ بما وافق عليه حتى نهاية مدته."
        actions={<Link href="/pro/delivery" className="btn-outline">شروط التوصيل المجاني</Link>}
      />
      <div className="mb-6">
        {s.accepting_requests ? (
          <Notice tone="success">استقبال الاشتراكات مفعّل: الزبائن يرون سعر Pro بجانب السعر العادي ويستطيعون طلب الاشتراك.</Notice>
        ) : (
          <Notice tone="attention">استقبال الاشتراكات متوقف: لا يظهر سعر Pro لغير المشتركين ولا يمكن طلب اشتراك أو تجديد. المشتركون الحاليون يحتفظون بمزاياهم.</Notice>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
        <Section title="العرض والسعر والخصم">
          <ActionForm action={saveProSettings} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <Input label="اسم الاشتراك" name="title" defaultValue={s.title} required maxLength={60} />
              <Input label="السعر (د.ع)" name="price_iqd" type="number" min={0} step={250} defaultValue={s.price_iqd} required ltr />
              <Input label="المدة (يوم)" name="duration_days" type="number" min={1} max={3650} defaultValue={s.duration_days} required ltr hint={`حاليًا: ${formatProDuration(s.duration_days)}`} />
            </div>
            <Textarea label="وصف الاشتراك" name="description" defaultValue={s.description} maxLength={1000} />
            <Textarea label="المزايا (ميزة في كل سطر)" name="benefits" defaultValue={(s.benefits ?? []).join('\n')} rows={4} />
            <Textarea label="شروط الاستفادة (تظهر للزبون قبل الاشتراك)" name="terms_note" defaultValue={s.terms_note ?? ''} maxLength={1500} />
            <fieldset className="space-y-3 rounded-lg border border-rule p-4">
              <legend className="px-1 text-[14px] font-semibold">الخصم</legend>
              <Input
                label="نسبة الخصم الافتراضية (%)"
                name="default_discount_pct"
                type="number"
                min={0}
                max={100}
                defaultValue={s.default_discount_pct}
                required
                ltr
                hint={`مثال: سعر عادي ${formatIQD(example.regular)} ← سعر Pro ${formatIQD(example.pro)}. يُقرَّب خصم الوحدة لأسفل إلى دينار كامل.`}
              />
              <div>
                <span className="label">نطاق الشمول</span>
                <label className="flex min-h-10 items-center gap-2 text-[14px]">
                  <input type="radio" name="discount_scope" value="all" defaultChecked={s.discount_scope === 'all'} className="accent-[var(--color-ink)]" />
                  كل الخدمات والمنتجات مشمولة، ما عدا المستثناة أدناه
                </label>
                <label className="flex min-h-10 items-center gap-2 text-[14px]">
                  <input type="radio" name="discount_scope" value="selected" defaultChecked={s.discount_scope === 'selected'} className="accent-[var(--color-ink)]" />
                  المشمولة صراحة أدناه فقط
                </label>
              </div>
              <Check label="تطبيق خصم Pro على السعر الذي يحدده الموظف بعد المراجعة (عروض الأسعار)" name="quote_discount" defaultChecked={s.quote_discount} />
              <p className="text-[12px] text-muted">
                لا توجد عروض خصم أخرى في النظام حاليًا، فخصم Pro لا يُجمع مع غيره. سعر الموظف في عرض السعر يُكتب بالسعر العادي، والخادم يطبق خصم Pro عليه حسب هذا الخيار.
              </p>
            </fieldset>
            <Check label="استقبال طلبات اشتراك وتجديد جديدة" name="accepting_requests" defaultChecked={s.accepting_requests} />
            <Submit>حفظ الإعدادات</Submit>
          </ActionForm>
        </Section>

        <div className="space-y-6">
          <Section title="قواعد الخصم: المشمول والمستثنى والنسب الخاصة">
            <p className="mb-3 text-[13px] text-muted">
              الأولوية: قاعدة المنتج أو الخدمة، ثم قاعدة القسم، ثم نطاق الشمول. النسبة الخاصة تتجاوز النسبة الافتراضية.
            </p>
            {list.length ? (
              <ul className="mb-4 divide-y divide-rule">
                {list.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-[14px]">
                    <span className="min-w-0 flex-1">{nameOf(r)}</span>
                    {r.mode === 'exclude' ? (
                      <Pill tone="danger">مستثنى</Pill>
                    ) : (
                      <Pill tone="success">{r.discount_pct != null ? `خصم ${r.discount_pct}%` : `مشمول (${s.default_discount_pct}%)`}</Pill>
                    )}
                    <ActionForm action={deleteProRule}>
                      <input type="hidden" name="id" value={r.id} />
                      <button className="text-[13px] text-danger">حذف</button>
                    </ActionForm>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mb-4 text-[14px] text-muted">لا قواعد بعد: {s.discount_scope === 'all' ? `كل شيء مشمول بخصم ${s.default_discount_pct}%.` : 'لا شيء مشمول حتى تضيف قاعدة.'}</p>
            )}
            <ActionForm action={addProRule} resetOnSuccess className="space-y-3 rounded-lg border border-rule p-4">
              <label className="block">
                <span className="label">العنصر</span>
                <select name="target" required className="field" defaultValue="">
                  <option value="" disabled>اختر…</option>
                  <option value="print">طباعة الملفات</option>
                  <optgroup label="الأقسام">
                    {(cats ?? []).map((c) => <option key={c.id} value={`category:${c.id}`}>{c.name}</option>)}
                  </optgroup>
                  <optgroup label="الخدمات">
                    {(services ?? []).map((x) => (
                      <option key={x.id} value={`service:${x.id}`}>
                        {x.name} — {x.pricing_mode === 'quote' ? 'بعد المراجعة' : formatIQD(x.base_price_iqd)}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="المنتجات">
                    {(products ?? []).map((p) => (
                      <option key={p.id} value={`product:${p.id}`}>
                        {p.name} — {p.pricing_mode === 'quote' ? 'بعد المراجعة' : formatIQD(p.price_iqd)}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="label">القاعدة</span>
                  <select name="mode" className="field" defaultValue="include">
                    <option value="include">مشمول بالخصم</option>
                    <option value="exclude">مستثنى من الخصم</option>
                  </select>
                </label>
                <Input label="نسبة خاصة (%) — اختياري" name="discount_pct" type="number" min={1} max={100} ltr hint="فارغ = النسبة الافتراضية. تُتجاهل مع الاستثناء." />
              </div>
              <Submit variant="outline">إضافة القاعدة</Submit>
            </ActionForm>
          </Section>

          <Section title="إصدارات الشروط">
            <p className="mb-3 text-[13px] text-muted">يُنشأ إصدار جديد تلقائيًا عند أول طلب اشتراك بعد أي تغيير. كل عملية تحتفظ بإصدارها.</p>
            {versions?.length ? (
              <ul className="space-y-1 text-[14px]">
                {versions.map((v) => (
                  <li key={v.id} className="flex justify-between gap-3">
                    <span>الإصدار {v.version} — {formatIQD(v.price_iqd)} / {formatProDuration(v.duration_days)}</span>
                    <span className="text-muted">{formatDate(v.created_at)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-muted">لا إصدارات بعد. يُنشأ الأول مع أول طلب اشتراك.</p>
            )}
          </Section>
        </div>
      </div>
    </>
  );
}
