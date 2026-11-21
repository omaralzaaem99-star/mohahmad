import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatDate, formatDateTime, formatIQD, formatPhoneForDisplay, type OrderStatus } from '@retaj/shared';
import { can, requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Empty, Ltr, PageHeader, Section, StatusBadge } from '@/components/ui';

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await requirePermPage('customers');
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: profile }, { data: addresses }, { data: orders }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, phone, phone_verified, email, created_at, terms_version, terms_accepted_at').eq('id', id).maybeSingle(),
    supabase.from('addresses').select('*').eq('user_id', id),
    can(access, 'orders')
      ? supabase.from('orders').select('id, order_number, status, total_iqd, total_is_final, created_at').eq('user_id', id).order('created_at', { ascending: false }).limit(100)
      : Promise.resolve({ data: [] as { id: string; order_number: string; status: OrderStatus; total_iqd: number; total_is_final: boolean; created_at: string }[] }),
  ]);
  if (!profile) notFound();
  const completed = (orders ?? []).filter((o) => o.status === 'completed');

  return (
    <>
      <PageHeader title={profile.full_name ?? 'زبون'} subtitle={`عميل منذ ${formatDate(profile.created_at)}`} actions={<Link href="/customers" className="btn-ghost">كل العملاء</Link>} />
      <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
        <div className="space-y-6">
          <Section title="بيانات الحساب">
            <dl className="space-y-2 text-[14px]">
              <div><dt className="text-muted">{profile.phone_verified ? 'رقم الحساب الموثّق' : 'رقم التواصل (غير موثّق)'}</dt><dd><Ltr>{formatPhoneForDisplay(profile.phone)}</Ltr></dd></div>
              {profile.email ? <div><dt className="text-muted">البريد الإلكتروني</dt><dd><Ltr>{profile.email}</Ltr></dd></div> : null}
              <div><dt className="text-muted">الموافقة على الشروط</dt><dd>{profile.terms_version ? `النسخة ${profile.terms_version} — ${formatDateTime(profile.terms_accepted_at)}` : 'لم يوافق بعد'}</dd></div>
              <div><dt className="text-muted">الطلبات المكتملة</dt><dd>{completed.length} — {formatIQD(completed.reduce((s, o) => s + o.total_iqd, 0))}</dd></div>
            </dl>
          </Section>
          <Section title="العناوين">
            {addresses?.length ? (
              <ul className="space-y-2 text-[14px]">
                {addresses.map((a) => (
                  <li key={a.id} className="rounded-lg border border-rule p-3">
                    <p className="font-medium">{a.label ?? `${a.governorate}، ${a.area}`}</p>
                    <p className="text-muted">{a.address_line}</p>
                    <p>{a.recipient_name} — <Ltr>{formatPhoneForDisplay(a.recipient_phone)}</Ltr></p>
                  </li>
                ))}
              </ul>
            ) : <p className="text-[14px] text-muted">لا توجد عناوين.</p>}
          </Section>
        </div>
        <Section title="سجل الطلبات">
          {orders?.length ? (
            <table className="tbl">
              <thead><tr><th>الرقم</th><th>الحالة</th><th>الإجمالي</th><th>التاريخ</th></tr></thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td><Link className="font-display text-ink" href={`/orders/${o.id}`}><Ltr>{o.order_number}</Ltr></Link></td>
                    <td><StatusBadge status={o.status} /></td>
                    <td>{o.total_is_final ? formatIQD(o.total_iqd) : 'بانتظار التسعير'}</td>
                    <td className="text-muted">{formatDateTime(o.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty title="لا توجد طلبات" />}
        </Section>
      </div>
    </>
  );
}
