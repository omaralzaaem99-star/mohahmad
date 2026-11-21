import type { Metadata, Viewport } from 'next';
import { Tajawal } from 'next/font/google';
import './globals.css';

// نفس خط التطبيق: Tajawal بأوزان العمل اليومي والعناوين
const tajawal = Tajawal({ subsets: ['arabic', 'latin'], weight: ['400', '500', '700', '800'], variable: '--font-tajawal', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'لوحة مكتب ريتاج', template: '%s — لوحة ريتاج' },
  description: 'لوحة إدارة مكتب ريتاج للتقديمات الإلكترونية والقرطاسية',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: '#0a1716', colorScheme: 'dark' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={tajawal.variable}>
      <body>{children}</body>
    </html>
  );
}
