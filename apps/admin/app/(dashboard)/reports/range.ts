/** فترة التقرير بتوقيت بغداد؛ الافتراضي آخر 30 يومًا */
export function rangeFromParams(sp: { from?: string; to?: string }) {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() + 3 * 3600_000 - 29 * 86400_000).toISOString().slice(0, 10);
  const from = sp.from && re.test(sp.from) ? sp.from : monthAgo;
  const to = sp.to && re.test(sp.to) ? sp.to : today;
  const fromIso = new Date(`${from}T00:00:00+03:00`).toISOString();
  const toIso = new Date(new Date(`${to}T00:00:00+03:00`).getTime() + 86400_000).toISOString();
  return { from, to, fromIso, toIso };
}
