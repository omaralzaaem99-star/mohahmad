// «ستايلي» في التطبيق: الحالة، الخزانة، التنسيقات، رفع الصور وطلب الذكاء الاصطناعي.
// الصور في حاوية خاصة (styli/{uid}/...) وتُعرض بروابط موقّتة؛ المفتاح والذكاء الاصطناعي على الخادم فقط.
import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  toArabicError,
  type StyliCategory,
  type StyliColor,
  type StyliFormality,
  type StyliItem,
  type StyliOccasion,
  type StyliOutfit,
  type StyliProfile,
  type StyliSeason,
  type StyliStatus,
} from '@retaj/shared';
import { env } from './env';
import { supabase } from './supabase';
import { useAuth } from './auth';
import { uuid } from './uuid';

const BUCKET = 'styli';
/** لون أيقونة ستايلي في «الخدمات» و«الأقسام» */
export const STYLI_TINT = '#7B4FA8';
const MAX_BYTES = 3 * 1024 * 1024;

export const styliKeys = {
  status: (uid?: string) => ['styli', 'status', uid] as const,
  items: (uid?: string) => ['styli', 'items', uid] as const,
  outfits: (uid?: string) => ['styli', 'outfits', uid] as const,
  urls: (paths: string[]) => ['styli', 'urls', paths] as const,
};

export function useStyliStatus() {
  const { user } = useAuth();
  return useQuery({
    queryKey: styliKeys.status(user?.id),
    enabled: !!user,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('styli_status');
      if (error) throw error;
      return data as StyliStatus;
    },
  });
}

export function useStyliItems(enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: styliKeys.items(user?.id),
    enabled: !!user && enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('styli_items').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as StyliItem[];
    },
  });
}

export function useStyliOutfits(enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: styliKeys.outfits(user?.id),
    enabled: !!user && enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('styli_outfits').select('*').order('created_at', { ascending: false }).limit(12);
      if (error) throw error;
      return (data ?? []) as StyliOutfit[];
    },
  });
}

/** روابط موقّتة (ساعة) لصور الطالب نفسه — الحاوية خاصة ولا يقرأها غيره */
export function useStyliUrls(paths: string[]) {
  const sorted = [...new Set(paths)].sort();
  return useQuery({
    queryKey: styliKeys.urls(sorted),
    enabled: sorted.length > 0,
    staleTime: 45 * 60_000,
    queryFn: async () => {
      const out: Record<string, string> = {};
      for (let i = 0; i < sorted.length; i += 100) {
        const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(sorted.slice(i, i + 100), 3600);
        if (error) throw error;
        for (const r of data ?? []) if (r.path && r.signedUrl) out[r.path] = r.signedUrl;
      }
      return out;
    },
  });
}

/** ما دامت صورة تنسيقة تتجهز: نحدّث الحالة والتنسيقات كل 12 ثانية (بلا إعادة تحميل الخزانة) */
export function useStyliLookPolling(active: boolean) {
  const qc = useQueryClient();
  const { user } = useAuth();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => {
      qc.invalidateQueries({ queryKey: styliKeys.status(user?.id) });
      qc.invalidateQueries({ queryKey: styliKeys.outfits(user?.id) });
    }, 12_000);
    return () => clearInterval(t);
  }, [active, qc, user?.id]);
}

export function useStyliRefresh() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return () => {
    qc.invalidateQueries({ queryKey: styliKeys.status(user?.id) });
    qc.invalidateQueries({ queryKey: styliKeys.items(user?.id) });
    qc.invalidateQueries({ queryKey: styliKeys.outfits(user?.id) });
  };
}

/** رسالة عربية لخطأ من وظيفة الخادم أو من قاعدة البيانات */
export async function styliError(err: unknown, data?: { code?: string } | null): Promise<string> {
  let code = data?.code;
  const ctx = (err as { context?: { json?: () => Promise<unknown> } } | null)?.context;
  if (!code && ctx?.json) code = ((await ctx.json().catch(() => ({}))) as { code?: string }).code;
  const fallback = 'تعذر إكمال الطلب. حاول مرة ثانية.';
  if (code) return toArabicError({ message: code }, fallback);
  return toArabicError(err, fallback);
}

async function invoke<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T & { ok: boolean; code?: string }>('styli', { body });
  if (error || !data?.ok) throw new Error(await styliError(error, data));
  return data;
}

export async function touchStyli() {
  await supabase.rpc('styli_touch');
}

