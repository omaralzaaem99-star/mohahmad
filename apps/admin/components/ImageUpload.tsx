'use client';
import { useState } from 'react';
import { getBrowserClient } from '@/lib/supabase/client';
import { publicUrl } from '@/lib/storage';

/** رفع صورة لحاوية catalog العامة (بجلسة الموظف وتحت سياسات التخزين) */
export function ImageUpload({ name, label, defaultPath, folder }: { name: string; label: string; defaultPath?: string | null; folder: string }) {
  const [path, setPath] = useState(defaultPath ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onFile = async (file: File) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return setError('الصورة يجب أن تكون PNG أو JPG أو WEBP.');
    if (file.size > 5 * 1024 * 1024) return setError('أقصى حجم 5 م.ب.');
    setBusy(true);
    setError(null);
    const ext = file.type.split('/')[1] === 'jpeg' ? 'jpg' : file.type.split('/')[1];
    const p = `${folder}/${crypto.randomUUID()}.${ext}`;
    const { error: err } = await getBrowserClient().storage.from('catalog').upload(p, file, { contentType: file.type, upsert: false });
    setBusy(false);
    if (err) return setError('تعذر رفع الصورة. تأكد من صلاحياتك.');
    setPath(p);
  };

  const url = publicUrl(path);
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex items-center gap-3">
        <div className="flex size-20 items-center justify-center overflow-hidden rounded-lg border border-rule bg-paper">
          {url ? <img src={url} alt="" className="size-full object-cover" /> : <span className="text-[12px] text-faint">بدون صورة</span>}
        </div>
        <div className="flex flex-col gap-1">
          <label className="btn-outline cursor-pointer">
            {busy ? 'جارٍ الرفع…' : 'اختيار صورة'}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} disabled={busy} />
          </label>
          {path ? (
            <button type="button" className="text-start text-[12px] text-danger" onClick={() => setPath('')}>
              إزالة الصورة
            </button>
          ) : null}
        </div>
      </div>
      {error ? <p className="mt-1 text-[12px] text-danger">{error}</p> : null}
      <input type="hidden" name={name} value={path} />
    </div>
  );
}
