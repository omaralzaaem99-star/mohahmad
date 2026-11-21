'use client';
import { useState } from 'react';

type Opt = { code: string; label: string; price_iqd: number };

/** إضافات مسعّرة للمنتج (تجليد للملزمة، تغليف للهدية) — تُحفظ JSON ويتحقق منها الخادم */
export function ExtraOptionsEditor({ initial }: { initial: Opt[] }) {
  const [rows, setRows] = useState<Opt[]>(initial);
  const set = (i: number, p: Partial<Opt>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <div>
      <span className="label">إضافات مسعّرة</span>
      <p className="mb-2 text-[12px] text-muted">مثل التجليد الحلزوني للملزمة أو التغليف الفاخر للهدية. الرمز إنجليزي صغير بدون فراغات.</p>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="flex flex-wrap gap-2">
            <input value={r.code} onChange={(e) => set(i, { code: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })} placeholder="spiral" className="field w-28" dir="ltr" aria-label="الرمز" />
            <input value={r.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="تجليد حلزوني" className="field min-w-40 flex-1" aria-label="الاسم" />
            <input type="number" min={0} step={250} value={r.price_iqd} onChange={(e) => set(i, { price_iqd: Number(e.target.value) })} className="field w-28" dir="ltr" aria-label="السعر" />
            <button type="button" className="btn-ghost text-danger" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>حذف</button>
          </div>
        ))}
      </div>
      <button type="button" className="btn-ghost mt-2" onClick={() => setRows((rs) => [...rs, { code: '', label: '', price_iqd: 0 }])}>إضافة خيار</button>
      <input type="hidden" name="extra_options" value={JSON.stringify(rows.filter((r) => r.code && r.label))} />
    </div>
  );
}
