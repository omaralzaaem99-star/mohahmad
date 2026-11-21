import { z } from 'zod';
import type { CountryCode } from 'libphonenumber-js';
import { normalizePhone } from './phone';
import { parsePageRange } from './pageRange';
import { toAsciiDigits } from './digits';
import { storyInputSchema } from './story';

const msg = (message: string) => ({ message });

// ---------------------------------------------------------------------
// المصادقة والحساب
// ---------------------------------------------------------------------
export const phoneSchema = (country: CountryCode = 'IQ') =>
  z.string().transform((raw, ctx) => {
    const r = normalizePhone(raw, country);
    if (!r.ok) {
      ctx.addIssue({
        code: 'custom',
        message:
          r.error === 'EMPTY'
            ? 'اكتب رقم هاتفك.'
            : r.error === 'NOT_MOBILE'
              ? 'هذا ليس رقم موبايل. اكتب رقمًا يستقبل الرسائل.'
              : 'رقم الهاتف غير صحيح. مثال: 0770 123 4567',
      });
      return z.NEVER;
    }
    return r.e164;
  });

export const otpSchema = (length = 6) =>
  z
    .string()
    .transform((v) => toAsciiDigits(v).replace(/\D/g, ''))
    .refine((v) => v.length === length, msg(`الرمز مكوّن من ${length} أرقام.`));

export const fullNameSchema = z
  .string()
  .transform((v) => v.replace(/\s+/g, ' ').trim())
  .refine((v) => v.length >= 2, msg('اكتب اسمك الكامل.'))
  .refine((v) => v.length <= 80, msg('الاسم طويل جدًا.'));

export const completeProfileSchema = z.object({
  full_name: fullNameSchema,
  accept_terms: z.literal(true, msg('يجب الموافقة على الشروط وسياسة الخصوصية.')),
});

export const addressSchema = z.object({
  label: z.string().trim().max(40).optional().nullable(),
  recipient_name: fullNameSchema,
  recipient_phone: phoneSchema(),
  zone_id: z.string().uuid(msg('اختر المنطقة.')),
  address_line: z.string().trim().min(3, msg('اكتب العنوان بالتفصيل.')).max(300),
  landmark: z.string().trim().max(200).optional().nullable(),
  lat: z.number().min(-90).max(90).optional().nullable(),
  lng: z.number().min(-180).max(180).optional().nullable(),
  is_default: z.boolean().optional(),
});
export type AddressInput = z.input<typeof addressSchema>;

// ---------------------------------------------------------------------
// الطباعة والسلة والطلب
// ---------------------------------------------------------------------
export const printConfigSchema = z.object({
  paper_size: z.enum(['A4', 'A3']),
  color_mode: z.enum(['bw', 'color']),
  sides: z.enum(['single', 'double']),
  paper_type: z.string().min(1),
  copies: z.number().int().min(1, msg('نسخة واحدة على الأقل.')).max(500, msg('500 نسخة كحد أقصى.')),
  page_range: z.string().max(200).optional().nullable(),
  finishing: z.array(z.string()).max(5).optional(),
});

export function validatePageRangeFor(pageCount: number | null) {
  return (v: string | null | undefined) => {
    if (!v || !v.trim()) return null;
    const r = parsePageRange(v, pageCount);
    if (r.ok) return null;
    if (r.error === 'OUT_OF_BOUNDS') return `الملف فيه ${pageCount} صفحة فقط.`;
    if (r.error === 'REVERSED') return 'اكتب النطاق من الأصغر للأكبر، مثل 3-7.';
    return 'صيغة غير صحيحة. مثال: 1-5,8,10';
  };
}

const fieldsSchema = z
  .object({
    title: z.string().trim().max(200).optional(),
    due_date: z.string().max(40).optional(),
    occasion: z.string().trim().max(80).optional(),
    card_text: z.string().trim().max(300).optional(),
    details: z.string().trim().max(500).optional(),
    size: z.string().trim().max(60).optional(),
    report_type: z.string().trim().max(80).optional(),
  })
  .partial();

export const orderItemSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('product'),
    product_id: z.string().uuid(),
    variant_id: z.string().uuid().optional().nullable(),
    quantity: z.number().int().min(1).max(1000),
    selected_options: z.array(z.string()).max(10).optional(),
    fields: fieldsSchema.optional(),
    file_ids: z.array(z.string().uuid()).max(5).optional(),
    notes: z.string().max(1000).optional(),
  }),
  z.object({
    kind: z.literal('print'),
    file_id: z.string().uuid(),
    print_config: printConfigSchema,
    notes: z.string().max(1000).optional(),
  }),
  z.object({
    kind: z.literal('service'),
    service_id: z.string().uuid(),
    quantity: z.number().int().min(1).max(1000),
    option_ids: z.array(z.string().uuid()).max(10).optional(),
    fields: fieldsSchema.optional(),
    file_ids: z.array(z.string().uuid()).max(10).optional(),
    notes: z.string().max(1000).optional(),
  }),
  z.object({
    kind: z.literal('story'),
    package_id: z.string().uuid(),
    story: storyInputSchema,
    child_photo_id: z.string().uuid().optional().nullable(),
    companion_photo_id: z.string().uuid().optional().nullable(),
    notes: z.string().max(1000).optional(),
  }),
]);
export type OrderItemPayload = z.infer<typeof orderItemSchema>;

