import { NextResponse, type NextRequest } from 'next/server';
import { getAccess } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

/** يفتح ملف معاينة «حكايتي» برابط موقّع قصير. RLS وسياسات التخزين تفرض نفس الصلاحية. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await getAccess();
  if (!access || !access.permissions.includes('orders')) return new NextResponse('غير مصرح', { status: 403 });
  const { id } = await params;
  const supabase = await createClient();
  const { data: file } = await supabase.from('story_preview_files').select('path, name').eq('id', id).maybeSingle();
  if (!file) return new NextResponse('الملف غير موجود', { status: 404 });
  const download = request.nextUrl.searchParams.get('download') === '1';
  const { data, error } = await supabase.storage
    .from('story-previews')
    .createSignedUrl(file.path, 120, download ? { download: file.name } : undefined);
  if (error || !data) return new NextResponse('تعذر إنشاء الرابط', { status: 500 });
  const res = NextResponse.redirect(data.signedUrl, { status: 302 });
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('Referrer-Policy', 'no-referrer');
  return res;
}
