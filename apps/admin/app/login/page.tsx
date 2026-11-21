import type { Metadata } from 'next';
import Image from 'next/image';
import { LoginForm } from './LoginForm';
import logo from '../../public/brand/logo.png';
import mark from '../../public/brand/mark.png';

export const metadata: Metadata = { title: 'تسجيل الدخول' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <Image src={mark} alt="" width={56} height={70} className="mb-5 h-[70px] w-auto lg:hidden" priority />
          <h1 className="font-display text-[32px] font-extrabold leading-tight">مكتب ريتاج</h1>
          <p className="mb-8 mt-1 text-muted">دخول الموظفين والإدارة ومسؤولي الجهات المتعاونة</p>
          {sp.error === 'not_staff' ? (
            <p role="alert" className="mb-4 rounded-lg bg-danger-soft px-4 py-3 text-[14px] text-danger">
              هذا الحساب لا يملك صلاحية دخول لوحة الإدارة.
            </p>
          ) : null}
          <LoginForm next={sp.next} />
          <p className="mt-6 text-[12px] leading-6 text-faint">
            حسابات الموظفين وحسابات الجهات يُنشئها المدير. حسابات الزبائن في التطبيق (بالهاتف أو البريد) لا تمنح صلاحية دخول هنا.
          </p>
        </div>
      </section>
      {/* الشعار كاملًا على لوحة جانبية — نفس صورة شاشة البداية في التطبيق */}
      <aside className="relative hidden items-center justify-center overflow-hidden border-s border-rule bg-sheet p-12 lg:flex" aria-hidden>
        <div className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: 'radial-gradient(var(--color-ink) 1px, transparent 1px)', backgroundSize: '22px 22px' }} />
        <Image src={logo} alt="" width={360} height={393} className="relative h-auto w-[min(360px,70%)]" priority />
      </aside>
    </main>
  );
}
