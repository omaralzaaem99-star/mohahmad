import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// اللوحة تعمل تحت /admin (basePath في next.config.ts). في معالجات المسارات لا يُضاف basePath
// تلقائيًا إلى روابط إعادة التوجيه، فنكتبه صراحة وإلا ذهب الخروج إلى /login خارج اللوحة (404).
const BASE_PATH = '/admin';

async function signOutAndGoToLogin(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL(`${BASE_PATH}/login`, request.nextUrl.origin), { status: 303 });
}

export const POST = signOutAndGoToLogin;
// فتح الرابط مباشرة (أو من صفحة قديمة) يخرج أيضًا بدل خطأ 405
export const GET = signOutAndGoToLogin;
