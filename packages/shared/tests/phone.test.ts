// يتطلب تثبيت libphonenumber-js (npm install في جذر المشروع)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone } from '../src/phone';

const ok = (input: string, expected: string) => {
  const r = normalizePhone(input);
  assert.equal(r.ok, true, `${input} should be valid`);
  if (r.ok) assert.equal(r.e164, expected, input);
};

test('Iraqi mobile in common formats → E.164', () => {
  ok('07701234567', '+9647701234567');
  ok('0770 123 4567', '+9647701234567');
  ok('0770-123-4567', '+9647701234567');
  ok('٠٧٧٠١٢٣٤٥٦٧', '+9647701234567');
  ok('+964 770 123 4567', '+9647701234567');
  ok('00964 770 123 4567', '+9647701234567');
  ok('9647701234567', '+9647701234567');
  ok('+964 0770 123 4567', '+9647701234567');
  ok('7701234567', '+9647701234567');
  ok('‎+964 781 111 1111', '+9647811111111');
});

test('invalid inputs rejected', () => {
  assert.equal(normalizePhone('').ok, false);
  assert.equal(normalizePhone('07').ok, false);
  assert.equal(normalizePhone('0770123456789999').ok, false);
  assert.equal(normalizePhone('abc').ok, false);
});

test('landline is not accepted for SMS', () => {
  const r = normalizePhone('+964 1 717 2000'); // رقم أرضي بغداد
  assert.equal(r.ok, false);
});

test('international numbers keep their own country', () => {
  ok('+46 70 123 45 67', '+46701234567');
});
