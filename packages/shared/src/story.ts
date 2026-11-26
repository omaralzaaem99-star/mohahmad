// «حكايتي»: خيارات نموذج القصة وتسمياتها والتحقق منها (نفس القيم في قاعدة البيانات)
import { z } from 'zod';

type Opt<K extends string> = { key: K; label: string };
const opts = <K extends string>(list: Opt<K>[]) => list;

export const STORY_WORLDS = opts([
  { key: 'magic_forest', label: 'الغابة السحرية' },
  { key: 'space_moon', label: 'الفضاء والقمر' },
  { key: 'deep_sea', label: 'أعماق البحر' },
  { key: 'dinosaurs', label: 'مملكة الديناصورات' },
  { key: 'candy_city', label: 'مدينة الحلوى' },
  { key: 'egypt_pyramids', label: 'أهرامات مصر' },
  { key: 'other', label: 'أخرى' },
] as const);

export const STORY_GENDERS = opts([
  { key: 'boy', label: 'ولد' },
  { key: 'girl', label: 'بنت' },
] as const);

export const STORY_LESSONS = opts([
  { key: 'courage', label: 'الشجاعة' },
  { key: 'friendship', label: 'الصداقة' },
  { key: 'honesty', label: 'الصدق' },
  { key: 'helping', label: 'مساعدة الآخرين' },
  { key: 'patience', label: 'الصبر' },
] as const);

export const STORY_STYLES = opts([
  { key: 'cinematic_3d', label: 'سينمائي ثلاثي الأبعاد (مثل بيكسار)' },
  { key: 'watercolor', label: 'ألوان مائية كلاسيكية' },
  { key: 'cartoon', label: 'كرتوني مرح' },
] as const);

export const STORY_OUTFITS = opts([
  { key: 'story', label: 'ملابس تناسب القصة' },
  { key: 'photo', label: 'نفس ملابس الصورة المرفقة' },
] as const);

export const STORY_OCCASIONS = opts([
  { key: 'none', label: 'بدون' },
  { key: 'birthday', label: 'عيد الميلاد' },
  { key: 'dark_fear', label: 'التغلب على الخوف من الظلام' },
  { key: 'doctor', label: 'زيارة الطبيب' },
  { key: 'first_school_day', label: 'أول يوم في الروضة/المدرسة' },
] as const);

export const STORY_RELATIONS = opts([
  { key: 'father', label: 'الأب' },
  { key: 'mother', label: 'الأم' },
  { key: 'brother', label: 'الأخ' },
  { key: 'sister', label: 'الأخت' },
  { key: 'grandfather', label: 'الجد' },
  { key: 'grandmother', label: 'الجدة' },
] as const);

export type StoryWorld = (typeof STORY_WORLDS)[number]['key'];
export type StoryGender = (typeof STORY_GENDERS)[number]['key'];
export type StoryLesson = (typeof STORY_LESSONS)[number]['key'];
export type StoryStyle = (typeof STORY_STYLES)[number]['key'];
export type StoryOutfit = (typeof STORY_OUTFITS)[number]['key'];
export type StoryOccasion = (typeof STORY_OCCASIONS)[number]['key'];
export type StoryRelation = (typeof STORY_RELATIONS)[number]['key'];
export type StoryPreviewStatus = 'none' | 'sent' | 'approved' | 'changes_requested';

export const STORY_LIMITS = {
  childName: 40,
  worldCustom: 120,
  dedication: 250,
  favorites: 200,
  companionName: 40,
  minAge: 3,
  maxAge: 10,
  defaultAge: 6,
  responseNote: 500,
} as const;

const keys = <T extends readonly { key: string }[]>(l: T) => l.map((o) => o.key) as unknown as [T[number]['key'], ...T[number]['key'][]];
const label = (l: readonly { key: string; label: string }[], k: string | null | undefined) => l.find((o) => o.key === k)?.label ?? k ?? '';

export const storyLabels = {
  world: (k: string, custom?: string | null) => (k === 'other' ? `أخرى: ${custom ?? ''}` : label(STORY_WORLDS, k)),
  gender: (k: string) => label(STORY_GENDERS, k),
  lesson: (k: string) => label(STORY_LESSONS, k),
  style: (k: string) => label(STORY_STYLES, k),
  outfit: (k: string) => label(STORY_OUTFITS, k),
  occasion: (k: string) => label(STORY_OCCASIONS, k),
  relation: (k: string | null | undefined) => label(STORY_RELATIONS, k),
  preview: (s: StoryPreviewStatus) =>
    ({ none: 'لم تُرسل معاينة بعد', sent: 'المعاينة بانتظار رد الزبون', approved: 'وافق الزبون — جاهزة للطباعة', changes_requested: 'طلب الزبون تعديلًا' })[s],
};

const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

