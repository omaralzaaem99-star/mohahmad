// فحص الملف المرفوع على الخادم: عدد صفحات PDF، الملفات المشفرة أو التالفة، ومطابقة المحتوى للنوع.
// يستدعيها التطبيق بعد الرفع مباشرة. نتيجتها هي ما يعتمد عليه التسعير في place_order.
import { PDFDocument } from 'npm:pdf-lib@1.17.1';
import { adminClient, corsHeaders, json, requireUser } from '../_shared/supabase.ts';
import { inspectBytes } from '../_shared/inspect.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);

  const auth = await requireUser(req);
  if (!auth) return json({ error: 'AUTH_REQUIRED' }, 401);

  const body = await req.json().catch(() => ({}));
  const fileId = typeof body?.file_id === 'string' ? body.file_id : '';
  if (!/^[0-9a-f-]{36}$/i.test(fileId)) return json({ error: 'INVALID_FILE_ID' }, 400);

  const admin = adminClient();
  const { data: file } = await admin.from('order_files').select('*').eq('id', fileId).maybeSingle();
  if (!file || file.owner_id !== auth.user.id) return json({ error: 'NOT_FOUND' }, 404);
  if (file.inspected_at) return json({ file });

  const { data: settings } = await admin.from('store_settings').select('upload_max_mb').single();
  const maxBytes = (settings?.upload_max_mb ?? 25) * 1024 * 1024;

  const { data: blob, error: dlError } = await admin.storage.from('customer-files').download(file.path);
  if (dlError || !blob) {
    const { data: updated } = await admin
      .from('order_files')
      .update({ inspect_error: 'DOWNLOAD_FAILED' })
      .eq('id', fileId)
      .select('*')
      .single();
    return json({ file: updated ?? file });
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  let result;
  if (bytes.byteLength > maxBytes) {
    result = { page_count: null, is_encrypted: false, is_corrupt: true, inspect_error: 'TOO_LARGE' };
  } else {
    result = await inspectBytes(bytes, file.mime_type, (b) => PDFDocument.load(b, { ignoreEncryption: false, updateMetadata: false }));
  }

  const { data: updated, error } = await admin
    .from('order_files')
    .update({ ...result, size_bytes: bytes.byteLength, inspected_at: new Date().toISOString() })
    .eq('id', fileId)
    .select('*')
    .single();
  if (error) return json({ error: 'UPDATE_FAILED' }, 500);
  return json({ file: updated });
});
