'use client';
import { useState } from 'react';
import { getBrowserClient } from '@/lib/supabase/client';
import { storySampleUrl } from '@/lib/storage';

type Kind = 'image' | 'pdf' | 'video';
const TYPES: Record<string, { ext: string; kind: Kind }> = {
  'image/jpeg': { ext: 'jpg', kind: 'image' },
  'image/png': { ext: 'png', kind: 'image' },
  'image/webp': { ext: 'webp', kind: 'image' },
  'application/pdf': { ext: 'pdf', kind: 'pdf' },
  'video/mp4': { ext: 'mp4', kind: 'video' },
};
const MAX = 50 * 1024 * 1024;

/**
 * رفع ملف لحاوية story-samples العامة (بجلسة الموظف وتحت سياسات التخزين).
 * يضع في النموذج: {name} = المسار، {name}_size = الحجم.
 */
export function StoryFileUpload({
  name,
  label,
  folder,
  kinds,
  defaultPath,
  hint,
}: {
  name: string;
  label: string;
  folder: 'samples' | 'covers' | 'promo';
  kinds: Kind[];
  defaultPath?: string | null;
  hint?: string;
}) {
  const [path, setPath] = useState(defaultPath ?? '');
  const [size, setSize] = useState('');
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const accept = Object.entries(TYPES).filter(([, t]) => kinds.includes(t.kind)).map(([m]) => m).join(',');
  const kindText = kinds.map((k) => (k === 'image' ? 'صورة JPG/PNG/WEBP' : k === 'pdf' ? 'PDF' : 'فيديو MP4')).join(' أو ');

  const onFile = async (file: File) => {
    const t = TYPES[file.type];
    if (!t || !kinds.includes(t.kind)) return setError(`النوع غير مقبول. المقبول: ${kindText}.`);
    if (file.size > MAX) return setError('أقصى حجم 50 م.ب. صغّر الملف (للفيديو: 720p يكفي).');
    setBusy(true);
    setError(null);
    const p = `${folder}/${crypto.randomUUID()}.${t.ext}`;
    const { error: err } = await getBrowserClient().storage.from('story-samples').upload(p, file, { contentType: file.type, upsert: false });
    setBusy(false);
    if (err) return setError('تعذر رفع الملف. تأكد من صلاحية «المحتوى» ومن الاتصال.');
    setPath(p);
    setSize(String(file.size));
    setFileName(file.name);
  };

  const url = storySampleUrl(path);
  const ext = path.split('.').pop();
  const isImage = ext === 'jpg' || ext === 'png' || ext === 'webp';
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex items-center gap-3">
        <div className="flex aspect-[3/4] w-16 items-center justify-center overflow-hidden rounded-lg border border-rule bg-paper text-[12px] font-semibold text-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {url && isImage ? <img src={url} alt="" className="size-full object-cover" /> : url ? (ext === 'pdf' ? 'PDF' : 'فيديو') : <span className="font-normal text-faint">لا ملف</span>}
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <label className={`btn-outline cursor-pointer ${busy ? 'pointer-events-none opacity-60' : ''}`}>
            {busy ? 'جارٍ الرفع…' : path ? 'استبدال الملف' : 'اختيار ملف'}
            <input type="file" accept={accept} className="sr-only" disabled={busy} onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          {fileName ? <span className="truncate text-[12px] text-muted">{fileName}</span> : null}
          {path ? (
            <button type="button" className="text-start text-[12px] text-danger" onClick={() => { setPath(''); setSize(''); setFileName(''); }}>
              إزالة
            </button>
          ) : null}
        </div>
      </div>
      <p className="mt-1 text-[12px] text-faint">{hint ?? `${kindText}، حتى 50 م.ب.`}</p>
      {error ? <p role="alert" className="mt-1 text-[12px] text-danger">{error}</p> : null}
      <input type="hidden" name={name} value={path} />
      <input type="hidden" name={`${name}_size`} value={size} />
    </div>
  );
}
