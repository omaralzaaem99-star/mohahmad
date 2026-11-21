'use client';
import { useState } from 'react';
import { formatIQD } from '@retaj/shared';

/** حقل نسبة الجهة مع مثال حي: سعر Pro × النسبة = حصة كل اشتراك */
export function CommissionField({ defaultValue, price }: { defaultValue: number; price: number }) {
  const [v, setV] = useState(String(defaultValue));
  const pct = Number(v);
  const ok = v !== '' && Number.isFinite(pct) && pct >= 0 && pct <= 100;
  const one = ok ? Math.floor((price * pct) / 100) : 0;
  return (
    <label className="block">
      <span className="label">نسبة الجهة من اشتراك Pro (%)</span>
      <input
        name="commission_pct"
        type="number"
        min={0}
        max={100}
        step={0.5}
        required
        dir="ltr"
        className="field"
        value={v}
        onChange={(e) => setV(e.target.value)}
      />
      <span className="mt-1 block text-[12px] leading-5 text-muted">
        {ok ? (
          <>
            كل اشتراك بسعر {formatIQD(price)} ← حصة الجهة <strong className="text-ink-text">{formatIQD(one)}</strong>
            <br />
            مثال: 5 طلاب ← 5 × {formatIQD(price)} × {pct}% = <strong className="text-ink-text">{formatIQD(one * 5)}</strong>
          </>
        ) : (
          'اكتب نسبة بين 0 و100.'
        )}
      </span>
    </label>
  );
}
