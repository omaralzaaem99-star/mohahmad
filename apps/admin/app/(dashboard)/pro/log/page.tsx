import { formatDateTime } from '@retaj/shared';
import { requireAdminPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Empty, PageHeader, Pagination, Section } from '@/components/ui';

const ENTITIES = ['pro_settings', 'pro_discount_rules', 'pro_free_delivery_zones', 'partners', 'partner_accounts', 'pro_requests', 'pro_subscriptions'];
const ENTITY: Record<string, string> = {
  pro_settings: 'إعدادات Pro',
  pro_discount_rules: 'قاعدة خصم',
  pro_free_delivery_zones: 'منطقة توصيل مجاني',
  partners: 'جهة',
  partner_accounts: 'حساب جهة',
  pro_requests: 'طلب اشتراك',
  pro_subscriptions: 'اشتراك',
};
const ACTION: Record<string, string> = {
  insert: 'إضافة',
  update: 'تعديل',
  delete: 'حذف',
  pro_request: 'طلب اشتراك',
  pro_request_cancel: 'إلغاء الزبون لطلبه',
  pro_approve: 'تأكيد الدفع والتفعيل',
  pro_reject: 'رفض',
  pro_refund: 'استرداد',
  pro_cancel: 'إلغاء اشتراك',
  enable: 'تفعيل حساب',
  disable: 'تعطيل حساب',
  reset_password: 'تعيين كلمة مرور',
};
const PAGE = 50;

export default async function ProLogPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireAdminPage();
  const page = Math.max(1, Number((await searchParams).page ?? 1) || 1);
  const supabase = await createClient();
  const [{ data }, { data: staff }] = await Promise.all([
    supabase
      .from('activity_logs')
      .select('*')
      .in('entity', ENTITIES)
      .order('created_at', { ascending: false })
      .range((page - 1) * PAGE, page * PAGE),
    supabase.from('user_roles').select('user_id, display_name, email'),
  ]);
  const who = new Map((staff ?? []).map((s) => [s.user_id, s.display_name ?? s.email]));
  const rows = (data ?? []).slice(0, PAGE);

  return (
    <>
      <PageHeader title="سجل تغييرات Pro والجهات" subtitle="كل تعديل على الأسعار والنسب والقواعد والجهات، وكل تفعيل ورفض واسترداد، مع من نفّذه ومتى." />
      <Section>
        {rows.length ? (
          <table className="tbl">
            <thead><tr><th>الوقت</th><th>المنفّذ</th><th>الإجراء</th><th>التفاصيل</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap text-muted">{formatDateTime(r.created_at)}</td>
                  <td>{who.get(r.actor_id) ?? (r.actor_id ? 'زبون' : 'النظام')}</td>
                  <td>{ACTION[r.action] ?? r.action} — {ENTITY[r.entity] ?? r.entity}</td>
                  <td className="max-w-md">
                    <code className="block truncate text-[12px] text-muted" dir="ltr" title={JSON.stringify(r.details)}>{JSON.stringify(r.details)}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty title="لا تغييرات مسجلة بعد" />
        )}
        <Pagination page={page} hasMore={(data?.length ?? 0) > PAGE} base="/pro/log" />
      </Section>
    </>
  );
}