export const placeOrderSchema = z
  .object({
    idempotency_key: z.string().uuid(),
    fulfillment: z.enum(['pickup', 'delivery']),
    payment_method: z.enum(['cod', 'online']),
    address_id: z.string().uuid().optional().nullable(),
    address: z
      .object({
        recipient_name: z.string(),
        recipient_phone: z.string(),
        zone_id: z.string().uuid(),
        address_line: z.string(),
        landmark: z.string().optional().nullable(),
        lat: z.number().optional().nullable(),
        lng: z.number().optional().nullable(),
      })
      .optional()
      .nullable(),
    recipient_name: z.string().max(80).optional(),
    recipient_phone: z.string().regex(/^\+[1-9]\d{6,14}$/).optional(),
    customer_notes: z.string().max(1000).optional().nullable(),
    items: z.array(orderItemSchema).min(1, msg('السلة فارغة.')).max(50),
  })
  .refine((v) => v.fulfillment === 'pickup' || !!v.address_id || !!v.address, msg('اختر عنوان التوصيل.'));
export type PlaceOrderPayload = z.infer<typeof placeOrderSchema>;

export const messageSchema = z.object({
  body: z.string().trim().min(1, msg('اكتب رسالتك.')).max(2000, msg('الرسالة طويلة جدًا.')),
});

export const cancelSchema = z.object({
  reason: z.string().trim().min(3, msg('اكتب سبب الإلغاء.')).max(500),
});

// ---------------------------------------------------------------------
// لوحة الإدارة
// ---------------------------------------------------------------------
const iqd = z.coerce.number().int(msg('المبلغ عدد صحيح بالدينار.')).min(0, msg('المبلغ لا يكون سالبًا.'));
const iqdOptional = z.preprocess((v) => (v === '' || v == null ? null : v), iqd.nullable());

export const extraOptionSchema = z.object({
  code: z.string().trim().regex(/^[a-z0-9_]{2,30}$/, msg('رمز إنجليزي صغير بدون فراغات، مثل spiral')),
  label: z.string().trim().min(2).max(60),
  price_iqd: iqd,
});

export const productFormSchema = z
  .object({
    category_id: z.string().uuid(msg('اختر القسم.')),
    name: z.string().trim().min(2, msg('اكتب اسم المنتج.')).max(150),
    description: z.string().trim().max(2000).optional().nullable(),
    pricing_mode: z.enum(['fixed', 'quote']),
    price_iqd: iqdOptional,
    track_stock: z.boolean(),
    low_stock_threshold: z.coerce.number().int().min(0).default(5),
    has_variants: z.boolean(),
    extra_options: z.array(extraOptionSchema).max(10).default([]),
    request_fields: z.array(z.enum(['occasion', 'card_text', 'due_date', 'reference_image'])).default([]),
    stage_id: z.string().uuid().optional().nullable(),
    grade_id: z.string().uuid().optional().nullable(),
    subject_id: z.string().uuid().optional().nullable(),
    teacher_name: z.string().trim().max(80).optional().nullable(),
    author: z.string().trim().max(80).optional().nullable(),
    is_featured: z.boolean(),
    is_visible: z.boolean(),
    sort: z.coerce.number().int().default(0),
  })
  .refine((v) => v.pricing_mode === 'quote' || v.price_iqd != null, {
    message: 'اكتب السعر أو اختر «عرض سعر».',
    path: ['price_iqd'],
  });

export const variantFormSchema = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.string().trim().max(30).optional().nullable(),
  color_hex: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null)),
  size: z.string().trim().max(30).optional().nullable(),
  sku: z.string().trim().max(40).optional().nullable(),
  price_iqd: iqdOptional,
  is_active: z.boolean(),
});

