// اختبار التحقق من توقيع SwiftPay (يعمل في Node بدون Deno):
//   node --import tsx --test supabase/functions/_shared/swiftpay.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { eventKey, hmacSha256Hex, invoiceBody, parseSignatureHeader, readInvoiceResponse, verifySwiftPaySignature } from './swiftpay.ts';

const secret = 'whsec_test_1234567890abcdef';
const body = JSON.stringify({ event: 'invoice.paid', data: { paymentId: 'p1', amount: '50000', invoiceId: 'inv_1', isLive: false } });
const now = 1_795_000_000;
// نفس طريقة مثال Node في توثيق SwiftPay (crypto.createHmac)
const sign = (t: number, raw = body, key = secret) => createHmac('sha256', key).update(`${t}.${raw}`).digest('hex');

test('HMAC matches Node crypto (the docs example)', async () => {
  assert.equal(await hmacSha256Hex(secret, `${now}.${body}`), sign(now));
});

test('accepts a valid signature', async () => {
  assert.equal(await verifySwiftPaySignature(secret, `t=${now},v1=${sign(now)}`, body, now + 10), 'ok');
});

test('accepts when one of several v1 values matches (secret rotation)', async () => {
  const header = `t=${now},v1=${'0'.repeat(64)},v1=${sign(now)}`;
  assert.equal(await verifySwiftPaySignature(secret, header, body, now), 'ok');
});

test('rejects a changed body (amount tampered)', async () => {
  const tampered = body.replace('50000', '5000000');
  assert.equal(await verifySwiftPaySignature(secret, `t=${now},v1=${sign(now)}`, tampered, now), 'mismatch');
});

test('rejects a wrong secret', async () => {
  assert.equal(await verifySwiftPaySignature(secret, `t=${now},v1=${sign(now, body, 'whsec_other')}`, body, now), 'mismatch');
});

test('rejects timestamps older or newer than 5 minutes (replay)', async () => {
  assert.equal(await verifySwiftPaySignature(secret, `t=${now},v1=${sign(now)}`, body, now + 301), 'expired');
  assert.equal(await verifySwiftPaySignature(secret, `t=${now},v1=${sign(now)}`, body, now - 301), 'expired');
});

test('rejects missing or malformed headers', async () => {
  assert.equal(await verifySwiftPaySignature(secret, null, body, now), 'missing');
  assert.equal(await verifySwiftPaySignature(secret, 'v1=abc', body, now), 'missing');
  assert.equal(parseSignatureHeader(`t=${now},v1=xyz`), null);
});

test('event key is stable per event and payment', async () => {
  const data = { paymentId: 'p1', invoiceId: 'inv_1' };
  assert.equal(await eventKey('invoice.paid', data, body), 'invoice.paid:p1');
  assert.notEqual(await eventKey('payment.succeeded', data, body), await eventKey('invoice.paid', data, body));
  assert.match(await eventKey('x', {}, body), /^x:sha256:[0-9a-f]{32}$/);
});

test('invoice body sends the amount as an integer string', () => {
  const b = invoiceBody({ title: 'طلب RT-1', amount_iqd: 12500, customer_name: 'علي', customer_phone: '+9647801234567', payment_id: 'abc' });
  assert.deepEqual(b.items, [{ description: 'طلب RT-1', quantity: 1, unitPrice: '12500' }]);
  assert.equal(b.notes, 'retaj:abc');
});

test('reads the invoice response from the docs example', () => {
  const r = readInvoiceResponse({ invoice: { id: 'cmptoobsi0007', isLive: false, status: 'SENT' }, payPage: { url: 'https://swiftpayiq.com/pay?slug=1tinjslkqp' } });
  assert.deepEqual(r, { invoiceId: 'cmptoobsi0007', payUrl: 'https://swiftpayiq.com/pay?slug=1tinjslkqp', isLive: false });
  assert.equal(readInvoiceResponse({ invoice: { id: 'x' }, payPage: { url: 'http://evil' } }).payUrl, null);
});
