/** رابط عام لصور الكتالوج (حاوية catalog العامة). يعمل في الخادم والمتصفح. */
export function publicUrl(path: string | null | undefined) {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/catalog/${path}`;
}

/** رابط عام لملفات نماذج «حكايتي» (حاوية story-samples العامة: صور وPDF وفيديو). */
export function storySampleUrl(path: string | null | undefined) {
  if (!path) return null;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/story-samples/${path}`;
}
