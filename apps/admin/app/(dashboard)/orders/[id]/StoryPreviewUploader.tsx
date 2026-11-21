'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getBrowserClient } from '@/lib/supabase/client';
import { addStoryPreviewFile } from '../../hikayati/actions';

const EXT: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX = 50 * 1024 * 1024;

/** رفع صفحات المعاينة (صور أو PDF) لحاوية story-previews الخاصة بجلسة الموظف */
export function StoryPreviewUploader({ requestId, orderId }: { requestId: string; orderId: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    setError(null);
    const files = Array.from(list);
    let done = 0;
    const failed: string[] = [];
    for (const file of files) {
      const ext = EXT[file.type];
      if (!ext) { failed.push(`${file.name}: النوع غير مقبول (PDF أو JPG أو PNG أو WEBP)`); continue; }
      if (file.size > MAX) { failed.push(`${file.name}: أكبر من 50 م.ب.`); continue; }
      setStatus(`جارٍ رفع ${done + 1} من ${files.length}: ${file.name}`);
      const path = `${requestId}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await getBrowserClient().storage.from('story-previews').upload(path, file, { contentType: file.type, upsert: false });
      if (upErr) { failed.push(`${file.name}: تعذر الرفع`); continue; }
      const res = await addStoryPreviewFile({ requestId, orderId, path, name: file.name, mime: file.type, size: file.size });
      if (res.error) { failed.push(`${file.name}: ${res.error}`); continue; }
      done += 1;
    }
    setBusy(false);
    setStatus(done ? `رُفع ${done} ملف.` : null);
    if (failed.length) setError(failed.join(' — '));
    if (input.current) input.current.value = '';
    router.refresh();
  };

  return (
    <div className="space-y-2">
      <label className={`btn-outline cursor-pointer ${busy ? 'pointer-events-none opacity-60' : ''}`}>
        {busy ? 'جارٍ الرفع…' : 'رفع صفحات المعاينة (صور أو PDF)'}
        <input ref={input} type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => onFiles(e.target.files)} />
      </label>
      {status ? <p role="status" className="text-[13px] text-success">{status}</p> : null}
      {error ? <p role="alert" className="text-[13px] text-danger">{error}</p> : null}
    </div>
  );
}
