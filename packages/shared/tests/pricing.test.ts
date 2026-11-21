// نفس حالات اختبارات قاعدة البيانات حتى يبقى الحساب في التطبيق مطابقًا للخادم
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pricePrintJob, availablePrintOptions } from '../src/pricing';
import { parsePageRange } from '../src/pageRange';
import { toAsciiDigits } from '../src/digits';
import { allowedNextStatuses } from '../src/constants';
import type { PrintPriceRule } from '../src/types';

const base = { id: 'x', is_active: true, sort: 0, min_charge_iqd: 0, code: null, label: null, paper_type_label: 'ورق عادي' };
const rules: PrintPriceRule[] = [
  { ...base, rule_type: 'print', paper_size: 'A4', color_mode: 'bw', sides: 'single', paper_type: 'normal', basis: 'per_page', unit_price_iqd: 100, min_charge_iqd: 250 },
  { ...base, rule_type: 'print', paper_size: 'A4', color_mode: 'bw', sides: 'double', paper_type: 'normal', basis: 'per_sheet', unit_price_iqd: 150, min_charge_iqd: 250 },
  { ...base, rule_type: 'print', paper_size: 'A4', color_mode: 'color', sides: 'single', paper_type: 'normal', basis: 'per_page', unit_price_iqd: 500, min_charge_iqd: 500 },
  { ...base, rule_type: 'finishing', paper_size: null, color_mode: null, sides: null, paper_type: null, code: 'spiral', label: 'تجليد حلزوني', basis: 'per_copy', unit_price_iqd: 1500 },
  { ...base, rule_type: 'finishing', paper_size: null, color_mode: null, sides: null, paper_type: null, code: 'lamination', label: 'لامينيت', basis: 'per_order', unit_price_iqd: 1000 },
];

test('double-sided per sheet with range and spiral matches server (4200)', () => {
  const r = pricePrintJob(
    { paper_size: 'A4', color_mode: 'bw', sides: 'double', paper_type: 'normal', copies: 2, page_range: '1-5,8,10', finishing: ['spiral'] },
    10,
    rules,
  );
  assert.equal(r.needsQuote, false);
  if (r.needsQuote) return;
  assert.equal(r.selectedPages, 7);
  assert.equal(r.sheets, 8);
  assert.equal(r.printedPages, 14);
  assert.equal(r.printCost, 1200);
  assert.equal(r.finishingCost, 3000);
  assert.equal(r.lineTotal, 4200);
});

test('minimum charge applies (1 page → 250)', () => {
  const r = pricePrintJob({ paper_size: 'A4', color_mode: 'bw', sides: 'single', paper_type: 'normal', copies: 1 }, 1, rules);
  assert.equal(!r.needsQuote && r.lineTotal, 250);
});

test('per page color 3 pages × 3 copies = 4500', () => {
  const r = pricePrintJob({ paper_size: 'A4', color_mode: 'color', sides: 'single', paper_type: 'normal', copies: 3, page_range: '2-4' }, 10, rules);
  assert.equal(!r.needsQuote && r.lineTotal, 4500);
});

test('per_order finishing counted once regardless of copies', () => {
  const r = pricePrintJob({ paper_size: 'A4', color_mode: 'bw', sides: 'single', paper_type: 'normal', copies: 5, finishing: ['lamination'] }, 4, rules);
  assert.equal(!r.needsQuote && r.finishingCost, 1000);
  assert.equal(!r.needsQuote && r.printCost, 2000);
});

test('unknown page count (Word) → needs quote, no guessing', () => {
  const r = pricePrintJob({ paper_size: 'A4', color_mode: 'bw', sides: 'single', paper_type: 'normal', copies: 1 }, null, rules);
  assert.equal(r.needsQuote, true);
});

test('unavailable combination throws', () => {
  assert.throws(() => pricePrintJob({ paper_size: 'A3', color_mode: 'bw', sides: 'single', paper_type: 'normal', copies: 1 }, 3, rules), /PRINT_OPTION_UNAVAILABLE/);
});

test('page ranges', () => {
  assert.deepEqual(parsePageRange('1-5,8,10', 12), { ok: true, pages: 7, normalized: '1-5,8,10' });
  assert.equal((parsePageRange('١-٥، ٣ ,8', 12) as any).pages, 6);
  assert.equal(parsePageRange('5-2', 12).ok, false);
  assert.equal(parsePageRange('1-20', 12).ok, false);
  assert.equal(parsePageRange('1;2', 12).ok, false);
  assert.equal((parsePageRange('', 12) as any).pages, 12);
});

test('arabic digits converted', () => {
  assert.equal(toAsciiDigits('٠٧٧٠١٢٣٤٥٦٧'), '07701234567');
  assert.equal(toAsciiDigits('۰۷۷۰'), '0770');
});

test('available options only list enabled sizes', () => {
  const o = availablePrintOptions(rules);
  assert.deepEqual(o.sizes, ['A4']);
  assert.equal(o.isAvailable({ paper_size: 'A4', color_mode: 'color', sides: 'double', paper_type: 'normal' }), false);
});

test('transitions mirror server', () => {
  assert.deepEqual(allowedNextStatuses('in_progress', 'pickup'), ['ready_for_pickup', 'cancelled']);
  assert.deepEqual(allowedNextStatuses('in_progress', 'delivery'), ['out_for_delivery', 'cancelled']);
  assert.deepEqual(allowedNextStatuses('completed', 'pickup'), []);
});
