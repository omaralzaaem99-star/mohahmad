import { requireStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Sidebar } from '@/components/Sidebar';
import { RealtimeOrders } from '@/components/RealtimeOrders';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const access = await requireStaff();
  const supabase = await createClient();
  const [{ data: settings }, { data: stats }, { count: proPending }, { count: storyTodo }] = await Promise.all([
    supabase.from('store_settings').select('name').single(),
    supabase.rpc('dashboard_stats'),
    // RLS تحصرها في المخول بالاشتراكات؛ لغيره تعود صفرًا
    supabase.from('pro_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending_payment'),
    // قصص «حكايتي» المفتوحة التي تحتاج معاينة أو تعديلًا (RLS: صلاحية الطلبات)
    supabase
      .from('story_requests')
      .select('id, orders!inner(status)', { count: 'exact', head: true })
      .in('preview_status', ['none', 'changes_requested'])
      .not('orders.status', 'in', '(completed,cancelled)'),
  ]);
  const s = (stats ?? {}) as Record<string, number>;

  return (
    <div className="min-h-dvh">
      <Sidebar
        storeName={settings?.name ?? 'مكتب ريتاج'}
        displayName={access.display_name ?? access.email ?? 'موظف'}
        role={access.role as 'staff' | 'admin'}
        permissions={access.permissions}
        counts={{ pending: s.pending_review ?? 0, unread: s.unread_messages ?? 0, lowStock: s.low_stock ?? 0, proPending: proPending ?? 0, story: storyTodo ?? 0 }}
      />
      <div className="lg:ps-64">
        <div className="no-print flex items-center justify-end gap-2 border-b border-rule bg-sheet px-6 py-2">
          <RealtimeOrders />
        </div>
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
