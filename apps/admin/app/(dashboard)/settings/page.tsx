import { ORDER_STATUS_LABELS, type OrderStatus, type StoreSettings } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ActionForm, Check, Input, Submit, Textarea } from '@/components/forms';
import { ImageUpload } from '@/components/ImageUpload';
import { Notice, PageHeader, Section } from '@/components/ui';
import { saveLegal, saveSettings } from './actions';

const CANCELLABLE: OrderStatus[] = ['pending_review', 'awaiting_customer_approval', 'confirmed'];

export default async function SettingsPage() {
  await requirePermPage('settings');
  const supabase = await createClient();
  const { data } = await supabase.from('store_settings').select('*').single();
  const s = data as StoreSettings;

  return (
    <>
      <PageHeader title="إعدادات المكتب" subtitle="تنعكس على التطبيق مباشرة: الاسم والشعار والألوان والتواصل وساعات العمل" />
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Section title="الهوية والتواصل">
          <ActionForm action={saveSettings} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="اسم المكتب" name="name" defaultValue={s.name} required />
              <Input label="الشعار النصي" name="slogan" defaultValue={s.slogan ?? ''} />
            </div>
            <ImageUpload name="logo_path" label="الشعار (PNG مربع بخلفية شفافة)" defaultPath={s.logo_path} folder="brand" />
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="label">اللون الأساسي</span>
                <span className="flex gap-2"><input type="color" defaultValue={s.primary_color} className="h-10 w-14 rounded border border-rule" aria-hidden tabIndex={-1} /><input name="primary_color" defaultValue={s.primary_color} className="field" dir="ltr" pattern="#[0-9A-Fa-f]{6}" /></span>
              </label>
              <label className="block">
                <span className="label">لون التمييز</span>
                <span className="flex gap-2"><input type="color" defaultValue={s.accent_color} className="h-10 w-14 rounded border border-rule" aria-hidden tabIndex={-1} /><input name="accent_color" defaultValue={s.accent_color} className="field" dir="ltr" pattern="#[0-9A-Fa-f]{6}" /></span>
              </label>
              <Input label="هاتف المكتب" name="phone" defaultValue={s.phone ?? ''} ltr />
              <Input label="واتساب" name="whatsapp" defaultValue={s.whatsapp ?? ''} placeholder="9647701234567" ltr />
            </div>
            <Input label="العنوان" name="address" defaultValue={s.address ?? ''} />
            <Input label="رابط الخريطة" name="map_url" defaultValue={s.map_url ?? ''} ltr />

            <fieldset className="rounded-lg border border-rule p-4">
              <legend className="px-1 text-[13px] font-medium">ساعات العمل</legend>
              <div className="space-y-2">
                {s.working_hours.map((d, i) => (
                  <div key={d.day} className="grid grid-cols-[90px_1fr_1fr_auto] items-center gap-2">
                    <span className="text-[14px]">{d.day}</span>
                    <input type="time" name={`open_${i}`} defaultValue={d.open ?? ''} className="field" dir="ltr" aria-label={`فتح ${d.day}`} />
                    <input type="time" name={`close_${i}`} defaultValue={d.close ?? ''} className="field" dir="ltr" aria-label={`إغلاق ${d.day}`} />
                    <Check label="مغلق" name={`closed_${i}`} defaultChecked={d.closed} />
                  </div>
                ))}
              </div>
            </fieldset>

            <fieldset className="rounded-lg border border-rule p-4">
              <legend className="px-1 text-[13px] font-medium">طرق دخول الزبائن في التطبيق</legend>
              <div className="flex flex-wrap gap-6">
                <Check label="رقم الهاتف (رمز SMS)" name="phone_login_enabled" defaultChecked={s.phone_login_enabled} />
                <Check label="البريد الإلكتروني وكلمة المرور" name="email_login_enabled" defaultChecked={s.email_login_enabled} />
              </div>
              <p className="mt-2 text-[12px] leading-6 text-muted">
                الطريقة المتوقفة تختفي من التطبيق ويُرفض إنشاء حسابات جديدة بها من الخادم. الحسابات الموجودة لا تُحذف.
                دخول البريد يحتاج في Supabase: قالب «Magic Link» و«Confirm signup» فيهما <bdi className="ltr">{'{{ .Token }}'}</bdi>، وخادم بريد SMTP خاص للإرسال للزبائن.
              </p>
            </fieldset>

            <fieldset className="rounded-lg border border-rule p-4">
              <legend className="px-1 text-[13px] font-medium">الطلبات والملفات</legend>
              <div className="flex flex-wrap gap-6">
                <Check label="الاستلام من المكتب" name="pickup_enabled" defaultChecked={s.pickup_enabled} />
                <Check label="التوصيل" name="delivery_enabled" defaultChecked={s.delivery_enabled} />
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-4">
                <Input label="حجم الملف (م.ب)" name="upload_max_mb" type="number" min={1} max={200} defaultValue={s.upload_max_mb} ltr />
                <Input label="ملفات لكل طلب" name="upload_max_files" type="number" min={1} max={50} defaultValue={s.upload_max_files} ltr />
                <Input label="حذف المهجورة بعد (ساعة)" name="abandoned_upload_hours" type="number" min={1} defaultValue={s.abandoned_upload_hours} ltr />
                <Input label="الاحتفاظ بعد الانتهاء (يوم)" name="file_retention_days" type="number" min={1} defaultValue={s.file_retention_days} ltr />
              </div>
              <p className="mt-2 text-[12px] text-muted">حد الحجم الفعلي للتخزين يُضبط أيضًا في Supabase (حاوية customer-files). اجعلهما متطابقين.</p>
              <div className="mt-3">
                <span className="label">الحالات التي يستطيع فيها الزبون الإلغاء بنفسه</span>
                <div className="flex flex-wrap gap-4">
                  {CANCELLABLE.map((st) => <Check key={st} label={ORDER_STATUS_LABELS[st]} name="cancellable" value={st} defaultChecked={s.customer_cancellable_statuses.includes(st)} />)}
                </div>
              </div>
            </fieldset>
            <Submit>حفظ الإعدادات</Submit>
          </ActionForm>
        </Section>

        <div className="space-y-6">
          <Section title="الشروط والخصوصية والاسترجاع">
            <p className="mb-3 text-[13px] text-muted">النسخة الحالية: <bdi className="ltr">{s.terms_version}</bdi></p>
            <ActionForm action={saveLegal} className="space-y-3">
              <Textarea label="الشروط والأحكام" name="terms_text" defaultValue={s.terms_text} rows={10} />
              <Textarea label="سياسة الخصوصية" name="privacy_text" defaultValue={s.privacy_text} rows={10} />
              <Textarea label="سياسة الاسترجاع" name="refund_text" defaultValue={s.refund_text} rows={10} />
              <p className="text-[12px] text-muted">تظهر في «حسابي» وصفحة إتمام الطلب في التطبيق، وعلى الموقع: <bdi className="ltr">/legal/refund</bdi></p>
              <Check label="تغيير جوهري: اطلب من الزبائن الموافقة من جديد" name="bump_version" />
              <Submit variant="outline">حفظ النصوص</Submit>
            </ActionForm>
          </Section>
          <Section title="رسائل التحقق SMS">
            <Notice>
              إعداد مزود الرسائل وقالب الرسالة ومدة صلاحية الرمز يتم في لوحة Supabase (Authentication → Providers → Phone) ولا تُعرض أسراره هنا. تحقق من التسليم برقم عراقي حقيقي بعد الإعداد.
            </Notice>
          </Section>
        </div>
      </div>
    </>
  );
}
