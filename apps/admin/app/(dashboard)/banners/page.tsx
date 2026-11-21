import type { Banner } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ActionForm, Check, Input, Select, Submit } from '@/components/forms';
import { ImageUpload } from '@/components/ImageUpload';
import { PageHeader, Pill, Section } from '@/components/ui';
import { deleteBanner, saveBanner } from '../catalog-actions';

const LINKS = [
  { value: 'none', label: 'بدون رابط' },
  { value: 'print', label: 'شاشة الطباعة' },
  { value: 'category', label: 'قسم (slug)' },
  { value: 'product', label: 'منتج (معرّف)' },
  { value: 'url', label: 'رابط خارجي https' },
];

type B = Banner & { starts_at: string | null; ends_at: string | null; is_demo: boolean };

export default async function BannersPage() {
  await requirePermPage('content');
  const supabase = await createClient();
  const { data } = await supabase.from('banners').select('*').order('sort');
  const banners = (data ?? []) as B[];
  return (
    <>
      <PageHeader title="البانرات والعروض" subtitle="تظهر في أعلى الرئيسية بالترتيب، وخلال الفترة المحددة فقط" />
      <div className="grid gap-6 lg:grid-cols-2">
        {banners.map((b) => (
          <Section key={b.id} title={b.title} actions={b.is_demo ? <Pill tone="attention">تجريبي</Pill> : null}>
            <BannerForm b={b} />
            <ActionForm action={deleteBanner} confirm="حذف البانر؟" className="mt-2">
              <input type="hidden" name="id" value={b.id} />
              <Submit variant="ghost">حذف</Submit>
            </ActionForm>
          </Section>
        ))}
        <Section title="بانر جديد">
          <BannerForm />
        </Section>
      </div>
    </>
  );
}

function BannerForm({ b }: { b?: B }) {
  const d = (iso: string | null | undefined) => (iso ? new Date(new Date(iso).getTime() + 3 * 3600_000).toISOString().slice(0, 10) : '');
  return (
    <ActionForm action={saveBanner} resetOnSuccess={!b} className="space-y-3">
      <input type="hidden" name="id" value={b?.id ?? ''} />
      <Input label="العنوان" name="title" defaultValue={b?.title} required maxLength={80} />
      <Input label="سطر فرعي" name="subtitle" defaultValue={b?.subtitle ?? ''} maxLength={140} />
      <ImageUpload name="image_path" label="صورة (اختيارية)" defaultPath={b?.image_path} folder="banners" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label="عند الضغط" name="link_type" defaultValue={b?.link_type ?? 'none'} options={LINKS} />
        <Input label="قيمة الرابط" name="link_value" defaultValue={b?.link_value ?? ''} ltr />
        <Input label="يبدأ" name="starts_at" type="date" defaultValue={d(b?.starts_at)} ltr />
        <Input label="ينتهي" name="ends_at" type="date" defaultValue={d(b?.ends_at)} ltr />
        <Input label="الترتيب" name="sort" type="number" defaultValue={b?.sort ?? 0} ltr />
      </div>
      <Check label="مفعّل" name="is_active" defaultChecked={b?.is_active ?? true} />
      <div><Submit variant={b ? 'outline' : 'primary'}>{b ? 'حفظ' : 'إضافة'}</Submit></div>
    </ActionForm>
  );
}
