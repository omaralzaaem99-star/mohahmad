import Link from 'next/link';
import { formatIQD } from '@retaj/shared';
import { requireAdminPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ActionForm, Check, Input, Submit } from '@/components/forms';
import { Empty, Notice, PageHeader, Section } from '@/components/ui';
import { saveFreeDelivery } from '../actions';

export default async function ProDeliveryPage() {
  await requireAdminPage();
  const supabase = await createClient();
  const [{ data: s }, { data: zones }, { data: picked }] = await Promise.all([
    supabase.from('pro_settings').select('free_delivery_enabled, free_delivery_all_zones, free_delivery_min_iqd').single(),
    supabase.from('delivery_zones').select('id, governorate, area, fee_iqd, is_active').order('sort'),
    supabase.from('pro_free_delivery_zones').select('zone_id'),
  ]);
  if (!s) return <Empty title="تعذر تحميل الإعدادات" />;
  const chosen = new Set((picked ?? []).map((z) => z.zone_id as string));
  const active = (zones ?? []).filter((z) => z.is_active);

  return (
    <>
      <PageHeader
        title="التوصيل المجاني لمشتركي Pro"
        subtitle="يُطبق على مناطق التوصيل المدعومة فقط، ويُحسب الحد الأدنى بعد خصم المنتجات والخدمات."
        actions={<Link href="/pro/settings" className="btn-outline">إعدادات Pro</Link>}
      />
      <div className="mb-6">
        <Notice>
          إذا استوفى الطلب الشروط يظهر للزبون «التوصيل: مجاني مع Pro». وإن لم يستوفها يرى الأجرة الفعلية والشرط الناقص. المنطقة غير المدعومة لا تُعتبر مجانية أبدًا.
        </Notice>
      </div>
      <Section>
        <ActionForm action={saveFreeDelivery} className="max-w-2xl space-y-5">
          <Check label="تفعيل التوصيل المجاني للمشتركين" name="enabled" defaultChecked={s.free_delivery_enabled} />
          <fieldset>
            <legend className="label">المناطق</legend>
            <label className="flex min-h-10 items-center gap-2 text-[14px]">
              <input type="radio" name="zones_mode" value="all" defaultChecked={s.free_delivery_all_zones} className="accent-[var(--color-ink)]" />
              كل مناطق التوصيل المدعومة ({active.length})
            </label>
            <label className="flex min-h-10 items-center gap-2 text-[14px]">
              <input type="radio" name="zones_mode" value="selected" defaultChecked={!s.free_delivery_all_zones} className="accent-[var(--color-ink)]" />
              مناطق محددة فقط:
            </label>
            {zones?.length ? (
              <div className="mt-1 grid gap-x-4 ps-6 sm:grid-cols-2">
                {zones.map((z) => (
                  <label key={z.id} className={`flex min-h-10 items-center gap-2 text-[14px] ${z.is_active ? '' : 'text-faint'}`}>
                    <input type="checkbox" name="zones" value={z.id} defaultChecked={chosen.has(z.id)} className="size-4 accent-[var(--color-ink)]" />
                    {z.governorate} — {z.area} <span className="text-muted">({formatIQD(z.fee_iqd)})</span>
                    {!z.is_active ? <span className="text-[12px]">— غير مدعومة حاليًا</span> : null}
                  </label>
                ))}
              </div>
            ) : (
              <p className="text-[14px] text-muted">لا مناطق توصيل. أضفها من صفحة مناطق التوصيل.</p>
            )}
          </fieldset>
          <Input
            label="الحد الأدنى لقيمة الطلب بعد الخصم (د.ع)"
            name="min_iqd"
            type="number"
            min={0}
            step={250}
            defaultValue={s.free_delivery_min_iqd ?? ''}
            ltr
            hint="اتركه فارغًا ليُطبق التوصيل المجاني دون حد أدنى."
          />
          <Submit>حفظ الشروط</Submit>
        </ActionForm>
      </Section>
    </>
  );
}