export const serviceFormSchema = z
  .object({
    category_id: z.string().uuid(),
    name: z.string().trim().min(2).max(150),
    description: z.string().trim().max(2000).optional().nullable(),
    pricing_mode: z.enum(['fixed', 'quote']),
    base_price_iqd: iqdOptional,
    requires_visit: z.boolean(),
    visit_note: z.string().trim().max(200).optional().nullable(),
    requires_file: z.boolean(),
    allows_files: z.boolean(),
    needs_due_date: z.boolean(),
    needs_title: z.boolean(),
    max_quantity: z.coerce.number().int().min(1).max(1000),
    is_visible: z.boolean(),
    sort: z.coerce.number().int().default(0),
  })
  .refine((v) => v.pricing_mode === 'quote' || v.base_price_iqd != null, {
    message: 'اكتب السعر أو اختر «عرض سعر».',
    path: ['base_price_iqd'],
  });

export const printRuleFormSchema = z.discriminatedUnion('rule_type', [
  z.object({
    rule_type: z.literal('print'),
    paper_size: z.enum(['A4', 'A3']),
    color_mode: z.enum(['bw', 'color']),
    sides: z.enum(['single', 'double']),
    paper_type: z.string().trim().regex(/^[a-z0-9_]{2,30}$/, msg('رمز إنجليزي صغير، مثل normal')),
    paper_type_label: z.string().trim().min(2).max(60),
    basis: z.enum(['per_page', 'per_sheet']),
    unit_price_iqd: iqd,
    min_charge_iqd: iqd.default(0),
    is_active: z.boolean(),
    sort: z.coerce.number().int().default(0),
  }),
  z.object({
    rule_type: z.literal('finishing'),
    code: z.string().trim().regex(/^[a-z0-9_]{2,30}$/, msg('رمز إنجليزي صغير، مثل spiral')),
    label: z.string().trim().min(2).max(60),
    basis: z.enum(['per_copy', 'per_order']),
    unit_price_iqd: iqd,
    min_charge_iqd: iqd.default(0),
    is_active: z.boolean(),
    sort: z.coerce.number().int().default(0),
  }),
]);

export const zoneFormSchema = z.object({
  governorate: z.string().trim().min(2).max(40),
  area: z.string().trim().min(2).max(60),
  fee_iqd: iqd,
  eta_note: z.string().trim().max(80).optional().nullable(),
  is_active: z.boolean(),
  sort: z.coerce.number().int().default(0),
});

export const bannerFormSchema = z.object({
  title: z.string().trim().min(2).max(80),
  subtitle: z.string().trim().max(140).optional().nullable(),
  link_type: z.enum(['none', 'category', 'product', 'print', 'url']),
  link_value: z.string().trim().max(300).optional().nullable(),
  starts_at: z.string().optional().nullable(),
  ends_at: z.string().optional().nullable(),
  is_active: z.boolean(),
  sort: z.coerce.number().int().default(0),
});

const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, msg('لون بصيغة #RRGGBB'));
export const settingsFormSchema = z.object({
  name: z.string().trim().min(2).max(60),
  slogan: z.string().trim().max(120).optional().nullable(),
  primary_color: hex,
  accent_color: hex,
  phone: z.string().trim().max(20).optional().nullable(),
  whatsapp: z.string().trim().max(20).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  map_url: z.string().trim().url().optional().nullable().or(z.literal('').transform(() => null)),
  pickup_enabled: z.boolean(),
  delivery_enabled: z.boolean(),
  phone_login_enabled: z.boolean(),
  email_login_enabled: z.boolean(),
  upload_max_mb: z.coerce.number().int().min(1).max(200),
  upload_max_files: z.coerce.number().int().min(1).max(50),
  abandoned_upload_hours: z.coerce.number().int().min(1).max(720),
  file_retention_days: z.coerce.number().int().min(1).max(3650),
});

export const quoteItemSchema = z.object({
  order_item_id: z.string().uuid().optional().nullable(),
  description: z.string().trim().min(2, msg('اكتب وصف البند.')).max(300),
  quantity: z.coerce.number().int().min(1),
  unit_price_iqd: iqd,
});
export const quoteFormSchema = z.object({
  items: z.array(quoteItemSchema).min(1, msg('أضف بندًا واحدًا على الأقل.')),
  delivery_fee_iqd: iqdOptional,
  notes: z.string().trim().max(1000).optional().nullable(),
  valid_until: z.string().optional().nullable(),
});

export const staffCreateSchema = z.object({
  email: z.string().trim().toLowerCase().email(msg('بريد إلكتروني غير صحيح.')),
  password: z.string().min(10, msg('كلمة المرور 10 أحرف على الأقل.')).max(72),
  display_name: z.string().trim().min(2).max(80),
  role: z.enum(['staff', 'admin']),
  permissions: z.array(
    z.enum(['orders', 'quotes', 'catalog', 'pricing', 'inventory', 'customers', 'messages', 'content', 'delivery', 'reports', 'settings', 'subscriptions']),
  ),
});

export function firstError(error: { issues: { message: string }[] }): string {
  return error.issues[0]?.message ?? 'تحقق من البيانات المدخلة.';
}
