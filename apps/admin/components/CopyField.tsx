'use client';
import { useState } from 'react';

/** نص للقراءة فقط مع زر نسخ (مثل رابط الإشعارات لتسجيله في لوحة SwiftPay) */
export function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex gap-2">
        <input readOnly value={value} dir="ltr" className="field flex-1 font-mono text-[13px]" onFocus={(e) => e.currentTarget.select()} />
        <button
          type="button"
          className="btn-outline whitespace-nowrap"
          onClick={() => {
            navigator.clipboard?.writeText(value).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }).catch(() => undefined);
          }}
        >
          {copied ? 'نُسخ' : 'نسخ'}
        </button>
      </div>
    </div>
  );
}
