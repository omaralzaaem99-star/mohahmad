import type { Metadata } from 'next';
import Image from 'next/image';
import { requirePartner } from '@/lib/auth';
import mark from '../../public/brand/mark.png';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'إحصاءات الجهة' };

export default async function PartnerLayout({ children }: { children: React.ReactNode }) {
  const access = await requirePartner();
  return (
    <div className="min-h-dvh">
      <header className="border-b border-rule bg-sheet">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3 sm:px-6">
          <Image src={mark} alt="" width={32} height={40} className="h-10 w-auto" priority />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-[18px] font-extrabold leading-tight">{access.partner.name}</p>
            <p className="text-[12px] text-muted">شريك ريتاج Pro — {access.display_name ?? 'مسؤول الجهة'}</p>
          </div>
          {/* النموذج العادي لا يضيف basePath تلقائيًا */}
          <form action="/admin/logout" method="post">
            <button className="btn-ghost text-[13px]">تسجيل الخروج</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
