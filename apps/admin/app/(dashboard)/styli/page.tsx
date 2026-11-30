import { formatDateTime } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ActionForm, Check, Input, Select, Submit } from '@/components/forms';
import { Empty, Notice, PageHeader, Pill, Section } from '@/components/ui';
import { addStyliTester, removeStyliTester, saveStyliSettings, testStyli } from './actions';

type Settings = {
  access: 'off' | 'testers' | 'pro' | 'all';
  access_ios: 'off' | 'testers' | 'all';
  ai_model: string;
  min_items: number;
  min_tops: number;
  min_bottoms: number;
  min_shoes: number;
  max_items: number;
  daily_uploads: number;
  daily_outfits: number;
  daily_budget: number;
  notify_enabled: boolean;
  notify_time: string;
  active_days: number;
  price_in_per_m: number | null;
  price_out_per_m: number | null;
  look_enabled: boolean;
  look_model: string;
  look_quality: 'low' | 'medium' | 'high';
  look_per_user: number;
  look_daily_cap: number;
  look_price: number | null;
  updated_at: string;
};
type Usage = { kind: string; calls: number; failed: number; input_tokens: number; output_tokens: number };
type Tester = { user_id: string; name: string | null; phone: string | null; email: string | null; added_at: string };
type Overview = {
  settings: Settings;
  users: number;
  ready_users: number;
  items: number;
  rejected: number;
  outfits_today: number;
  calls_today: number;
  pro_active?: number;
  looks_today?: number;
  looks_failed_today?: number;
  looks_pending?: number;
  usage: Usage[];
  testers: Tester[];
};

const ACCESS = [
  { value: 'off', label: 'متوقف — مخفي عن الجميع' },
  { value: 'testers', label: 'المختبرون فقط' },
  { value: 'pro', label: 'مشتركو Pro (والمختبرون)' },
  { value: 'all', label: 'كل الزبائن المسجلين' },
];
const ACCESS_IOS = ACCESS.filter((a) => a.value !== 'pro');
const KIND_LABEL: Record<string, string> = {
  tag: 'تصنيف صور القطع',
  outfit: 'تنسيقات يطلبها الطالب',
  daily: 'تنسيقة الصباح',
  look: 'صور التنسيقات (شخصية مجسمة)',
  ping: 'اختبار الاتصال',
};
const LOOK_QUALITY = [
  { value: 'low', label: 'منخفضة — الأرخص' },
  { value: 'medium', label: 'متوسطة — موازنة' },
  { value: 'high', label: 'عالية — الأغلى' },
];
const n = (v: number) => v.toLocaleString('ar-IQ');

