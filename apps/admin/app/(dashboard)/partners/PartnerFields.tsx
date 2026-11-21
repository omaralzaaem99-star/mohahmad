import { PARTNER_KIND_LABELS, formatPhoneForDisplay, type PartnerKind } from '@retaj/shared';
import { Check, Input, Select, Textarea } from '@/components/forms';
import { ImageUpload } from '@/components/ImageUpload';
import { CommissionField } from './CommissionField';

export type PartnerRow = {
  id: string;
  name: string;
  kind: PartnerKind;
  logo_path: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  notes: string | null;
  commission_pct: number;
  is_active: boolean;
  sort: number;
  created_at: string;
};

const KIND_OPTIONS = (Object.entries(PARTNER_KIND_LABELS) as [PartnerKind, string][]).map(([value, label]) => ({ value, label }));

export function PartnerFields({ p, proPrice }: { p?: PartnerRow; proPrice: number }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <Input label="اسم الجهة" name="name" defaultValue={p?.name} required maxLength={120} />
        <Select label="النوع" name="kind" defaultValue={p?.kind ?? 'school'} options={KIND_OPTIONS} />
      </div>
      <div className="grid gap-3 sm:grid-cols-[1.4fr_0.8fr_1fr]">
        <CommissionField defaultValue={p ? Number(p.commission_pct) : 10} price={proPrice} />
        <Input label="ترتيب الظهور" name="sort" type="number" defaultValue={p?.sort ?? 0} ltr />
        <div className="flex items-end"><Check label="الجهة فعالة (تظهر للزبائن)" name="is_active" defaultChecked={p?.is_active ?? true} /></div>
      </div>
      <fieldset className="grid gap-3 rounded-lg border border-rule p-4 sm:grid-cols-3">
        <legend className="px-1 text-[14px] font-semibold">المسؤول والتواصل (لا يظهر للزبائن)</legend>
        <Input label="اسم المسؤول" name="contact_name" defaultValue={p?.contact_name ?? ''} maxLength={80} />
        <Input label="هاتف المسؤول" name="contact_phone" defaultValue={p?.contact_phone ? formatPhoneForDisplay(p.contact_phone) : ''} ltr />
        <Input label="بريد المسؤول" name="contact_email" type="email" defaultValue={p?.contact_email ?? ''} ltr />
      </fieldset>
      <ImageUpload name="logo_path" label="الشعار (اختياري)" defaultPath={p?.logo_path} folder="partners" />
      <Textarea label="ملاحظات داخلية" name="notes" defaultValue={p?.notes ?? ''} maxLength={1000} />
    </div>
  );
}
