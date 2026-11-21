import type { DeliveryZone } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ActionForm, Check, Input, Submit } from '@/components/forms';
import { Notice, PageHeader, Pill, Section } from '@/components/ui';
import { saveZone } from '../catalog-actions';

export default async function DeliveryPage() {
  await requirePermPage('delivery');
  const supabase = await createClient();
  const { data } = await supabase.from('delivery_zones').select('*').order('governorate').order('sort');
  const zones = (data ?? []) as (DeliveryZone & { is_demo: boolean })[];

  return (
    <>
      <PageHeader title="مناطق التوصيل" subtitle="الأجرة تُحسب على الخادم من هذه القائمة عند تأكيد الطلب" />
      {zones.some((z) => z.is_demo) ? <div className="mb-4"><Notice tone="attention">المناطق المعلّمة «تجريبي» أمثلة. استبدلها بمناطقك الحقيقية.</Notice></div> : null}
      <Section className="mb-6">
        <div className="space-y-2">
          {zones.map((z) => (
            <ActionForm key={z.id} action={saveZone} className="grid items-end gap-2 rounded-lg border border-rule p-3 md:grid-cols-[1fr_1fr_120px_1fr_70px_auto]">
              <input type="hidden" name="id" value={z.id} />
              <Input label="المحافظة" name="governorate" defaultValue={z.governorate} />
              <Input label="المنطقة" name="area" defaultValue={z.area} />
              <Input label="الأجرة (د.ع)" name="fee_iqd" type="number" min={0} defaultValue={z.fee_iqd} ltr />
              <Input label="ملاحظة الوقت" name="eta_note" defaultValue={z.eta_note ?? ''} />
              <Input label="ترتيب" name="sort" type="number" defaultValue={z.sort} ltr />
              <div className="flex items-center gap-2"><Check label="مفعّلة" name="is_active" defaultChecked={z.is_active} /><Submit variant="outline">حفظ</Submit>{z.is_demo ? <Pill tone="attention">تجريبي</Pill> : null}</div>
            </ActionForm>
          ))}
        </div>
      </Section>
      <Section title="منطقة جديدة">
        <ActionForm action={saveZone} resetOnSuccess className="grid items-end gap-2 md:grid-cols-[1fr_1fr_120px_1fr_auto]">
          <input type="hidden" name="is_active" value="on" />
          <Input label="المحافظة" name="governorate" required />
          <Input label="المنطقة" name="area" required />
          <Input label="الأجرة (د.ع)" name="fee_iqd" type="number" min={0} required ltr />
          <Input label="ملاحظة الوقت" name="eta_note" placeholder="خلال يوم عمل" />
          <Submit>إضافة</Submit>
        </ActionForm>
      </Section>
    </>
  );
}