export async function saveStyliProfile(p: Pick<StyliProfile, 'gender' | 'modesty' | 'city' | 'favorite_colors' | 'style_note' | 'notify'>) {
  const { error } = await supabase.rpc('styli_save_profile', {
    p_gender: p.gender,
    p_modesty: p.gender === 'female' ? p.modesty : 'standard',
    p_city: p.city,
    p_favorite_colors: p.favorite_colors,
    p_style_note: p.style_note?.trim() || null,
    p_notify: p.notify,
  });
  if (error) throw new Error(toArabicError(error, 'تعذر حفظ ملف أسلوبك.'));
}

export interface PickedPhoto {
  uri: string;
  mimeType?: string | null;
  fileSize?: number | null;
}

/** يرفع صورة قطعة لمجلد الطالب، يسجّلها، ثم يطلب تصنيفها. يرجّع القطعة بعد التصنيف. */
export async function addStyliPhoto(photo: PickedPhoto, onStage?: (stage: 'uploading' | 'tagging') => void): Promise<StyliItem> {
  if (photo.fileSize && photo.fileSize > MAX_BYTES) throw new Error('الصورة كبيرة (أكثر من 3 م.ب). صوّرها من جديد أو اختر صورة أصغر.');
  const { data: s } = await supabase.auth.getSession();
  const session = s.session;
  if (!session) throw new Error('سجّل الدخول أولًا.');
  const mime = photo.mimeType === 'image/png' ? 'image/png' : photo.mimeType === 'image/webp' ? 'image/webp' : 'image/jpeg';
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const path = `${session.user.id}/${uuid()}.${ext}`;

  onStage?.('uploading');
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${env.supabaseUrl}/storage/v1/object/${BUCKET}/${path}`);
    xhr.setRequestHeader('Authorization', `Bearer ${session.access_token}`);
    xhr.setRequestHeader('apikey', env.supabaseKey);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else if (xhr.status === 413 || /size/i.test(xhr.responseText)) reject(new Error('الصورة أكبر من المسموح (3 م.ب).'));
      else if (xhr.status === 415 || /mime/i.test(xhr.responseText)) reject(new Error('نقبل صور JPG وPNG فقط.'));
      else reject(new Error('تعذر رفع الصورة. حاول مرة ثانية.'));
    };
    xhr.onerror = () => reject(new Error('انقطع الاتصال أثناء الرفع. أعد المحاولة.'));
    const form = new FormData();
    form.append('cacheControl', '3600');
    form.append('', { uri: photo.uri, name: `item.${ext}`, type: mime } as unknown as Blob);
    xhr.send(form);
  });

  const { data: id, error } = await supabase.rpc('styli_add_item', { p_image_path: path });
  if (error || !id) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw new Error(toArabicError(error, 'تعذر إضافة القطعة.'));
  }
  onStage?.('tagging');
  return tagStyliItem(id as string);
}

export async function tagStyliItem(id: string): Promise<StyliItem> {
  const r = await invoke<{ item: StyliItem }>({ action: 'tag', item_id: id });
  return r.item;
}

export async function updateStyliItem(
  item: StyliItem,
  p: { category: StyliCategory; label: string; colors: StyliColor[]; formality: StyliFormality; seasons: StyliSeason[] },
) {
  const { error } = await supabase.rpc('styli_update_item', {
    p_id: item.id,
    p_category: p.category,
    p_label: p.label,
    p_colors: p.colors,
    p_pattern: item.pattern ?? 'other',
    p_formality: p.formality,
    p_seasons: p.seasons,
  });
  if (error) throw new Error(toArabicError(error, 'تعذر حفظ التعديل.'));
}

export async function deleteStyliItem(item: Pick<StyliItem, 'id' | 'image_path'>) {
  const { error } = await supabase.from('styli_items').delete().eq('id', item.id);
  if (error) throw new Error(toArabicError(error, 'تعذر حذف القطعة.'));
  await supabase.storage.from(BUCKET).remove([item.image_path]);
}

export async function requestStyliOutfit(occasion: StyliOccasion): Promise<StyliOutfit> {
  const r = await invoke<{ outfit: StyliOutfit }>({ action: 'outfit', occasion });
  return r.outfit;
}

export async function markStyliOutfit(id: string, p: { liked?: boolean; worn?: boolean }) {
  const { error } = await supabase.rpc('styli_mark_outfit', { p_id: id, p_liked: p.liked ?? null, p_worn: p.worn ?? null });
  if (error) throw new Error(toArabicError(error));
}

// ترتيب القطع في صورة التنسيقة: من الرأس للقدم
const ORDER: Record<string, number> = { headwear: 0, outerwear: 1, top: 2, dress: 3, abaya: 3, bottom: 4, shoes: 5, accessory: 6, other: 7 };
export function sortOutfitItems(items: StyliItem[]): StyliItem[] {
  return [...items].sort((a, b) => (ORDER[a.category ?? 'other'] ?? 9) - (ORDER[b.category ?? 'other'] ?? 9));
}
