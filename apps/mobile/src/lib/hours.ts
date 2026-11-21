import type { WorkingDay } from '@retaj/shared';

const TZ = 'Asia/Baghdad';

/** اسم اليوم بالعربية كما يُخزَّن في ساعات العمل (مثل «الجمعة») بتوقيت بغداد */
export function todayName(date = new Date()) {
  return new Intl.DateTimeFormat('ar-IQ', { weekday: 'long', timeZone: TZ }).format(date);
}

function nowMinutes(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).formatToParts(date);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return h * 60 + m;
}

function toMinutes(hhmm?: string | null) {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return Number.isFinite(h) ? h * 60 + (m || 0) : null;
}

export type OfficeStatus = { open: boolean; label: string; detail: string };

/** هل المكتب مفتوح الآن؟ مع سطر قصير يوضح متى يغلق أو متى يفتح */
export function officeStatus(hours: WorkingDay[], date = new Date()): OfficeStatus {
  const today = hours.find((d) => d.day === todayName(date));
  const now = nowMinutes(date);
  if (today && !today.closed) {
    const open = toMinutes(today.open);
    const close = toMinutes(today.close);
    if (open != null && close != null) {
      if (now >= open && now < close) return { open: true, label: 'مفتوح الآن', detail: `يغلق ${today.close}` };
      if (now < open) return { open: false, label: 'مغلق الآن', detail: `يفتح اليوم ${today.open}` };
    }
  }
  // أول يوم مفتوح بعد اليوم
  const idx = hours.findIndex((d) => d.day === todayName(date));
  for (let i = 1; i <= 7 && hours.length; i++) {
    const d = hours[(Math.max(idx, 0) + i) % hours.length];
    if (d && !d.closed && d.open) return { open: false, label: 'مغلق الآن', detail: i === 1 ? `يفتح غدًا ${d.open}` : `يفتح ${d.day} ${d.open}` };
  }
  return { open: false, label: 'مغلق الآن', detail: '' };
}
