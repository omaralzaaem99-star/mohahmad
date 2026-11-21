/** دفتر الجهة كما تعيده private.partner_ledger (الحصة من اشتراكات Pro فقط). */
export type LedgerMonth = {
  month: string; // YYYY-MM بتوقيت بغداد
  subscribers: number;
  subscriptions_count: number;
  sales_amount_iqd: number;
  earned_iqd: number;
};
export type LedgerPayout = { id: number; amount_iqd: number; paid_on: string; note: string | null; created_at: string };
export type Ledger = {
  commission_pct: number;
  subscribers: number;
  active_now: number;
  subscriptions_count: number;
  sales_amount_iqd: number;
  earned_iqd: number;
  paid_iqd: number;
  due_iqd: number;
  /** النسبة المستخدمة في كل العمليات القائمة، أو null إن اختلفت بين عملية وأخرى */
  uniform_pct: number | null;
  months?: LedgerMonth[];
  payouts?: LedgerPayout[];
};

const MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];

/** 2026-11 → «تشرين الثاني 2026» */
export function monthLabel(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  return m && m >= 1 && m <= 12 ? `${MONTHS[m - 1]} ${y}` : ym;
}

/** 2026-11-21 → «21 تشرين الثاني 2026» */
export function dayLabel(d: string) {
  const [y, m, day] = d.slice(0, 10).split('-').map(Number);
  return m && m >= 1 && m <= 12 ? `${day} ${MONTHS[m - 1]} ${y}` : d;
}

export const pctText = (n: number | string | null | undefined) => `${Number(n ?? 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`;

/** حصة اشتراك واحد بالسعر والنسبة (تقريب للأسفل لأقرب دينار، كما في الخادم) */
export const shareOf = (price: number, pct: number) => Math.floor((price * pct) / 100);