/** بيانات النموذج كما يرسلها التطبيق (الخادم يعيد التحقق بنفس القواعد) */
export const storyInputSchema = z
  .object({
    child_name: z.string().trim().min(1, 'اكتب اسم الطفل.').max(STORY_LIMITS.childName, `اسم الطفل حتى ${STORY_LIMITS.childName} حرفًا.`),
    world: z.enum(keys(STORY_WORLDS), { message: 'اختر عالم المغامرة.' }),
    world_custom: opt(STORY_LIMITS.worldCustom),
    child_age: z.number().int().min(STORY_LIMITS.minAge).max(STORY_LIMITS.maxAge),
    child_gender: z.enum(keys(STORY_GENDERS)),
    lesson: z.enum(keys(STORY_LESSONS)),
    art_style: z.enum(keys(STORY_STYLES)),
    outfit: z.enum(keys(STORY_OUTFITS)),
    occasion: z.enum(keys(STORY_OCCASIONS)),
    dedication: opt(STORY_LIMITS.dedication),
    companion_relation: z.enum(keys(STORY_RELATIONS)).optional(),
    companion_name: opt(STORY_LIMITS.companionName),
    favorites: opt(STORY_LIMITS.favorites),
  })
  .superRefine((v, ctx) => {
    if (v.world === 'other' && !v.world_custom) ctx.addIssue({ code: 'custom', path: ['world_custom'], message: 'اكتب وصف عالم المغامرة الذي تريده.' });
    if (v.companion_relation && !v.companion_name) ctx.addIssue({ code: 'custom', path: ['companion_name'], message: 'اكتب اسم المرافق من العائلة.' });
  });
export type StoryInput = z.infer<typeof storyInputSchema>;

export const STORY_DEFAULTS: Pick<StoryInput, 'child_age' | 'child_gender' | 'lesson' | 'art_style' | 'outfit' | 'occasion'> = {
  child_age: STORY_LIMITS.defaultAge,
  child_gender: 'boy',
  lesson: 'courage',
  art_style: 'cinematic_3d',
  outfit: 'story',
  occasion: 'none',
};

export interface StorySettings {
  /** متوفر: يستقبل طلبات */
  is_open: boolean;
  /** ظاهر في التطبيق (غير المتوفر الظاهر يبدو باهتًا برسالته) */
  show_in_app: boolean;
  unavailable_note: string | null;
  title: string;
  tagline: string | null;
  intro: string | null;
  cover_path: string | null;
  steps: { title: string; body: string }[];
  faq: { q: string; a: string }[];
  production_note: string | null;
  /** الفقرة التسويقية (مثل باكيج الأغنية على فلاش ميموري) */
  promo_enabled: boolean;
  promo_title: string | null;
  promo_body: string | null;
  promo_image_path: string | null;
  promo_package_id: string | null;
  updated_at: string;
}

export interface StoryPackage {
  id: string;
  name: string;
  description: string | null;
  price_iqd: number;
  features: string[];
  is_active: boolean;
  is_featured: boolean;
  sort: number;
}

export type StorySampleKind = 'image' | 'pdf' | 'video';

/** نموذج من قصص سابقة: صورة أو PDF أو فيديو في حاوية story-samples العامة */
export interface StorySample {
  id: string;
  /** مسار الملف في الحاوية (الاسم تاريخي: قد يكون PDF أو فيديو) */
  image_path: string;
  kind: StorySampleKind;
  label: string | null;
  caption: string | null;
  package_id: string | null;
  cover_path: string | null;
  size_bytes: number | null;
  sort: number;
  is_visible: boolean;
}

/** عناوين مقترحة لملفات الباكيج (النماذج وملفات الطلب) — يمكن كتابة غيرها */
export const STORY_FILE_LABELS = ['كتاب القصة', 'كتاب الألعاب', 'الستيكرات', 'فيديو الأغنية', 'الغلاف'] as const;

export const storySampleKindLabel: Record<StorySampleKind, string> = { image: 'صورة', pdf: 'PDF', video: 'فيديو' };

export interface StoryRequest {
  id: string;
  order_id: string;
  order_item_id: string;
  user_id: string | null;
  package_id: string | null;
  package_name: string;
  price_iqd: number;
  child_name: string;
  child_age: number;
  child_gender: StoryGender;
  world: StoryWorld;
  world_custom: string | null;
  lesson: StoryLesson;
  art_style: StoryStyle;
  outfit: StoryOutfit;
  occasion: StoryOccasion;
  dedication: string | null;
  companion_relation: StoryRelation | null;
  companion_name: string | null;
  favorites: string | null;
  child_photo_file_id: string | null;
  companion_photo_file_id: string | null;
  preview_status: StoryPreviewStatus;
  preview_round: number;
  preview_note: string | null;
  preview_sent_at: string | null;
  customer_response_note: string | null;
  customer_response_at: string | null;
  created_at: string;
}

export interface StoryPreviewFile {
  id: string;
  story_request_id: string;
  path: string;
  name: string;
  mime_type: string;
  size_bytes: number;
  label: string | null;
  sort: number;
  created_at: string;
}
