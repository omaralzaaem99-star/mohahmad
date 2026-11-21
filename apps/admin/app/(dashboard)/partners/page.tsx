import Link from 'next/link';
import { PARTNER_KIND_LABELS, formatIQD, formatNumber } from '@retaj/shared';
import { requireAdminPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { publicUrl } from '@/lib/storage';
import { pctText, shareOf, type Ledger } from '@/lib/partners';
import { ActionForm, Submit } from '@/components/forms';
import { Empty, PageHeader, Pill, Section } from '@/components/ui';
import { createPartner } from './actions';
import { PartnerFields, type PartnerRow } from './PartnerFields';

type Overview = Ledger & { id: string; accounts: number };

export default async function PartnersPage() {
  await requireAdminPage();
  const supabase = await createClient();
  const [{ data: partners }, { data: overview }, { data: settings }] = await Promise.all([
    supabase.from('partners').select('*').order('sort').order('name'),
    supabase.rpc('admin_partners_overview'),
    supabase.from('pro_settings').select('price_iqd').maybeSingle(),
  ]);
  const stats = new Map(((overview ?? []) as Overview[]).map((o) => [o.id, o]));
  const list = (partners ?? []) as PartnerRow[];
  const price = settings?.price_iqd ?? 25000;
  const all = [...stats.values()];
  const sum = (k: 'subscribers' | 'earned_iqd' | 'paid_iqd' | 'due_iqd') => all.reduce((n, o) => n + Number(o[k] ?? 0), 0);

  return (
    <>
      <PageHeader
        title="الجهات التعليمية المتعاونة"
        subtitle="لكل جهة نسبة من اشتراكات Pro التي تأتي عن طريقها. المنتجات والطباعة والخدمات لا تدخل في الحصة."
        actions={<a href="#new" className="btn-primary">إضافة جهة</a>}
      />

      {/* كيف تُحسب الحصة — بمثال بسعر Pro الحالي */}
      <div className="sheet mb-6 grid gap-4 p-5 lg:grid-cols-[1fr_auto] lg:items-center">
        <div>
          <p className="font-semibold">كيف تُحسب حصة الجهة</p>
          <p className="mt-1 text-[14px] text-muted">
            عدد اشتراكات Pro عن طريق الجهة × سعر الاشتراك × نسبة الجهة. تُستحق بعد دفع الطالب في المكتب وتفعيل اشتراكه، وتُخصم إن استُرد. ما تسلّمه للجهة تسجّله «تسديدًا» فينقص المبلغ المطلوب.
          </p>
        </div>
        <div className="rounded-lg border border-rule bg-paper px-4 py-3 text-[14px]">
          <p className="text-muted">مثال: جامعة قلم، 5 طلاب، نسبة 20%</p>
          <p className="mt-1 font-semibold" dir="rtl">
            5 × {formatIQD(price)} × 20% = <span className="text-gold-text">{formatIQD(shareOf(price, 20) * 5)}</span>
          </p>
        </div>
      </div>

      {list.length ? (
        <div className="mb-6 grid gap-3 sm:grid-cols-3">
          {[
            { l: 'مشتركون عن طريق الجهات', v: formatNumber(sum('subscribers')) },
            { l: 'حصص مستحقة منذ البداية', v: formatIQD(sum('earned_iqd')) },
            { l: 'المطلوب تسليمه للجهات الآن', v: formatIQD(Math.max(sum('due_iqd'), 0)), hl: true },
          ].map((k) => (
            <div key={k.l} className={`sheet p-4 ${k.hl ? 'border-2 border-gold' : ''}`}>
              <p className="text-[13px] text-muted">{k.l}</p>
              <p className={`font-display text-[24px] ${k.hl ? 'text-gold-text' : ''}`}>{k.v}</p>
            </div>
          ))}
        </div>
      ) : null}

      <Section title={`الجهات (${list.length})`} className="mb-6">
        {list.length ? (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>الجهة</th>
                  <th>عدد المشتركين</th>
                  <th>النسبة</th>
                  <th>قيمة اشتراكات Pro</th>
                  <th>المستحق</th>
                  <th>المسدَّد</th>
                  <th>المبلغ المطلوب</th>
                  <th>حسابات المشاهدة</th>
                </tr>
              </thead>
              <tbody>
                {list.map((p) => {
                  const st = stats.get(p.id);
                  const logo = publicUrl(p.logo_path);
                  const due = Math.max(Number(st?.due_iqd ?? 0), 0);
                  return (
                    <tr key={p.id}>
                      <td>
                        <Link href={`/partners/${p.id}`} className="flex items-center gap-2 font-semibold text-ink hover:underline">
                          {logo ? <img src={logo} alt="" className="size-8 rounded object-cover" /> : null}
                          {p.name}
                        </Link>
                        <span className="text-[12px] text-muted">{PARTNER_KIND_LABELS[p.kind]}</span>
                        {!p.is_active ? <span className="ms-2"><Pill tone="danger">موقوفة</Pill></span> : null}
                      </td>
                      <td>{formatNumber(st?.subscribers ?? 0)}</td>
                      <td>{pctText(p.commission_pct)}</td>
                      <td className="whitespace-nowrap">{formatIQD(st?.sales_amount_iqd ?? 0)}</td>
                      <td className="whitespace-nowrap">{formatIQD(st?.earned_iqd ?? 0)}</td>
                      <td className="whitespace-nowrap text-muted">{formatIQD(st?.paid_iqd ?? 0)}</td>
                      <td className={`whitespace-nowrap font-semibold ${due > 0 ? 'text-gold-text' : ''}`}>{formatIQD(due)}</td>
                      <td>{st?.accounts ?? 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="لا جهات بعد" body="أضف أول مدرسة أو كلية أو جامعة أو معهد من النموذج أدناه." />
        )}
      </Section>

      <div id="new" className="scroll-mt-6">
        <Section title="إضافة جهة">
          <p className="mb-4 text-[13px] text-muted">
            الجهات لا تسجّل بنفسها: أضفها هنا، ثم أنشئ لمسؤولها حساب مشاهدة من صفحتها. يرى فيه لجهته فقط: عدد المشتركين، والنسبة، والمبلغ المطلوب.
          </p>
          <ActionForm action={createPartner} className="max-w-3xl space-y-4">
            <PartnerFields proPrice={price} />
            <Submit>إضافة الجهة</Submit>
          </ActionForm>
        </Section>
      </div>
    </>
  );
}