export default async function StyliPage() {
  await requirePermPage('settings');
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_styli_overview');
  if (error || !data) {
    return (
      <>
        <PageHeader title="ستايلي" />
        <Notice tone="danger">تعذر تحميل إعدادات ستايلي. حدّث الصفحة.</Notice>
      </>
    );
  }
  const o = data as Overview;
  const s = o.settings;
  const priced = (s.price_in_per_m != null && s.price_out_per_m != null) || s.look_price != null;
  // الصور تنحسب بسعر الصورة الواحدة (الناجحة)، والباقي بسعر الرموز
  const cost = (u: Usage) =>
    u.kind === 'look'
      ? (u.calls - u.failed) * Number(s.look_price ?? 0)
      : (u.input_tokens / 1e6) * Number(s.price_in_per_m ?? 0) + (u.output_tokens / 1e6) * Number(s.price_out_per_m ?? 0);
  const totalCost = o.usage.reduce((a, u) => a + cost(u), 0);

  const stats = [
    { label: 'فتحوا القسم', value: o.users },
    { label: 'خزانتهم جاهزة للتنسيق', value: o.ready_users },
    { label: 'قطع في الخزائن', value: o.items },
    { label: 'تنسيقات اليوم', value: o.outfits_today },
    { label: 'طلبات الذكاء الاصطناعي اليوم', value: o.calls_today, hint: `من سقف ${n(s.daily_budget)}` },
    { label: 'صور مرفوضة', value: o.rejected, hint: 'فيها شخص أو ليست ملابس، وتُحذف فورًا' },
    {
      label: 'صور التنسيقات اليوم',
      value: o.looks_today ?? 0,
      hint: s.look_enabled
        ? `من سقف ${n(s.look_daily_cap)}${o.looks_pending ? ` · ${n(o.looks_pending)} تتجهز` : ''}${o.looks_failed_today ? ` · ${n(o.looks_failed_today)} ما انرسمت` : ''}`
        : 'متوقفة',
    },
  ];

  return (
    <>
      <PageHeader title="ستايلي" subtitle="الطالب يرفع صور ملابسه، والذكاء الاصطناعي يقترح عليه تنسيقة كل يوم من قطعه نفسها" />

      <div className="mb-4 space-y-2">
        {s.access === 'off' ? (
          <Notice tone="attention">أندرويد والموقع: ستايلي متوقف ومخفي.</Notice>
        ) : s.access === 'testers' ? (
          <Notice tone="info">{`أندرويد والموقع: ستايلي مفتوح للمختبرين فقط (${n(o.testers.length)} حساب). باقي الزبائن ما يشوفونه.`}</Notice>
        ) : s.access === 'pro' ? (
          <Notice tone="info">{`أندرويد والموقع: ستايلي مفتوح لمشتركي Pro الفعّالين (${n(o.pro_active ?? 0)} مشترك حاليًا) والمختبرين. ينغلق تلقائيًا إذا انتهى الاشتراك أو انلغى.`}</Notice>
        ) : (
          <Notice tone="success">أندرويد والموقع: ستايلي مفتوح لكل الزبائن المسجلين.</Notice>
        )}
        {s.access_ios === 'off' ? (
          <Notice tone="attention">آيفون: ستايلي متوقف ومخفي.</Notice>
        ) : s.access_ios === 'testers' ? (
          <Notice tone="info">آيفون: ستايلي مفتوح للمختبرين فقط.</Notice>
        ) : (
          <Notice tone="success">آيفون: ستايلي مفتوح لكل الزبائن المسجلين.</Notice>
        )}
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {stats.map((t) => (
          <div key={t.label} className="sheet flex items-center gap-4 p-4">
            <span className="flex size-14 items-center justify-center rounded-xl bg-paper font-display text-[22px] text-ink">{n(t.value)}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t.label}</span>
              {t.hint ? <span className="block text-[13px] text-muted">{t.hint}</span> : null}
            </span>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <Section title="الإعدادات">
          <ActionForm action={saveStyliSettings} className="space-y-5">
            <fieldset className="space-y-3">
              <legend className="mb-2 font-semibold">من يستخدم ستايلي</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select label="أندرويد والموقع" name="access" defaultValue={s.access} options={ACCESS} />
                <Select label="آيفون" name="access_ios" defaultValue={s.access_ios} options={ACCESS_IOS} />
              </div>
              <p className="text-[12px] text-muted">آيفون ما بيه خيار Pro: Apple تفرض الشراء من داخل App Store لأي ميزة رقمية تنفتح مقابل دفع، واشتراك Pro يندفع بـ SwiftPay.</p>
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="نموذج OpenAI" name="ai_model" ltr required defaultValue={s.ai_model} hint="gpt-5.4-mini يكفي ويوازن بين الجودة والتكلفة" />
            </div>

            <fieldset className="space-y-3">
              <legend className="mb-2 font-semibold">الخزانة</legend>
              <div className="grid gap-3 sm:grid-cols-4">
                <Input label="أقل عدد قطع" name="min_items" type="number" min={5} max={200} required defaultValue={s.min_items} />
                <Input label="أقل تيشرتات" name="min_tops" type="number" min={0} max={100} required defaultValue={s.min_tops} />
                <Input label="أقل بنطلونات" name="min_bottoms" type="number" min={0} max={100} required defaultValue={s.min_bottoms} />
                <Input label="أقل أحذية" name="min_shoes" type="number" min={0} max={100} required defaultValue={s.min_shoes} />
              </div>
              <p className="text-[12px] text-muted">الفستان والعباية والدشداشة تُحسب تيشرت وبنطلون معًا. التنسيقة تبدأ بعد ما يكمل الطالب هذه الأعداد.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input label="أكثر عدد قطع" name="max_items" type="number" min={10} max={300} required defaultValue={s.max_items} />
                <Input label="أقصى رفع باليوم" name="daily_uploads" type="number" min={1} max={300} required defaultValue={s.daily_uploads} />
              </div>
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="mb-2 font-semibold">التنسيقة والإشعار</legend>
              <Check label="إرسال تنسيقة الصباح مع إشعار" name="notify_enabled" defaultChecked={s.notify_enabled} />
              <div className="grid gap-3 sm:grid-cols-3">
                <Input label="وقت الإشعار (بغداد)" name="notify_time" type="time" min="05:00" max="20:00" required defaultValue={s.notify_time.slice(0, 5)} ltr hint="بين 5 الصبح و8 المساء" />
                <Input label="تنسيقات إضافية باليوم" name="daily_outfits" type="number" min={0} max={20} required defaultValue={s.daily_outfits} hint="يطلبها الطالب لمناسبة" />
                <Input label="أيام النشاط" name="active_days" type="number" min={1} max={60} required defaultValue={s.active_days} hint="تنسيقة الصباح لمن فتح القسم خلالها" />
              </div>
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="mb-2 font-semibold">صورة التنسيقة</legend>
              <Check label="أرسم كل تنسيقة على شخصية مجسمة لابسة قطع الطالب" name="look_enabled" defaultChecked={s.look_enabled} />
              <div className="grid gap-3 sm:grid-cols-2">
                <Input label="نموذج الصور" name="look_model" ltr required defaultValue={s.look_model} hint="gpt-image-1-mini الأرخص. gpt-image-1.5 أدق بالتفاصيل وأغلى." />
                <Select label="جودة الصورة" name="look_quality" defaultValue={s.look_quality} options={LOOK_QUALITY} />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Input label="صور لكل طالب باليوم" name="look_per_user" type="number" min={0} max={20} required defaultValue={s.look_per_user} hint="تنسيقة الصباح وأول التنسيقات الإضافية" />
                <Input label="سقف الصور باليوم" name="look_daily_cap" type="number" min={0} max={100000} required defaultValue={s.look_daily_cap} hint="لكل الحسابات معًا" />
                <Input label="سعر الصورة ($)" name="look_price" type="number" step="0.001" min={0} max={10} ltr defaultValue={s.look_price ?? ''} hint="اختياري، لتقدير التكلفة" />
              </div>
              <p className="text-[12px] text-muted">الصورة تتولد من صور قطع الطالب نفسه على شخصية خيالية (مو صورته)، وتوصل خلال دقيقة أو دقيقتين بعد التنسيقة. إذا ما انرسمت يشوف صور القطع مثل قبل.</p>
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="mb-2 font-semibold">التكلفة</legend>
              <Input label="سقف طلبات الذكاء الاصطناعي باليوم" name="daily_budget" type="number" min={10} max={200000} required defaultValue={s.daily_budget} hint="لكل الحسابات معًا. عند الوصول له يتوقف القسم مؤقتًا لحد اليوم التالي." />
              <div className="grid gap-3 sm:grid-cols-2">
                <Input label="سعر مليون رمز إدخال ($)" name="price_in_per_m" type="number" step="0.0001" min={0} ltr defaultValue={s.price_in_per_m ?? ''} />
                <Input label="سعر مليون رمز إخراج ($)" name="price_out_per_m" type="number" step="0.0001" min={0} ltr defaultValue={s.price_out_per_m ?? ''} />
              </div>
              <p className="text-[12px] text-muted">اختياري: انسخ السعرين من صفحة أسعار OpenAI للنموذج المختار حتى يظهر تقدير التكلفة في تقرير الاستخدام.</p>
            </fieldset>

            <div className="flex items-center gap-3">
              <Submit>حفظ الإعدادات</Submit>
              <span className="text-[12px] text-faint">{`آخر تعديل ${formatDateTime(s.updated_at)}`}</span>
            </div>
          </ActionForm>
        </Section>

        <div className="space-y-6">
          <Section title="الاتصال بـ OpenAI">
            <p className="mb-3 text-[13px] leading-6 text-muted">
              المفتاح محفوظ في أسرار وظائف Supabase ولا يظهر هنا. الاختبار يتأكد أن المفتاح سليم وأن نموذج التنسيقات ونموذج الصور متاحين، بدون أي تكلفة.
            </p>
            <ActionForm action={testStyli}>
              <Submit variant="outline">اختبار الاتصال</Submit>
            </ActionForm>
          </Section>

          <Section title="المختبرون">
            <ActionForm action={addStyliTester} resetOnSuccess className="mb-4 flex items-end gap-2">
              <div className="flex-1">
                <Input label="رقم الهاتف أو البريد" name="identifier" required ltr placeholder="07XXXXXXXXX" />
              </div>
              <Submit>إضافة</Submit>
            </ActionForm>
            {!o.testers.length ? (
              <Empty title="لا يوجد مختبرون" body="أضف حسابك كزبون وحسابات قليلة تثق بها قبل فتح القسم للجميع." />
            ) : (
              <ul className="divide-y divide-rule">
                {o.testers.map((t) => (
                  <li key={t.user_id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{t.name || 'بدون اسم'}</p>
                      <p className="text-[12px] text-muted" dir="ltr">{t.phone || t.email || '—'}</p>
                    </div>
                    <ActionForm action={removeStyliTester} confirm={`إزالة ${t.name || 'هذا الحساب'} من المختبرين؟`}>
                      <input type="hidden" name="user_id" value={t.user_id} />
                      <Submit variant="ghost">إزالة</Submit>
                    </ActionForm>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="الاستخدام آخر 30 يوم">
            {!o.usage.length ? (
              <Empty title="لا يوجد استخدام بعد" body="كل طلب للذكاء الاصطناعي يظهر هنا مع عدد الرموز." />
            ) : (
              <>
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>النوع</th>
                      <th>الطلبات</th>
                      <th>الرموز</th>
                      {priced ? <th>التكلفة</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {o.usage.map((u) => (
                      <tr key={u.kind}>
                        <td>
                          {KIND_LABEL[u.kind] ?? u.kind}
                          {u.failed > 0 ? <> <Pill tone="danger">{`فشل ${n(u.failed)}`}</Pill></> : null}
                        </td>
                        <td>{n(u.calls)}</td>
                        <td dir="ltr">{n(u.input_tokens + u.output_tokens)}</td>
                        {priced ? <td dir="ltr">{`$${cost(u).toFixed(2)}`}</td> : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {priced ? <p className="mt-2 text-[13px] text-muted">{`التقدير الكلي: $${totalCost.toFixed(2)} — الفاتورة الفعلية في لوحة OpenAI.`}</p> : null}
              </>
            )}
          </Section>
        </div>
      </div>
    </>
  );
}
