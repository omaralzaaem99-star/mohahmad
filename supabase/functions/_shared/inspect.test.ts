// اختبار منطق فحص الملفات (يعمل في Node بدون Deno):
//   node --import tsx --test supabase/functions/_shared/inspect.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { inspectBytes, sniffMime } from './inspect.ts';

const load = (b: Uint8Array) => PDFDocument.load(b, { ignoreEncryption: false, updateMetadata: false });

async function makePdf(pages: number) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([595, 842]);
  return doc.save({ useObjectStreams: false });
}

test('counts PDF pages', async () => {
  const r = await inspectBytes(await makePdf(7), 'application/pdf', load);
  assert.deepEqual(r, { page_count: 7, is_encrypted: false, is_corrupt: false, inspect_error: null });
});

test('detects encrypted PDF (trailer /Encrypt)', async () => {
  const bytes = await makePdf(2);
  const text = new TextDecoder('latin1').decode(bytes).replace('trailer\n<<', 'trailer\n<<\n/Encrypt 1 0 R');
  const r = await inspectBytes(new Uint8Array([...text].map((c) => c.charCodeAt(0))), 'application/pdf', load);
  assert.equal(r.is_encrypted, true);
  assert.equal(r.page_count, null);
});

test('truncated PDF is corrupt', async () => {
  const bytes = (await makePdf(3)).slice(0, 60);
  const r = await inspectBytes(bytes, 'application/pdf', load);
  assert.equal(r.is_corrupt, true);
});

test('renamed file (PNG declared as PDF) is rejected', async () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.equal(sniffMime(png), 'image/png');
  const r = await inspectBytes(png, 'application/pdf', load);
  assert.equal(r.inspect_error, 'CONTENT_MISMATCH');
});

test('image counts as one page', async () => {
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const r = await inspectBytes(jpg, 'image/jpeg', load);
  assert.equal(r.page_count, 1);
});

test('docx page count is not guessed', async () => {
  const fakeDocx = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new TextEncoder().encode('....word/document.xml....')]);
  const r = await inspectBytes(fakeDocx, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', load);
  assert.deepEqual(r, { page_count: null, is_encrypted: false, is_corrupt: false, inspect_error: null });
  const zipNotDocx = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
  const r2 = await inspectBytes(zipNotDocx, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', load);
  assert.equal(r2.inspect_error, 'NOT_A_DOCX');
});
