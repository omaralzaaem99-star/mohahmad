import { formatIQD, type Category, type Service, type ServiceOption } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ActionForm, Check, Input, Select, Submit, Textarea } from '@/components/forms';
import { PageHeader, Pill, Section } from '@/components/ui';
import { archiveService, deleteServiceOption, saveCategory, saveService, saveServiceOption } from '../catalog-actions';

export default async function CatalogPage() {
  await requirePermPage('catalog');
  const supabase = await createClient();
  const [{ data: cats }, { data: services }] = await Promise.all([
    supabase.from('categories').select('*').order('sort'),
    supabase.from('services').select('*, service_options(*)').is('archived_at', null).order('sort'),
  ]);
  const serviceCats = (cats ?? []).filter((c: Category) => c.kind === 'reports' || c.kind === 'photos');

  return (
    <>
      <PageHeader title="الأقسام والخدمات" subtitle="ترتيب الأقسام وإظهارها، وخدمات التقارير وصور المعاملات وخياراتها" />
      <Section title="الأقسام الستة" className="mb-6">
        <div className="grid gap-3 md:grid-cols-2">
          {(cats ?? []).map((c: Category) => (
            <ActionForm key={c.id} action={saveCategory} className="rounded-lg border border-rule p-3">
              <input type="hidden" name="id" value={c.id} />
              <div className="grid gap-2 sm:grid-cols-[1fr_80px_100px]">
                <Input label="الاسم" name="name" defaultValue={c.name} />
                <Input label="الترتيب" name="sort" type="number" defaultValue={c.sort} ltr />
                <Input label="لون الورق" name="tint" defaultValue={c.tint ?? ''} ltr />
              </div>
              <Input label="الوصف" name="description" defaultValue={c.description ?? ''} />
              <div className="mt-2 flex items-center justify-between">
                <Check label="ظاهر" name="is_visible" defaultChecked={c.is_visible} />
                <Submit variant="outline">حفظ</Submit>
              </div>
            </ActionForm>
          ))}
        </div>
      </Section>

      <div className="space-y-6">
        {(services ?? []).map((s: Service & { service_options: ServiceOption[] }) => (
          <Section key={s.id} title={s.name} actions={<>{(s as Service & { is_demo?: boolean }).is_demo ? <Pill tone="attention">تجريبي</Pill> : null}{s.is_visible ? <Pill tone="success">ظاهرة</Pill> : <Pill>مخفية</Pill>}</>}>
            <ServiceForm service={s} cats={serviceCats} />
            <div className="mt-4 border-t border-rule pt-4">
              <p className="label">الخيارات</p>
              <ul className="mb-3 flex flex-wrap gap-2">
                {[...s.service_options].sort((a, b) => a.group_key.localeCompare(b.group_key) || a.sort - b.sort).map((o) => (
                  <li key={o.id} className="flex items-center gap-2 rounded-full border border-rule bg-paper px-3 py-1 text-[13px]">
                    <span className="text-muted">{o.group_label}:</span> {o.label}
                    {o.price_delta_iqd ? <span className="text-muted">+{formatIQD(o.price_delta_iqd)}</span> : null}
                    {o.is_default ? <span className="text-ink">افتراضي</span> : null}
                    <ActionForm action={deleteServiceOption}>
                      <input type="hidden" name="id" value={o.id} />
                      <button className="text-danger" aria-label={`حذف ${o.label}`}>×</button>
                    </ActionForm>
                  </li>
                ))}
              </ul>
              <ActionForm action={saveServiceOption} resetOnSuccess className="grid gap-2 sm:grid-cols-[100px_1fr_1fr_110px_auto] sm:items-end">
                <input type="hidden" name="service_id" value={s.id} />
                <Input label="رمز المجموعة" name="group_key" placeholder="size" ltr required />
                <Input label="اسم المجموعة" name="group_label" placeholder="المقاس" required />
                <Input label="الخيار" name="label" placeholder="10×15 سم" required />
                <Input label="فرق السعر" name="price_delta_iqd" type="number" defaultValue={0} ltr />
                <div className="flex items-center gap-2"><Check label="افتراضي" name="is_default" /><Submit variant="outline">إضافة</Submit></div>
              </ActionForm>
            </div>
            <ActionForm action={archiveService} confirm="أرشفة الخدمة؟ تختفي من التطبيق وتبقى في الطلبات السابقة." className="mt-4">
              <input type="hidden" name="id" value={s.id} />
              <Submit variant="ghost">أرشفة الخدمة</Submit>
            </ActionForm>
          </Section>
        ))}
        <Section title="خدمة جديدة">
          <ServiceForm cats={serviceCats} />
        </Section>
      </div>
    </>
  );
}

function ServiceForm({ service, cats }: { service?: Service; cats: Category[] }) {
  return (
    <ActionForm action={saveService} resetOnSuccess={!service} className="space-y-3">
      <input type="hidden" name="id" value={service?.id ?? ''} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Select label="القسم" name="category_id" defaultValue={service?.category_id} options={cats.map((c) => ({ value: c.id, label: c.name }))} />
        <Input label="الاسم" name="name" defaultValue={service?.name} required />
        <Select label="التسعير" name="pricing_mode" defaultValue={service?.pricing_mode ?? 'quote'} options={[{ value: 'fixed', label: 'سعر ثابت' }, { value: 'quote', label: 'عرض سعر' }]} />
        <Input label="السعر الأساسي (د.ع)" name="base_price_iqd" type="number" min={0} defaultValue={service?.base_price_iqd ?? ''} ltr />
        <Input label="أقصى عدد" name="max_quantity" type="number" min={1} defaultValue={service?.max_quantity ?? 100} ltr />
        <Input label="الترتيب" name="sort" type="number" defaultValue={service?.sort ?? 0} ltr />
      </div>
      <Textarea label="الوصف" name="description" defaultValue={service?.description ?? ''} />
      <Input label="ملاحظة الحضور" name="visit_note" defaultValue={service?.visit_note ?? ''} placeholder="مثال: تحتاج الحضور للتصوير" />
      <div className="flex flex-wrap gap-x-6">
        <Check label="تستدعي حضور الزبون" name="requires_visit" defaultChecked={service?.requires_visit} />
        <Check label="الملف مطلوب" name="requires_file" defaultChecked={service?.requires_file} />
        <Check label="يسمح بإرفاق ملفات" name="allows_files" defaultChecked={service?.allows_files ?? true} />
        <Check label="يطلب عنوانًا" name="needs_title" defaultChecked={service?.needs_title} />
        <Check label="يطلب موعدًا" name="needs_due_date" defaultChecked={service?.needs_due_date} />
        <Check label="ظاهرة" name="is_visible" defaultChecked={service?.is_visible ?? true} />
      </div>
      <Submit variant={service ? 'outline' : 'primary'}>{service ? 'حفظ الخدمة' : 'إضافة الخدمة'}</Submit>
    </ActionForm>
  );
}
