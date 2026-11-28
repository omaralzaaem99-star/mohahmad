import type { Metadata, Viewport } from 'next';
import './site.css';
import { LEGAL_LINKS, SITE, getPublicSettings, telHref } from '@/lib/site';

// صفحات الموقع العامة: تُعرض على جذر الدومين (/، /privacy …) عبر rewrites في vercel.json
export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: 'مكتب ريتاج — اطبع ملفاتك من البيت', template: '%s — مكتب ريتاج' },
  description: 'تطبيق مكتب ريتاج في كركوك: اطبع ملفاتك واطلب الملازم والكتب والقرطاسية والهدايا، واستلمها من المكتب أو يوصلك لباب البيت.',
  robots: { index: true, follow: true },
  openGraph: {
    type: 'website',
    locale: 'ar_IQ',
    siteName: SITE.brand,
    title: 'مكتب ريتاج — اطبع ملفاتك من البيت',
    description: 'اطبع ملفاتك واطلب الملازم والقرطاسية والهدايا من مكتب ريتاج في كركوك.',
    images: [{ url: '/admin/brand/logo.png' }],
  },
};

export const viewport: Viewport = { themeColor: '#f1f2ee', colorScheme: 'light' };

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const s = await getPublicSettings();
  const legalName = s?.legal_name || SITE.legalName;
  const phone = s?.phone || '07760981010';
  return (
    <div className="rs">
      <header className="rs-head">
        <div className="rs-wrap rs-head-in">
          <a href="/" className="rs-brand">
            <img src="/admin/brand/mark.png" alt="" width={38} height={38} />
            <span>{SITE.brand}</span>
          </a>
          <nav className="rs-nav" aria-label="أقسام الصفحة">
            <a href="/#services">الخدمات</a>
            <a href="/#how">شلون يمشي الطلب</a>
            <a href="/#visit">زورنا</a>
            <a href="/contact">اتصل بنا</a>
          </nav>
          <a href={SITE.apkUrl} className="rs-btn small">
            حمّل التطبيق
          </a>
        </div>
      </header>

      <main>{children}</main>

      <footer className="rs-foot">
        <div className="rs-wrap">
          <div className="rs-foot-grid">
            <div>
              <img src="/admin/brand/mark.png" alt="" width={34} height={34} />
              <p className="name">{legalName}</p>
              {s?.address ? <p>{s.address}</p> : null}
              <p>
                الهاتف وواتساب:{' '}
                <a href={telHref(phone)} className="rs-ltr">
                  {phone}
                </a>
              </p>
            </div>
            <nav aria-label="صفحات الموقع">
              <ul>
                {LEGAL_LINKS.map((l) => (
                  <li key={l.href}>
                    <a href={l.href}>{l.label}</a>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
          <p className="copy">{`© ${new Date().getFullYear()} ${legalName}. جميع الحقوق محفوظة.`}</p>
        </div>
      </footer>
    </div>
  );
}
