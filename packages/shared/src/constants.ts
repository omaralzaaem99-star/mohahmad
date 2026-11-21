import type { Fulfillment, OrderStatus, PaymentStatus, QuoteStatus, StaffPermission } from './types';

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_review: 'بانتظار المراجعة',
  awaiting_customer_approval: 'بانتظار موافقة الزبون',
  confirmed: 'تم التأكيد',
  in_progress: 'قيد التجهيز',
  ready_for_pickup: 'جاهز للاستلام',
  out_for_delivery: 'خرج للتوصيل',
  completed: 'مكتمل',
  cancelled: 'ملغي',
};

/** صياغة موجهة للزبون داخل التطبيق */
export const ORDER_STATUS_CUSTOMER_LABELS: Record<OrderStatus, string> = {
  ...ORDER_STATUS_LABELS,
  awaiting_customer_approval: 'بانتظار موافقتك',
};

/** نغمة كل حالة: تُترجم إلى ألوان في كل تطبيق */
export type StatusTone = 'neutral' | 'attention' | 'info' | 'progress' | 'success' | 'danger';
export const ORDER_STATUS_TONE: Record<OrderStatus, StatusTone> = {
  pending_review: 'neutral',
  awaiting_customer_approval: 'attention',
  confirmed: 'info',
  in_progress: 'progress',
  ready_for_pickup: 'success',
  out_for_delivery: 'progress',
  completed: 'success',
  cancelled: 'danger',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: 'غير مدفوع',
  paid: 'مدفوع',
  refunded: 'مسترد',
};

export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  sent: 'بانتظار الرد',
  accepted: 'مقبول',
  rejected: 'مرفوض',
  superseded: 'نسخة قديمة',
  expired: 'منتهي الصلاحية',
};

export const FULFILLMENT_LABELS: Record<Fulfillment, string> = {
  pickup: 'استلام من المكتب',
  delivery: 'توصيل',
};

/** مسار الطلب كما يراه الزبون (الخطوات الرئيسية فقط) */
export function orderJourney(fulfillment: Fulfillment): OrderStatus[] {
  return fulfillment === 'delivery'
    ? ['pending_review', 'confirmed', 'in_progress', 'out_for_delivery', 'completed']
    : ['pending_review', 'confirmed', 'in_progress', 'ready_for_pickup', 'completed'];
}

/** مطابق لـ private.can_transition — للعرض فقط؛ الخادم هو الحكم */
export function allowedNextStatuses(from: OrderStatus, fulfillment: Fulfillment): OrderStatus[] {
  switch (from) {
    case 'pending_review':
      return ['confirmed', 'cancelled'];
    case 'awaiting_customer_approval':
      return ['cancelled'];
    case 'confirmed':
      return ['in_progress', 'cancelled'];
    case 'in_progress':
      return [fulfillment === 'pickup' ? 'ready_for_pickup' : 'out_for_delivery', 'cancelled'];
    case 'ready_for_pickup':
    case 'out_for_delivery':
      return ['completed', 'cancelled'];
    default:
      return [];
  }
}

export const STAFF_PERMISSION_LABELS: Record<StaffPermission, string> = {
  orders: 'الطلبات والملفات',
  quotes: 'عروض الأسعار',
  catalog: 'المنتجات والأقسام والخدمات',
  pricing: 'تسعير الطباعة',
  inventory: 'المخزون',
  customers: 'العملاء',
  messages: 'الرسائل والملاحظات',
  content: 'البانرات والعروض',
  delivery: 'مناطق التوصيل',
  reports: 'التقارير',
  settings: 'إعدادات المكتب',
  subscriptions: 'اشتراكات Pro (تأكيد الدفع والتفعيل)',
};

export const PRINT_LABELS = {
  paper_size: { A4: 'A4', A3: 'A3' },
  color_mode: { bw: 'أبيض وأسود', color: 'ملون' },
  sides: { single: 'وجه واحد', double: 'وجهين' },
  basis: {
    per_page: 'لكل صفحة مطبوعة',
    per_sheet: 'لكل ورقة',
    per_copy: 'لكل نسخة',
    per_order: 'مرة واحدة للملف',
  },
} as const;

export const ACCEPTED_UPLOAD_TYPES = {
  'application/pdf': 'PDF',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
} as const;
export type AcceptedMime = keyof typeof ACCEPTED_UPLOAD_TYPES;

export const BUCKETS = { customerFiles: 'customer-files', catalog: 'catalog' } as const;

export const OTP_DEFAULTS = {
  /** طول الرمز الافتراضي في Supabase؛ غيّره إذا عدّلته في إعدادات المصادقة */
  length: 6,
  /** أقل مدة بين طلبين في Supabase افتراضيًا (ثوانٍ) */
  resendSeconds: 60,
} as const;
