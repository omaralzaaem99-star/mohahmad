'use client';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import type { StaffPermission } from '@retaj/shared';
import mark from '../public/brand/mark.png';

type Item = { href: string; label: string; perm?: StaffPermission | 'admin'; badge?: number };

export function Sidebar({
  storeName,
  displayName,
  role,
  permissions,
  counts,
}: {
  storeName: string;
  displayName: string;
  role: 'staff' | 'admin';
  permissions: StaffPermission[];
  counts: { pending: number; unread: number; lowStock: number; proPending: number; story: number };
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const groups: { title: string; items: Item[] }[] = [
    {
      title: 'العمل اليومي',
      items: [
        { href: '/', label: 'الرئيسية' },
        { href: '/orders', label: 'الطلبات', perm: 'orders', badge: counts.pending },
        { href: '/quotes', label: 'عروض الأسعار', perm: 'quotes' },
        { href: '/messages', label: 'الرسائل', perm: 'messages', badge: counts.unread },
      ],
    },
    {
      title: 'حكايتي',
      items: [
        { href: '/hikayati/requests', label: 'طلبات حكايتي', perm: 'orders', badge: counts.story },
        { href: '/hikayati/content', label: 'صفحة حكايتي والتسعير', perm: 'content' },
      ],
    },
    {
      title: 'ستايلي',
      items: [{ href: '/styli', label: 'تنسيق الملابس بالذكاء الاصطناعي', perm: 'settings' }],
    },
    {
      title: 'الكتالوج',
      items: [
        { href: '/products', label: 'المنتجات', perm: 'catalog' },
        { href: '/booklets', label: 'المراحل والمواد', perm: 'catalog' },
        { href: '/catalog', label: 'الأقسام والخدمات', perm: 'catalog' },
        { href: '/pricing', label: 'تسعير الطباعة', perm: 'pricing' },
        { href: '/inventory', label: 'المخزون', perm: 'inventory', badge: counts.lowStock },
        { href: '/banners', label: 'البانرات والعروض', perm: 'content' },
        { href: '/announcements', label: 'الإعلانات', perm: 'content' },
      ],
    },
    {
      title: 'Pro والجهات',
      items: [
        { href: '/pro/requests', label: 'طلبات الاشتراك', perm: 'subscriptions', badge: counts.proPending },
        { href: '/pro/subscriptions', label: 'المشتركون والتجديدات', perm: 'subscriptions' },
        { href: '/pro/reports', label: 'تقرير الاشتراكات والحصص', perm: 'reports' },
        { href: '/pro/settings', label: 'إعدادات Pro والخصومات', perm: 'admin' },
        { href: '/pro/delivery', label: 'التوصيل المجاني', perm: 'admin' },
        { href: '/partners', label: 'الجهات التعليمية المتعاونة', perm: 'admin' },
        { href: '/pro/log', label: 'سجل تغييرات Pro', perm: 'admin' },
      ],
    },
    {
      title: 'الإدارة',
      items: [
        { href: '/customers', label: 'العملاء', perm: 'customers' },
        { href: '/delivery', label: 'مناطق التوصيل', perm: 'delivery' },
        { href: '/reports', label: 'التقارير', perm: 'reports' },
        role === 'admin' ? { href: '/staff', label: 'الموظفون والصلاحيات' } : { href: '/staff', label: 'حسابي وكلمة المرور' },
        { href: '/settings', label: 'الإعدادات', perm: 'settings' },
        { href: '/payments', label: 'بوابة الدفع SwiftPay', perm: 'admin' },
        { href: '/activity', label: 'سجل النشاط', perm: 'admin' },
      ],
    },
  ];
  const allowed = (i: Item) => !i.perm || (i.perm === 'admin' ? role === 'admin' : permissions.includes(i.perm));
  const active = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));

  return (
    <>
      <button className="btn-outline fixed start-3 top-3 z-40 lg:hidden" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="sidebar">
        القائمة
      </button>
      <aside
        id="sidebar"
        className={`no-print fixed inset-y-0 start-0 z-30 flex w-64 flex-col border-e border-rule bg-sheet text-ink-text transition-transform lg:translate-x-0 ${open ? 'translate-x-0' : 'translate-x-full'}`}
      >
        <Link href="/" className="flex items-center gap-3 border-b border-rule px-5 py-4" onClick={() => setOpen(false)}>
          <Image src={mark} alt="" width={40} height={50} className="h-[50px] w-auto" priority />
          <span className="min-w-0">
            <span className="block truncate font-display text-[19px] font-extrabold leading-tight">{storeName}</span>
            <span className="mt-0.5 block text-[12px] text-muted">لوحة الإدارة</span>
          </span>
        </Link>
        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="أقسام اللوحة">
          {groups.map((g) => {
            const items = g.items.filter(allowed);
            if (!items.length) return null;
            return (
              <div key={g.title} className="mb-5">
                <p className="mb-1 px-3 text-[12px] font-medium text-faint">{g.title}</p>
                {items.map((i) => (
                  <Link
                    key={i.href}
                    href={i.href}
                    onClick={() => setOpen(false)}
                    aria-current={active(i.href) ? 'page' : undefined}
                    className={`flex min-h-10 items-center gap-2 rounded-lg px-3 text-[14px] transition-colors ${active(i.href) ? 'bg-ink font-bold text-on-ink' : 'text-ink-text/85 hover:bg-raised'}`}
                  >
                    <span className="flex-1">{i.label}</span>
                    {i.badge ? (
                      <span className={`min-w-6 rounded-full px-1.5 text-center text-[12px] font-semibold ${active(i.href) ? 'bg-on-ink text-gold' : 'bg-gold text-on-gold'}`}>{i.badge}</span>
                    ) : null}
                  </Link>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="border-t border-rule px-5 py-4 text-[13px]">
          <p className="font-medium">{displayName}</p>
          <p className="text-muted">{role === 'admin' ? 'مدير' : 'موظف'}</p>
          {/* النموذج العادي لا يضيف basePath تلقائيًا */}
          <form action="/admin/logout" method="post" className="mt-2">
            <button className="text-ink underline-offset-4 hover:underline">تسجيل الخروج</button>
          </form>
        </div>
      </aside>
    </>
  );
}
