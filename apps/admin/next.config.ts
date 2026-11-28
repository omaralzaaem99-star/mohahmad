import type { NextConfig } from 'next';

const supabaseHost = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').hostname;
  } catch {
    return undefined;
  }
})();

const nextConfig: NextConfig = {
  // اللوحة تعمل تحت /admin: https://YOUR-DOMAIN.com/admin
  basePath: '/admin',
  transpilePackages: ['@retaj/shared'],
  poweredByHeader: false,
  images: supabaseHost ? { remotePatterns: [{ protocol: 'https', hostname: supabaseHost, pathname: '/storage/v1/object/public/**' }] } : undefined,
  // صفحات الموقع العامة (/، /privacy …) تُخدم من /admin/site عبر rewrites في vercel.json؛ اللوحة تبقى تحت /admin
  async headers() {
    const security = [
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    ];
    const noindex = { key: 'X-Robots-Tag', value: 'noindex, nofollow' };
    return [
      // اللوحة بلا فهرسة؛ صفحات الموقع (/site) مستثناة حتى تظهر بمحركات البحث
      { source: '/', headers: [...security, noindex] },
      { source: '/:path((?!site(?:/|$)).*)', headers: [...security, noindex] },
      { source: '/site/:path*', headers: security },
    ];
  },
};

export default nextConfig;
