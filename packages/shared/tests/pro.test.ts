// نفس حالات اختبارات قاعدة البيانات لـ Pro حتى يبقى العرض في التطبيق مطابقًا للخادم
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proPct, proLine, proUnitDiscount, freeDeliveryFor, formatProDuration, type ProTerms } from '../src/pro';

const terms: ProTerms = {
  title: 'ريتاج Pro',
  description: '',
  benefits: [],
  terms_note: null,
  default_pct: 50,
  scope: 'all',
  quote_discount: true,
  print_category_id: 'cat-print',
  rules: {
    'p:notebook': { m: 'exclude', pct: null },
    'p:booklet': { m: 'include', pct: 20 },
    'c:gifts': { m: 'exclude', pct: null },
    'c:cat-print': { m: 'include', pct: 10 },
  },
  free_delivery: { enabled: true, all_zones: false, zones: ['karrada'], min_iqd: 10000 },
};

test('rule precedence: item rule → category rule → scope', () => {
  assert.equal(proPct(terms, { kind: 'product', productId: 'booklet', categoryId: 'gifts' }), 20);
  assert.equal(proPct(terms, { kind: 'product', productId: 'notebook' }), 0);
  assert.equal(proPct(terms, { kind: 'product', productId: 'mug', categoryId: 'gifts' }), 0);
  assert.equal(proPct(terms, { kind: 'service', serviceId: 'photos', categoryId: 'photos' }), 50);
  assert.equal(proPct(terms, { kind: 'print' }), 10, 'print job uses the print category rule');
  assert.equal(proPct({ ...terms, scope: 'selected' }, { kind: 'service', serviceId: 'x', categoryId: 'photos' }), 0);
  assert.equal(proPct(null, { kind: 'print' }), 0);
});

test('rounding matches the server: floor per unit, then × quantity', () => {
  assert.equal(proUnitDiscount(6500, 20), 1300);
  assert.deepEqual(proLine(1250, 3, 33), { regular: 3750, discount: 1236, pro: 2514 });
  assert.deepEqual(proLine(3000, 1, 50), { regular: 3000, discount: 1500, pro: 1500 });
  assert.deepEqual(proLine(1500, 1, 0), { regular: 1500, discount: 0, pro: 1500 });
});

test('free delivery: zone, minimum after discount, disabled', () => {
  assert.deepEqual(freeDeliveryFor(terms, 'karrada', 8200), { state: 'min', minIqd: 10000, shortBy: 1800 });
  assert.deepEqual(freeDeliveryFor(terms, 'karrada', 10400), { state: 'free' });
  assert.deepEqual(freeDeliveryFor(terms, 'mansour', 50000), { state: 'zone' });
  assert.deepEqual(freeDeliveryFor({ ...terms, free_delivery: { ...terms.free_delivery, all_zones: true, min_iqd: null } }, 'mansour', 0), { state: 'free' });
  assert.deepEqual(freeDeliveryFor({ ...terms, free_delivery: { ...terms.free_delivery, enabled: false } }, 'karrada', 99999), { state: 'off' });
});

test('duration labels', () => {
  assert.equal(formatProDuration(365), 'سنة');
  assert.equal(formatProDuration(180), '6 أشهر');
  assert.equal(formatProDuration(30), 'شهر');
  assert.equal(formatProDuration(45), '45 يومًا');
});
