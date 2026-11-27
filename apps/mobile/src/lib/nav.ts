import { Alert, Linking, Platform } from 'react-native';
import { router } from 'expo-router';
import type { Banner, Category } from '@retaj/shared';

export const SECTION_CLOSED_BODY = 'هذا القسم لا يستقبل طلبات حاليًا. تابعنا، سيعود قريبًا.';

/** رسالة قصيرة تعمل على الجوال والموقع (Alert لا يظهر في متصفح الويب) */
export function showNotice(title: string, body?: string) {
  if (Platform.OS === 'web') globalThis.alert?.(body ? `${title}\n\n${body}` : title);
  else Alert.alert(title, body);
}

/** رسالة القسم غير المتوفر كما كتبها المكتب في الإعدادات */
export function showSectionClosed(name: string, note?: string | null) {
  showNotice(`${name} غير متوفر حاليًا`, note?.trim() || SECTION_CLOSED_BODY);
}

/** فتح قسم من الشبكة أو الأقسام: غير المتوفر يعرض رسالته بدل الدخول */
export function openSection(c: Pick<Category, 'kind' | 'slug' | 'name' | 'is_available' | 'unavailable_note'>) {
  if (c.is_available === false) return showSectionClosed(c.name, c.unavailable_note);
  openCategory(c);
}

export function openCategory(c: Pick<Category, 'kind' | 'slug'>) {
  if (c.kind === 'print') router.push('/print');
  else if (c.kind === 'booklets') router.push('/booklets');
  else router.push({ pathname: '/category/[slug]', params: { slug: c.slug } });
}

export function openBanner(b: Pick<Banner, 'link_type' | 'link_value'>, categories: Category[] = []) {
  switch (b.link_type) {
    case 'print':
      return router.push('/print');
    case 'category': {
      const c = categories.find((x) => x.slug === b.link_value);
      if (c) openSection(c);
      return;
    }
    case 'product':
      if (b.link_value) router.push({ pathname: '/product/[id]', params: { id: b.link_value } });
      return;
    case 'url':
      if (b.link_value && /^https:\/\//.test(b.link_value)) Linking.openURL(b.link_value);
      return;
  }
}

export function openWhatsApp(number: string, text?: string) {
  const digits = number.replace(/\D/g, '').replace(/^0+/, '');
  const url = `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
  Linking.openURL(url).catch(() => undefined);
}

export function callPhone(number: string) {
  Linking.openURL(`tel:${number.replace(/[^\d+]/g, '')}`).catch(() => undefined);
}
