import { formatDateTime } from '@retaj/shared';
import { requireStaff } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Empty, PageHeader, Pagination, Section } from '@/components/ui';

const ENTITY: Record<string, string> = {
  orders: 'طلب', products: 'منتج', product_variants: 'متغير', services: 'خدمة', categories: 'قسم', printing_price_rules: 'سعر طباعة',
  delivery_zones: 'منطقة توصيل', banners: 'بانر', store_settings: 'الإعدادات', user_roles: 'موظف', staff_permissions: 'صلاحية',
  pro_settings: 'إعدادات Pro', pro_discount_rules: 'قاعدة خصم Pro', pro_free_delivery_zones: 'توصيل مجاني', partners: 'جهة', partner_accounts: 'حساب جهة',
  pro_requests: 'طلب اشتراك', pro_subscriptions: 'اشتراك Pro',
};
const ACTION: Record<string, string> = { insert: 'إضافة', update: 'تعديل', delete: 'حذف', status_change: 'تغيير حالة', send_quote: 'إرسال عرض', payment: 'دفع', set_eta: 'موعد' };
const PAGE = 50;

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const access = await requireStaff();
  if (access.role !== 'admin') redirect('/?error=forbidden');
  const page = Math.max(1, Number((await searchParams).page ?? 1) || 1);
  const supabase = await createClient();
  const [{ data }, { data: staff }] = await Promise.all([
    supabase.from('activity_logs').select('*').order('created_at', { ascending: false }).range((page - 1) * PAGE, page * PAGE),
    supabase.from('user_roles').select('user_id, display_name, email'),
  ]);
  const who = new Map((staff ?? []).map((s) => [s.user_id, s.display_name ?? s.email]));
  const rows = (data ?? []).slice(0, PAGE);

  return (
    <>
      <PageHeader title="سجل النشاط" subtitle="الإجراءات المهمة في اللوحة: تغييرات الحالات والأسعار والصلاحيات والكتالوج" />
      <Section>
        {rows.length ? (
          <table className="tbl">
            <thead><tr><th>الوقت</th><th>الموظف</th><th>الإجراء</th><th>التفاصيل</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap text-muted">{formatDateTime(r.created_at)}</td>
                  <td>{who.get(r.actor_id) ?? 'زبون/نظام'}</td>
                  <td>{ACTION[r.action] ?? r.action} — {ENTITY[r.entity] ?? r.entity}</td>
                  <td className="max-w-md">
                    <code className="block truncate text-[12px] text-muted" dir="ltr" title={JSON.stringify(r.details)}>{JSON.stringify(r.details)}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty title="لا يوجد نشاط مسجل" />}
        <Pagination page={page} hasMore={(data?.length ?? 0) > PAGE} base="/activity" />
      </Section>
    </>
  );
}
