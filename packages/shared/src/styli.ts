// «ستايلي» — المفردات المشتركة بين التطبيق ولوحة التحكم ووظيفة الخادم.
// القيم الإنجليزية هي المخزّنة في قاعدة البيانات (ومطابقة لقيود الجداول)، والعربية للعرض فقط.

export type StyliCategory = 'top' | 'bottom' | 'dress' | 'outerwear' | 'shoes' | 'accessory' | 'headwear' | 'abaya' | 'other';
export type StyliColor =
  | 'black' | 'white' | 'gray' | 'navy' | 'blue' | 'light_blue' | 'red' | 'maroon' | 'pink' | 'purple' | 'green'
  | 'olive' | 'yellow' | 'orange' | 'beige' | 'brown' | 'khaki' | 'cream' | 'gold' | 'silver' | 'multicolor';
export type StyliPattern = 'solid' | 'striped' | 'checked' | 'printed' | 'floral' | 'other';
export type StyliSeason = 'summer' | 'winter' | 'spring' | 'autumn';
export type StyliFormality = 'casual' | 'smart' | 'formal' | 'sport' | 'uniform';
export type StyliOccasion = 'study' | 'outing' | 'occasion' | 'sport' | 'home';
export type StyliModesty = 'standard' | 'hijab' | 'abaya';
export type StyliCity =
  | 'baghdad' | 'basra' | 'mosul' | 'erbil' | 'kirkuk' | 'najaf' | 'karbala' | 'sulaymaniyah' | 'duhok'
  | 'hillah' | 'ramadi' | 'nasiriyah' | 'amarah' | 'kut' | 'diwaniyah' | 'samawah' | 'baqubah' | 'tikrit';

export const STYLI_CATEGORIES: { value: StyliCategory; label: string; icon: string }[] = [
  { value: 'top', label: 'تيشرت / قميص', icon: 'shirt-outline' },
  { value: 'bottom', label: 'بنطلون / تنورة', icon: 'resize-outline' },
  { value: 'dress', label: 'فستان', icon: 'woman-outline' },
  { value: 'abaya', label: 'عباية / دشداشة', icon: 'body-outline' },
  { value: 'outerwear', label: 'جاكيت / معطف', icon: 'snow-outline' },
  { value: 'shoes', label: 'حذاء', icon: 'footsteps-outline' },
  { value: 'headwear', label: 'حجاب / غطاء رأس', icon: 'happy-outline' },
  { value: 'accessory', label: 'إكسسوار', icon: 'watch-outline' },
  { value: 'other', label: 'أخرى', icon: 'ellipsis-horizontal' },
];

export const STYLI_COLORS: { value: StyliColor; label: string; hex: string | null }[] = [
  { value: 'black', label: 'أسود', hex: '#1B1B1B' },
  { value: 'white', label: 'أبيض', hex: '#FFFFFF' },
  { value: 'gray', label: 'رمادي', hex: '#8E9399' },
  { value: 'navy', label: 'كحلي', hex: '#1F2F55' },
  { value: 'blue', label: 'أزرق', hex: '#2F6FD6' },
  { value: 'light_blue', label: 'سمائي', hex: '#9CC7F0' },
  { value: 'red', label: 'أحمر', hex: '#C8302C' },
  { value: 'maroon', label: 'عنابي', hex: '#7A1F2B' },
  { value: 'pink', label: 'وردي', hex: '#EFA3C0' },
  { value: 'purple', label: 'بنفسجي', hex: '#7B4FA8' },
  { value: 'green', label: 'أخضر', hex: '#2E8B57' },
  { value: 'olive', label: 'زيتوني', hex: '#6B7B3A' },
  { value: 'yellow', label: 'أصفر', hex: '#E9C23A' },
  { value: 'orange', label: 'برتقالي', hex: '#E57E2F' },
  { value: 'beige', label: 'بيج', hex: '#D9C3A0' },
  { value: 'brown', label: 'بني', hex: '#7A5233' },
  { value: 'khaki', label: 'خاكي', hex: '#B5A47A' },
  { value: 'cream', label: 'كريمي', hex: '#F3E9D2' },
  { value: 'gold', label: 'ذهبي', hex: '#C9A23A' },
  { value: 'silver', label: 'فضي', hex: '#C0C4C8' },
  { value: 'multicolor', label: 'ملوّن', hex: null },
];

