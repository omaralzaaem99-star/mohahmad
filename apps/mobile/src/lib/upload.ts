import { ACCEPTED_UPLOAD_TYPES, type AcceptedMime, type OrderFile } from '@retaj/shared';
import { env } from './env';
import { supabase } from './supabase';
import { uuid } from './uuid';

export interface PickedFile {
  uri: string;
  name: string;
  mimeType?: string | null;
  size?: number | null;
}

export class UploadError extends Error {
  constructor(
    public code: 'TYPE' | 'SIZE' | 'AUTH' | 'NETWORK' | 'SERVER' | 'CANCELLED',
    message: string,
  ) {
    super(message);
  }
}

const EXT_MIME: Record<string, AcceptedMime> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

export function resolveMime(f: PickedFile): AcceptedMime | null {
  if (f.mimeType && f.mimeType in ACCEPTED_UPLOAD_TYPES) return f.mimeType as AcceptedMime;
  const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
  return EXT_MIME[ext] ?? null;
}

function safeName(name: string) {
  const ext = name.split('.').pop()?.toLowerCase() ?? 'bin';
  return `file.${ext.replace(/[^a-z0-9]/g, '') || 'bin'}`;
}

/**
 * يرفع الملف إلى الحاوية الخاصة customer-files/{uid}/{uuid}/file.ext
 * مع تقدم حقيقي (XHR)، ثم يسجّل الملف ويطلب فحصه على الخادم (عدد الصفحات، التشفير، التلف).
 */
export function uploadCustomerFile(
  file: PickedFile,
  opts: { maxMb: number; onProgress?: (ratio: number) => void },
): { promise: Promise<OrderFile>; cancel: () => void } {
  let xhr: XMLHttpRequest | null = null;
  let cancelled = false;

  const promise = (async () => {
    const mime = resolveMime(file);
    if (!mime) throw new UploadError('TYPE', 'نقبل PDF وWord (DOCX) وصور JPG وPNG فقط.');
    if (file.size && file.size > opts.maxMb * 1024 * 1024) {
      throw new UploadError('SIZE', `حجم الملف أكبر من ${opts.maxMb} م.ب.`);
    }
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    if (!session) throw new UploadError('AUTH', 'سجّل الدخول لرفع ملفاتك.');

    const path = `${session.user.id}/${uuid()}/${safeName(file.name)}`;
    const url = `${env.supabaseUrl}/storage/v1/object/customer-files/${path}`;

    await new Promise<void>((resolve, reject) => {
      xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      xhr.setRequestHeader('Authorization', `Bearer ${session.access_token}`);
      xhr.setRequestHeader('apikey', env.supabaseKey);
      xhr.setRequestHeader('x-upsert', 'false');
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) opts.onProgress?.(e.loaded / e.total);
      };
      xhr.onload = () => {
        if (xhr!.status >= 200 && xhr!.status < 300) resolve();
        else if (xhr!.status === 413) reject(new UploadError('SIZE', `حجم الملف أكبر من المسموح.`));
        else if (xhr!.status === 401 || xhr!.status === 403) reject(new UploadError('AUTH', 'انتهت الجلسة. سجّل الدخول من جديد.'));
        else if (xhr!.status === 415 || /mime/i.test(xhr!.responseText)) reject(new UploadError('TYPE', 'نوع الملف غير مقبول.'));
        else reject(new UploadError('SERVER', 'تعذر رفع الملف. حاول مرة أخرى.'));
      };
      xhr.onerror = () => reject(new UploadError('NETWORK', 'انقطع الاتصال أثناء الرفع. أعد المحاولة.'));
      xhr.onabort = () => reject(new UploadError('CANCELLED', 'أُلغي الرفع.'));
      const form = new FormData();
      form.append('cacheControl', '3600');
      // React Native يقبل كائن {uri,name,type} داخل FormData
      form.append('', { uri: file.uri, name: safeName(file.name), type: mime } as unknown as Blob);
      xhr.send(form);
    });

    if (cancelled) throw new UploadError('CANCELLED', 'أُلغي الرفع.');

    const { data: row, error } = await supabase
      .from('order_files')
      .insert({ path, original_name: file.name.slice(0, 200), mime_type: mime, size_bytes: file.size ?? 1 })
      .select('*')
      .single();
    if (error || !row) {
      await supabase.storage.from('customer-files').remove([path]);
      throw new UploadError('SERVER', 'تعذر تسجيل الملف. حاول مرة أخرى.');
    }

    // الفحص على الخادم — إن فشل يبقى الملف صالحًا ويُراجع سعره في المكتب
    const inspected = await inspectFile(row.id).catch(() => null);
    return (inspected ?? row) as OrderFile;
  })();

  return {
    promise,
    cancel: () => {
      cancelled = true;
      xhr?.abort();
    },
  };
}

export async function inspectFile(fileId: string): Promise<OrderFile> {
  const { data, error } = await supabase.functions.invoke<{ file: OrderFile }>('inspect-file', { body: { file_id: fileId } });
  if (error || !data?.file) throw error ?? new Error('INSPECT_FAILED');
  return data.file;
}

/** حذف ملف لم يُرفق بطلب بعد (الخادم يرفض حذف الملفات المرفقة) */
export async function deleteUploadedFile(file: Pick<OrderFile, 'id' | 'path'>) {
  await supabase.from('order_files').delete().eq('id', file.id).eq('status', 'uploaded');
  await supabase.storage.from('customer-files').remove([file.path]);
}
