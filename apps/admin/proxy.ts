// Next.js 16: proxy.ts بديل middleware.ts — يجدد جلسة Supabase ويحمي كل مسارات /admin
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function proxy(request: NextRequest) {
  // صفحات الموقع العامة (/، /privacy … وتُخدم من /site): بلا جلسة ولا تحويل لصفحة الدخول
  const sitePath = request.nextUrl.pathname;
  if (!request.nextUrl.basePath || sitePath === '/site' || sitePath.startsWith('/site/')) {
    return NextResponse.next();
  }
  let response = NextResponse.next({ request });

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // getClaims يتحقق من توقيع الرمز (لا تعتمد على getSession في الخادم)
  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims?.sub;
  const path = request.nextUrl.pathname; // بدون basePath

  // الخروج يعمل حتى بلا جلسة (تبويب آخر خرج مسبقًا) فلا يُعاد إليه بعد الدخول
  if (!signedIn && !path.startsWith('/login') && path !== '/logout') {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = path && path !== '/' ? `?next=${encodeURIComponent(path)}` : '';
    return NextResponse.redirect(url);
  }
  // الصلاحية (موظف/مدير) تُفحص في الصفحات والإجراءات، وRLS تفرضها في قاعدة البيانات
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
