// فحص محتوى الملف بدون الاعتماد على امتداده أو نوعه المعلن من الجهاز.
// منطق نقي قابل للاختبار: يأخذ البايتات ودالة تحميل PDF (pdf-lib) من الخارج.

export type InspectResult = {
  page_count: number | null;
  is_encrypted: boolean;
  is_corrupt: boolean;
  inspect_error: string | null;
};

export type PdfLoader = (bytes: Uint8Array) => Promise<{ getPageCount(): number }>;

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function sniffMime(b: Uint8Array): string | null {
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return 'application/pdf'; // %PDF-
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) return 'application/zip';
  return null;
}

function containsAscii(b: Uint8Array, needle: string): boolean {
  const n = new TextEncoder().encode(needle);
  outer: for (let i = 0; i <= b.length - n.length; i++) {
    for (let j = 0; j < n.length; j++) if (b[i + j] !== n[j]) continue outer;
    return true;
  }
  return false;
}

export async function inspectBytes(bytes: Uint8Array, declaredMime: string, loadPdf: PdfLoader): Promise<InspectResult> {
  const sniffed = sniffMime(bytes);
  const base: InspectResult = { page_count: null, is_encrypted: false, is_corrupt: false, inspect_error: null };

  if (declaredMime === 'application/pdf') {
    if (sniffed !== 'application/pdf') return { ...base, is_corrupt: true, inspect_error: 'CONTENT_MISMATCH' };
    try {
      const doc = await loadPdf(bytes);
      const pages = doc.getPageCount();
      if (!pages || pages < 1) return { ...base, is_corrupt: true, inspect_error: 'NO_PAGES' };
      return { ...base, page_count: pages };
    } catch (e) {
      const msg = String((e as Error)?.message ?? e).toLowerCase();
      const name = String((e as Error)?.name ?? '');
      if (name === 'EncryptedPDFError' || msg.includes('encrypted')) return { ...base, is_encrypted: true, inspect_error: 'ENCRYPTED' };
      return { ...base, is_corrupt: true, inspect_error: 'UNREADABLE_PDF' };
    }
  }

  if (declaredMime === 'image/jpeg' || declaredMime === 'image/png') {
    if (sniffed !== declaredMime) return { ...base, is_corrupt: true, inspect_error: 'CONTENT_MISMATCH' };
    return { ...base, page_count: 1 };
  }

  if (declaredMime === DOCX) {
    // DOCX ملف ZIP يحتوي word/document.xml. عدد الصفحات يحتاج تحويلًا موثوقًا،
    // لذلك لا نخمّنه: يبقى null ويذهب الطلب لمراجعة السعر.
    if (sniffed !== 'application/zip' || !containsAscii(bytes, 'word/document.xml')) {
      return { ...base, is_corrupt: true, inspect_error: 'NOT_A_DOCX' };
    }
    if (containsAscii(bytes, 'EncryptedPackage')) return { ...base, is_encrypted: true, inspect_error: 'ENCRYPTED' };
    return base;
  }

  return { ...base, is_corrupt: true, inspect_error: 'UNSUPPORTED_TYPE' };
}