export const STYLI_OCCASIONS: { value: StyliOccasion; label: string; icon: string }[] = [
  { value: 'study', label: 'دوام', icon: 'school-outline' },
  { value: 'outing', label: 'طلعة', icon: 'cafe-outline' },
  { value: 'occasion', label: 'مناسبة', icon: 'sparkles-outline' },
  { value: 'sport', label: 'رياضة', icon: 'basketball-outline' },
  { value: 'home', label: 'بيت', icon: 'home-outline' },
];

export const STYLI_CITIES: { value: StyliCity; label: string }[] = [
  { value: 'baghdad', label: 'بغداد' },
  { value: 'basra', label: 'البصرة' },
  { value: 'mosul', label: 'الموصل' },
  { value: 'erbil', label: 'أربيل' },
  { value: 'kirkuk', label: 'كركوك' },
  { value: 'najaf', label: 'النجف' },
  { value: 'karbala', label: 'كربلاء' },
  { value: 'sulaymaniyah', label: 'السليمانية' },
  { value: 'duhok', label: 'دهوك' },
  { value: 'hillah', label: 'الحلة' },
  { value: 'ramadi', label: 'الرمادي' },
  { value: 'nasiriyah', label: 'الناصرية' },
  { value: 'amarah', label: 'العمارة' },
  { value: 'kut', label: 'الكوت' },
  { value: 'diwaniyah', label: 'الديوانية' },
  { value: 'samawah', label: 'السماوة' },
  { value: 'baqubah', label: 'بعقوبة' },
  { value: 'tikrit', label: 'تكريت' },
];

export const STYLI_REJECT_REASONS: Record<string, string> = {
  PERSON: 'الصورة فيها شخص، فحذفناها. صوّر القطعة لوحدها على السرير أو على علاّقة.',
  NOT_CLOTHING: 'ما بانت قطعة ملابس بالصورة، فحذفناها. صوّر القطعة بوضوح وبإضاءة جيدة.',
  UNREADABLE: 'الصورة غير واضحة، فحذفناها. جرّب صورة أوضح.',
};

export function styliLabel<T extends { value: string; label: string }>(list: T[], value: string | null | undefined): string {
  return list.find((x) => x.value === value)?.label ?? '';
}

export interface StyliProfile {
  gender: 'male' | 'female' | null;
  modesty: StyliModesty;
  city: StyliCity;
  favorite_colors: StyliColor[];
  style_note: string | null;
  notify: boolean;
  last_opened_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StyliItem {
  id: string;
  user_id: string;
  image_path: string;
  status: 'pending' | 'ready' | 'rejected';
  category: StyliCategory | null;
  label: string | null;
  colors: StyliColor[];
  pattern: StyliPattern | null;
  seasons: StyliSeason[];
  formality: StyliFormality | null;
  reject_reason: 'PERSON' | 'NOT_CLOTHING' | 'UNREADABLE' | null;
  user_edited: boolean;
  created_at: string;
  updated_at: string;
}

export interface StyliOutfit {
  id: string;
  user_id: string;
  day: string;
  kind: 'daily' | 'manual';
  occasion: StyliOccasion;
  item_ids: string[];
  title: string;
  explanation: string;
  color_tip: string | null;
  season: StyliSeason;
  liked: boolean | null;
  worn: boolean;
  created_at: string;
  /** صورة التنسيقة على شخصية مجسمة: none (بلا صورة) / pending (تتجهز) / ready / failed (تُعرض صور القطع) */
  look_status?: 'none' | 'pending' | 'ready' | 'failed';
  look_path?: string | null;
}

export interface StyliStatus {
  access: 'OK' | 'OFF' | 'NOT_TESTER' | 'NOT_PRO' | 'AUTH_REQUIRED';
  /** الجهاز كما شافه الخادم (ios = إعدادات آيفون) */
  platform?: 'ios' | 'other';
  min_items: number;
  min_tops?: number;
  min_bottoms?: number;
  min_shoes?: number;
  max_items?: number;
  daily_uploads?: number;
  daily_outfits?: number;
  outfits_left?: number;
  notify_time?: string;
  notify_enabled?: boolean;
  counts?: { total: number; ready: number; pending: number; tops: number; bottoms: number; one_piece: number; shoes: number; today: number };
  ready?: boolean;
  profile?: StyliProfile | null;
  today?: StyliOutfit | null;
}
