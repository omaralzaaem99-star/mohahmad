const nf = new Intl.NumberFormat('en-US');

/** 12500 → «12,500 د.ع» */
export function formatIQD(amount: number | null | undefined): string {
  if (amount == null) return '—';
  return `${nf.format(Math.round(amount))} د.ع`;
}

export function formatNumber(n: number): string {
  return nf.format(n);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} بايت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} ك.ب`;
  return `${(bytes / 1024 / 1024).toFixed(1)} م.ب`;
}

const dateFmt = new Intl.DateTimeFormat('ar-IQ-u-nu-latn', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Asia/Baghdad',
});
const dateTimeFmt = new Intl.DateTimeFormat('ar-IQ-u-nu-latn', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Baghdad',
});

/**
 * تاريخ آمن من نص الخادم: Postgres يرسل أجزاء الثانية بست خانات وأحيانًا مسافة بدل T،
 * وبعض محركات JavaScript (Hermes) لا تقرؤها. لا نرمي خطأ أبدًا من التنسيق.
 */
export function parseDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (!Number.isNaN(d.getTime())) return d;
  const fixed = iso.trim().replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})$/, '$1:00');
  const d2 = new Date(fixed);
  return Number.isNaN(d2.getTime()) ? null : d2;
}

export function formatDate(iso: string | null | undefined): string {
  const d = parseDate(iso);
  if (!d) return '';
  try {
    return dateFmt.format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export function formatDateTime(iso: string | null | undefined): string {
  const d = parseDate(iso);
  if (!d) return '';
  try {
    return dateTimeFmt.format(d);
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}

/** «قبل ٥ دقائق» */
export function timeAgo(iso: string, now = Date.now()): string {
  const t = parseDate(iso)?.getTime();
  if (t == null) return '';
  const diff = Math.max(0, now - t) / 1000;
  if (diff < 60) return 'الآن';
  if (diff < 3600) return `قبل ${Math.floor(diff / 60)} د`;
  if (diff < 86400) return `قبل ${Math.floor(diff / 3600)} س`;
  if (diff < 86400 * 7) return `قبل ${Math.floor(diff / 86400)} يوم`;
  return formatDate(iso);
}
