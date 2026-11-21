import { Linking } from 'react-native';
import { router } from 'expo-router';
import type { Banner, Category } from '@retaj/shared';

export function openCategory(c: Pick<Category, 'kind' | 'slug'>) {
  if (c.kind === 'print') router.push('/print');
  else if (c.kind === 'booklets') router.push('/booklets');
  else router.push({ pathname: '/category/[slug]', params: { slug: c.slug } });
}

export function openBanner(b: Banner, categories: Category[] = []) {
  switch (b.link_type) {
    case 'print':
      return router.push('/print');
    case 'category': {
      const c = categories.find((x) => x.slug === b.link_value);
      if (c) openCategory(c);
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
