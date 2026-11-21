import { PRINT_LABELS, formatIQD, type PrintPriceRule } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ActionForm, Check, Input, Select, Submit } from '@/components/forms';
import { Notice, PageHeader, Pill, Section } from '@/components/ui';
import { deleteDemoPrintRules, deletePrintRule, savePrintRule } from '../catalog-actions';

export default async function PricingPage() {
  await requirePermPage('pricing');
  const supabase = await createClient();
  const { data } = await supabase.from('printing_price_rules').select('*').order('rule_type').order('sort');
  const rules = (data ?? []) as (PrintPriceRule & { is_demo: boolean })[];
  const print = rules.filter((r) => r.rule_type === 'print');
  const finishing = rules.filter((r) => r.rule_type === 'finishing');
  const demoCount = rules.filter((r) => r.is_demo).length;
  const hasDemo = demoCount > 0;

  return (
    <>
      <PageHeader title="تسعير الطباعة" subtitle="التطبيق يعرض فقط التركيبات المفعّلة هنا (مثلًا A3 لا يظهر حتى تضيف له سعرًا). الحذف نهائي، والإلغاء المؤقت بإزالة «مفعّل»." />
      <div className="mb-6 space-y-3">
        {hasDemo ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-gold/40 bg-gold-soft px-4 py-3 text-[14px]">
            <p className="min-w-0 flex-1">
              {demoCount} من الأسعار تجريبية (معلّمة «تجريبي»). عدّل كل سعر وسيُزال عنه الوسم، أو احذفها كلها وأضف أسعارك الحقيقية. كل سعر له أيضًا زر «حذف» بجانبه.
            </p>
            <ActionForm
              action={deleteDemoPrintRules}
              confirm={`حذف كل الأسعار التجريبية (${demoCount})؟${demoCount === rules.length ? ' هذا يحذف كل أسعار الطباعة والتجليد، فيتوقف طلب الطباعة في التطبيق حتى تضيف سعرًا واحدًا على الأقل.' : ''}`}
            >
              <Submit variant="danger">حذف كل التجريبية ({demoCount})</Submit>
            </ActionForm>
          </div>
        ) : null}
        <Notice>
          <strong>كيف يُحسب السعر:</strong> «لكل صفحة» = عدد الصفحات المطبوعة (كل وجه صفحة) × النسخ × السعر. «لكل ورقة» = عدد الأوراق (الوجهان على ورقة واحدة) × النسخ × السعر. ثم يُطبق الحد الأدنى إن وُجد. التشطيب «لكل نسخة» يتكرر مع النسخ، و«مرة واحدة» يُحسب مرة للملف. ملفات Word تُسعّر بعرض سعر لأن عدد صفحاتها لا يُعرف بدقة دون تحويل.
        </Notice>
      </div>

      <Section title="أسعار الطباعة" className="mb-6">
        <div className="space-y-2">
          {print.map((r) => (
            <div key={r.id} className="flex flex-wrap items-end gap-2 rounded-lg border border-rule p-3">
            <ActionForm action={savePrintRule} className="grid flex-1 items-end gap-2 md:grid-cols-[80px_110px_100px_100px_1fr_120px_110px_100px_auto]">
              <input type="hidden" name="id" value={r.id} />
              <input type="hidden" name="rule_type" value="print" />
              <Select label="المقاس" name="paper_size" defaultValue={r.paper_size!} options={[{ value: 'A4', label: 'A4' }, { value: 'A3', label: 'A3' }]} />
              <Select label="اللون" name="color_mode" defaultValue={r.color_mode!} options={[{ value: 'bw', label: PRINT_LABELS.color_mode.bw }, { value: 'color', label: PRINT_LABELS.color_mode.color }]} />
              <Select label="الأوجه" name="sides" defaultValue={r.sides!} options={[{ value: 'single', label: 'وجه' }, { value: 'double', label: 'وجهين' }]} />
              <Input label="رمز الورق" name="paper_type" defaultValue={r.paper_type!} ltr />
              <Input label="اسم الورق" name="paper_type_label" defaultValue={r.paper_type_label ?? ''} />
              <Select label="الأساس" name="basis" defaultValue={r.basis} options={[{ value: 'per_page', label: 'لكل صفحة' }, { value: 'per_sheet', label: 'لكل ورقة' }]} />
              <Input label="السعر" name="unit_price_iqd" type="number" min={0} defaultValue={r.unit_price_iqd} ltr />
              <Input label="حد أدنى" name="min_charge_iqd" type="number" min={0} defaultValue={r.min_charge_iqd} ltr />
              <div className="flex items-center gap-2">
                <input type="hidden" name="sort" value={r.sort} />
                <Check label="مفعّل" name="is_active" defaultChecked={r.is_active} />
                <Submit variant="outline">حفظ</Submit>
                {r.is_demo ? <Pill tone="attention">تجريبي</Pill> : null}
              </div>
            </ActionForm>
            <ActionForm action={deletePrintRule} confirm={`حذف سعر ${r.paper_size} ${r.color_mode === 'color' ? 'ملون' : 'أبيض وأسود'} ${r.sides === 'double' ? 'وجهين' : 'وجه'} (${r.paper_type_label ?? r.paper_type})؟ يختفي هذا الخيار من التطبيق.`}>
              <input type="hidden" name="id" value={r.id} />
              <Submit variant="ghost">حذف</Submit>
            </ActionForm>
            </div>
          ))}
          {!print.length ? <p className="text-[14px] text-muted">لا أسعار طباعة. أضف سعرًا واحدًا على الأقل ليعمل رفع الملفات للطباعة في التطبيق.</p> : null}
        </div>
        <h3 className="mb-2 mt-6 text-[15px] font-semibold">إضافة سعر طباعة</h3>
        <ActionForm action={savePrintRule} resetOnSuccess className="grid items-end gap-2 rounded-lg bg-paper p-3 md:grid-cols-[80px_110px_100px_100px_1fr_120px_110px_100px_auto]">
          <input type="hidden" name="rule_type" value="print" />
          <input type="hidden" name="is_active" value="on" />
          <Select label="المقاس" name="paper_size" options={[{ value: 'A4', label: 'A4' }, { value: 'A3', label: 'A3' }]} />
          <Select label="اللون" name="color_mode" options={[{ value: 'bw', label: PRINT_LABELS.color_mode.bw }, { value: 'color', label: PRINT_LABELS.color_mode.color }]} />
          <Select label="الأوجه" name="sides" options={[{ value: 'single', label: 'وجه' }, { value: 'double', label: 'وجهين' }]} />
          <Input label="رمز الورق" name="paper_type" placeholder="normal" ltr required />
          <Input label="اسم الورق" name="paper_type_label" placeholder="ورق عادي 80 غرام" required />
          <Select label="الأساس" name="basis" options={[{ value: 'per_page', label: 'لكل صفحة' }, { value: 'per_sheet', label: 'لكل ورقة' }]} />
          <Input label="السعر" name="unit_price_iqd" type="number" min={0} required ltr />
          <Input label="حد أدنى" name="min_charge_iqd" type="number" min={0} defaultValue={0} ltr />
          <Submit>إضافة</Submit>
        </ActionForm>
      </Section>

      <Section title="التجليد والتغليف">
        <div className="space-y-2">
          {finishing.map((r) => (
            <div key={r.id} className="flex flex-wrap items-end gap-2 rounded-lg border border-rule p-3">
              <ActionForm action={savePrintRule} className="grid flex-1 items-end gap-2 md:grid-cols-[120px_1fr_140px_120px_auto]">
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="rule_type" value="finishing" />
                <input type="hidden" name="sort" value={r.sort} />
                <Input label="الرمز" name="code" defaultValue={r.code!} ltr />
                <Input label="الاسم" name="label" defaultValue={r.label ?? ''} />
                <Select label="يُحسب" name="basis" defaultValue={r.basis} options={[{ value: 'per_copy', label: 'لكل نسخة' }, { value: 'per_order', label: 'مرة للملف' }]} />
                <Input label="السعر" name="unit_price_iqd" type="number" min={0} defaultValue={r.unit_price_iqd} ltr />
                <div className="flex items-center gap-2"><Check label="مفعّل" name="is_active" defaultChecked={r.is_active} /><Submit variant="outline">حفظ</Submit>{r.is_demo ? <Pill tone="attention">تجريبي</Pill> : null}</div>
              </ActionForm>
              <ActionForm action={deletePrintRule} confirm={`حذف «${r.label ?? r.code}»؟ يختفي هذا الخيار من التطبيق.`}>
                <input type="hidden" name="id" value={r.id} />
                <Submit variant="ghost">حذف</Submit>
              </ActionForm>
            </div>
          ))}
        </div>
        <ActionForm action={savePrintRule} resetOnSuccess className="mt-4 grid items-end gap-2 rounded-lg bg-paper p-3 md:grid-cols-[120px_1fr_140px_120px_auto]">
          <input type="hidden" name="rule_type" value="finishing" />
          <input type="hidden" name="is_active" value="on" />
          <Input label="الرمز" name="code" placeholder="spiral" ltr required />
          <Input label="الاسم" name="label" placeholder="تجليد حلزوني" required />
          <Select label="يُحسب" name="basis" options={[{ value: 'per_copy', label: 'لكل نسخة' }, { value: 'per_order', label: 'مرة للملف' }]} />
          <Input label="السعر" name="unit_price_iqd" type="number" min={0} required ltr />
          <Submit>إضافة</Submit>
        </ActionForm>
        <p className="mt-3 text-[12px] text-faint">مثال: نسختان من ملف بتجليد حلزوني {formatIQD(1500)} للنسخة = {formatIQD(3000)}.</p>
      </Section>
    </>
  );
}
