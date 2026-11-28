import 'react-native-url-polyfill/auto';
import { AppState, Platform } from 'react-native';
import { createClient } from '@supabase/supabase-js';
import { env } from './env';
import { LargeSecureStore } from './secureStorage';

export const supabase = createClient(env.supabaseUrl || 'https://not-configured.invalid', env.supabaseKey || 'missing', {
  auth: {
    storage: Platform.OS === 'web' ? undefined : new LargeSecureStore(),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
  // آيفون فقط: الخادم يطبّق إعدادات آيفون (مثل «ستايلي» بدون شرط Pro، لأن Apple تفرض الشراء داخل التطبيق للميزات الرقمية).
  // الويب والأندرويد بلا ترويسة (وبالويب تجنّبًا لمشاكل CORS).
  global: { headers: Platform.OS === 'ios' ? { 'x-retaj-platform': 'ios' } : {} },
});

// تجديد الجلسة فقط والتطبيق في الواجهة — إرشادات Supabase لـ React Native.
// الجلسة الصالحة تُستعاد عند الفتح فلا نطلب رمزًا جديدًا كل مرة.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

export function publicImageUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  return supabase.storage.from('catalog').getPublicUrl(path).data.publicUrl;
}

/** رابط عام لنماذج «حكايتي» (حاوية story-samples العامة: صور وPDF وفيديو) */
export function storySampleUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return supabase.storage.from('story-samples').getPublicUrl(path).data.publicUrl;
}

/** رابط موقّع لملف معاينة «حكايتي» (يظهر لصاحب الطلب بعد إرسال المعاينة فقط) */
export async function signedStoryPreviewUrl(path: string, seconds = 300): Promise<string> {
  const { data, error } = await supabase.storage.from('story-previews').createSignedUrl(path, seconds);
  if (error || !data) throw error ?? new Error('SIGN_FAILED');
  return data.signedUrl;
}

/** رابط موقّع قصير للملفات الخاصة — لا يُخزَّن ولا يُسجَّل */
export async function signedFileUrl(path: string, seconds = 60): Promise<string> {
  const { data, error } = await supabase.storage.from('customer-files').createSignedUrl(path, seconds);
  if (error || !data) throw error ?? new Error('SIGN_FAILED');
  return data.signedUrl;
}
