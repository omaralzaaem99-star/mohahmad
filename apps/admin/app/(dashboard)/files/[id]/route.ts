import { NextResponse, type NextRequest } from 'next/server';
import { getAccess } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

/**
 * يفتح ملف زبون عبر رابط موقّع قصير (دقيقتان). الرابط لا يُخزن ولا يُسجل.
 * RLS على order_files وسياسات التخزين تمنع غير المخولين حتى لو تجاوزوا هذا الفحص.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await getAccess();
  if (!access || !access.permissions.includes('orders')) {
    return new NextResponse('غير مصرح', { status: 403 });
  }
  const { id } = await params;
  const supabase = await createClient();
  const { data: file } = await supabase.from('order_files').select('path, original_name').eq('id', id).maybeSingle();
  if (!file) return new NextResponse('الملف غير موجود', { status: 404 });
  const download = request.nextUrl.searchParams.get('download') === '1';
  const { data, error } = await supabase.storage
    .from('customer-files')
    .createSignedUrl(file.path, 120, download ? { download: file.original_name } : undefined);
  if (error || !data) return new NextResponse('تعذر إنشاء الرابط', { status: 500 });
  const res = NextResponse.redirect(data.signedUrl, { status: 302 });
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('Referrer-Policy', 'no-referrer');
  return res;
}
