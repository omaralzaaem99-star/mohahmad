import { parsePageRange } from './pageRange';
import type { PrintConfig, PrintPriceRule } from './types';

export type PrintPriceBreakdown =
  | {
      needsQuote: false;
      copies: number;
      selectedPages: number;
      printedPages: number;
      sheets: number;
      basis: 'per_page' | 'per_sheet';
      unitPrice: number;
      minCharge: number;
      printCost: number;
      finishing: { code: string; label: string; basis: 'per_copy' | 'per_order'; total: number }[];
      finishingCost: number;
      lineTotal: number;
    }
  | {
      needsQuote: true;
      reason: 'PAGE_COUNT_UNKNOWN';
      copies: number;
      finishing: { code: string; label: string; basis: 'per_copy' | 'per_order'; total: number }[];
    };

export class PricingError extends Error {
  constructor(public code: 'INVALID_COPIES' | 'PRINT_OPTION_UNAVAILABLE' | 'FINISHING_UNAVAILABLE' | 'INVALID_PAGE_RANGE', detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
  }
}

/**
 * مطابق لـ private.price_print في قاعدة البيانات (الخادم يعيد الحساب دائمًا):
 *   الصفحات المختارة = النطاق أو كل الصفحات
 *   الصفحات المطبوعة = الصفحات المختارة × النسخ (كل وجه مطبوع صفحة)
 *   الأوراق لكل نسخة = وجه واحد: عدد الصفحات | وجهين: تقريب لأعلى (الصفحات ÷ 2)
 *   تكلفة الطباعة = per_page: المطبوعة × السعر | per_sheet: الأوراق × السعر، ولا تقل عن الحد الأدنى
 *   التشطيب = per_copy: السعر × النسخ | per_order: السعر مرة واحدة
 */
export function pricePrintJob(
  config: PrintConfig,
  pageCount: number | null,
  rules: PrintPriceRule[],
): PrintPriceBreakdown {
  const copies = config.copies;
  if (!Number.isInteger(copies) || copies < 1 || copies > 500) throw new PricingError('INVALID_COPIES');

  const rule = rules.find(
    (r) =>
      r.rule_type === 'print' &&
      r.is_active &&
      r.paper_size === config.paper_size &&
      r.color_mode === config.color_mode &&
      r.sides === config.sides &&
      r.paper_type === config.paper_type,
  );
  if (!rule) throw new PricingError('PRINT_OPTION_UNAVAILABLE');

  const finishing = [...new Set(config.finishing ?? [])].map((code) => {
    const f = rules.find((r) => r.rule_type === 'finishing' && r.is_active && r.code === code);
    if (!f) throw new PricingError('FINISHING_UNAVAILABLE', code);
    const basis = f.basis as 'per_copy' | 'per_order';
    return {
      code,
      label: f.label ?? code,
      basis,
      total: basis === 'per_copy' ? f.unit_price_iqd * copies : f.unit_price_iqd,
    };
  });
  const finishingCost = finishing.reduce((s, f) => s + f.total, 0);

  if (pageCount == null) {
    return { needsQuote: true, reason: 'PAGE_COUNT_UNKNOWN', copies, finishing };
  }

  const range = parsePageRange(config.page_range, pageCount);
  if (!range.ok) throw new PricingError('INVALID_PAGE_RANGE', range.part);
  const selectedPages = range.pages;
  const sheetsPerCopy = config.sides === 'double' ? Math.ceil(selectedPages / 2) : selectedPages;
  const printedPages = selectedPages * copies;
  const sheets = sheetsPerCopy * copies;
  const basis = rule.basis as 'per_page' | 'per_sheet';
  const raw = basis === 'per_page' ? printedPages * rule.unit_price_iqd : sheets * rule.unit_price_iqd;
  const printCost = Math.max(raw, rule.min_charge_iqd);

  return {
    needsQuote: false,
    copies,
    selectedPages,
    printedPages,
    sheets,
    basis,
    unitPrice: rule.unit_price_iqd,
    minCharge: rule.min_charge_iqd,
    printCost,
    finishing,
    finishingCost,
    lineTotal: printCost + finishingCost,
  };
}

/** الخيارات المفعلة فعليًا من قواعد التسعير (لإظهار A3 فقط إذا فعّله المدير) */
export function availablePrintOptions(rules: PrintPriceRule[]) {
  const active = rules.filter((r) => r.rule_type === 'print' && r.is_active);
  const uniq = <T,>(xs: T[]) => [...new Set(xs)];
  return {
    sizes: uniq(active.map((r) => r.paper_size!)) as ('A4' | 'A3')[],
    colorModes: uniq(active.map((r) => r.color_mode!)) as ('bw' | 'color')[],
    sides: uniq(active.map((r) => r.sides!)) as ('single' | 'double')[],
    paperTypes: uniq(active.map((r) => r.paper_type!)).map((code) => ({
      code,
      label: active.find((r) => r.paper_type === code)?.paper_type_label ?? code,
    })),
    finishing: rules
      .filter((r) => r.rule_type === 'finishing' && r.is_active)
      .sort((a, b) => a.sort - b.sort)
      .map((r) => ({ code: r.code!, label: r.label ?? r.code!, price: r.unit_price_iqd, basis: r.basis })),
    isAvailable: (c: Pick<PrintConfig, 'paper_size' | 'color_mode' | 'sides' | 'paper_type'>) =>
      active.some(
        (r) => r.paper_size === c.paper_size && r.color_mode === c.color_mode && r.sides === c.sides && r.paper_type === c.paper_type,
      ),
  };
}
