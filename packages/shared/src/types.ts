// أنواع صفوف قاعدة البيانات المستخدمة في التطبيقين.
// يمكن توليد أنواع كاملة بعد ربط المشروع: npx supabase gen types typescript --linked > packages/shared/src/database.types.ts

export type AppRole = 'customer' | 'staff' | 'admin';
export type OrderStatus =
  | 'pending_review'
  | 'awaiting_customer_approval'
  | 'confirmed'
  | 'in_progress'
  | 'ready_for_pickup'
  | 'out_for_delivery'
  | 'completed'
  | 'cancelled';
export type PaymentStatus = 'unpaid' | 'paid' | 'refunded';
export type QuoteStatus = 'sent' | 'accepted' | 'rejected' | 'superseded' | 'expired';
export type Fulfillment = 'pickup' | 'delivery';
export type ItemKind = 'product' | 'print' | 'service';
export type PricingMode = 'fixed' | 'quote';
export type CategoryKind = 'print' | 'booklets' | 'reports' | 'photos' | 'stationery' | 'gifts';
export type StaffPermission =
  | 'orders'
  | 'quotes'
  | 'catalog'
  | 'pricing'
  | 'inventory'
  | 'customers'
  | 'messages'
  | 'content'
  | 'delivery'
  | 'reports'
  | 'settings'
  | 'subscriptions';

export interface Profile {
  id: string;
  full_name: string | null;
  /** موثّق برسالة SMS لحسابات الهاتف، أو رقم تواصل لحسابات البريد (phone_verified = false) */
  phone: string | null;
  phone_verified: boolean;
  email: string | null;
  terms_version: string | null;
  terms_accepted_at: string | null;
  notification_prefs: { order_updates?: boolean; quotes?: boolean; messages?: boolean; announcements?: boolean };
  is_complete: boolean;
  created_at: string;
}

export interface WorkingDay {
  day: string;
  open: string | null;
  close: string | null;
  closed: boolean;
}

export interface StoreSettings {
  name: string;
  slogan: string | null;
  logo_path: string | null;
  primary_color: string;
  accent_color: string;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  map_url: string | null;
  working_hours: WorkingDay[];
  pickup_enabled: boolean;
  delivery_enabled: boolean;
  /** طرق دخول الزبائن — تُشغَّل وتُوقف من لوحة الإدارة، وواحدة على الأقل مفعلة */
  phone_login_enabled: boolean;
  email_login_enabled: boolean;
  cod_enabled: boolean;
  /** بوابة SwiftPay مفعّلة: الدفع إلكتروني فقط للطلبات الجديدة واشتراك Pro */
  online_payment_active?: boolean;
  upload_max_mb: number;
  upload_max_files: number;
  abandoned_upload_hours: number;
  file_retention_days: number;
  customer_cancellable_statuses: OrderStatus[];
  terms_version: string;
  terms_text: string;
  privacy_text: string;
  /** سياسة الاسترجاع (تُعرض في التطبيق والموقع) */
  refund_text: string;
  /** شروط الدفع الإلكتروني (SwiftPay) — صفحة الموقع /payment-terms */
  payment_terms_text?: string | null;
  /** الاسم الرسمي في تذييل الموقع وصفحاته */
  legal_name?: string | null;
  /** روابط التطبيق بعد النشر (تظهر في الموقع) */
  play_store_url?: string | null;
  app_store_url?: string | null;
}

export interface Category {
  id: string;
  slug: string;
  kind: CategoryKind;
  name: string;
  description: string | null;
  icon: string | null;
  tint: string | null;
  sort: number;
  is_visible: boolean;
  /** يستقبل طلبات؛ غير المتوفر يظهر باهتًا برسالة ويرفض الخادم طلباته */
  is_available: boolean;
  unavailable_note: string | null;
}

export interface ExtraOption {
  code: string;
  label: string;
  price_iqd: number;
}

export type RequestField = 'occasion' | 'card_text' | 'due_date' | 'reference_image';

export interface Product {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  pricing_mode: PricingMode;
  price_iqd: number | null;
  track_stock: boolean;
  stock_qty: number;
  low_stock_threshold: number;
  has_variants: boolean;
  extra_options: ExtraOption[];
  request_fields: RequestField[];
  stage_id: string | null;
  grade_id: string | null;
  subject_id: string | null;
  teacher_name: string | null;
  author: string | null;
  cover_path: string | null;
  is_featured: boolean;
  is_visible: boolean;
  sort: number;
  archived_at: string | null;
  is_demo: boolean;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  name: string;
  color: string | null;
  color_hex: string | null;
  size: string | null;
  sku: string | null;
  price_iqd: number | null;
  stock_qty: number;
  is_active: boolean;
  sort: number;
}

export interface Service {
  id: string;
  category_id: string;
  slug: string | null;
  name: string;
  description: string | null;
  pricing_mode: PricingMode;
  base_price_iqd: number | null;
  requires_visit: boolean;
  visit_note: string | null;
  requires_file: boolean;
  allows_files: boolean;
  needs_due_date: boolean;
  needs_title: boolean;
  max_quantity: number;
  sort: number;
  is_visible: boolean;
  archived_at: string | null;
}

export interface ServiceOption {
  id: string;
  service_id: string;
  group_key: string;
  group_label: string;
  label: string;
  price_delta_iqd: number;
  is_default: boolean;
  sort: number;
  is_visible: boolean;
}

export interface PrintPriceRule {
  id: string;
  rule_type: 'print' | 'finishing';
  paper_size: 'A4' | 'A3' | null;
  color_mode: 'bw' | 'color' | null;
  sides: 'single' | 'double' | null;
  paper_type: string | null;
  paper_type_label: string | null;
  code: string | null;
  label: string | null;
  basis: 'per_page' | 'per_sheet' | 'per_copy' | 'per_order';
  unit_price_iqd: number;
  min_charge_iqd: number;
  is_active: boolean;
  sort: number;
}

export interface PrintConfig {
  paper_size: 'A4' | 'A3';
  color_mode: 'bw' | 'color';
  sides: 'single' | 'double';
  paper_type: string;
  copies: number;
  page_range?: string | null;
  finishing?: string[];
}

export interface DeliveryZone {
  id: string;
  governorate: string;
  area: string;
  fee_iqd: number;
  eta_note: string | null;
  is_active: boolean;
  sort: number;
}

export interface Address {
  id: string;
  user_id: string;
  label: string | null;
  recipient_name: string;
  recipient_phone: string;
  zone_id: string | null;
  governorate: string;
  area: string;
  address_line: string;
  landmark: string | null;
  lat: number | null;
  lng: number | null;
  is_default: boolean;
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string | null;
  image_path: string | null;
  link_type: 'none' | 'category' | 'product' | 'print' | 'url';
  link_value: string | null;
  is_active: boolean;
  sort: number;
}

export interface Order {
  id: string;
  order_number: string;
  user_id: string | null;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_method: 'cod' | 'online';
  fulfillment: Fulfillment;
  recipient_name: string | null;
  recipient_phone: string | null;
  address_snapshot: Record<string, unknown> | null;
  delivery_fee_iqd: number;
  subtotal_iqd: number;
  total_iqd: number;
  needs_quote: boolean;
  total_is_final: boolean;
  accepted_quote_id: string | null;
  pro_applied: boolean;
  pro_plan_version_id: string | null;
  pro_discount_iqd: number;
  delivery_discount_iqd: number;
  customer_notes: string | null;
  expected_ready_at: string | null;
  cancel_reason: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface OrderItem {
  id: string;
  order_id: string;
  kind: ItemKind;
  product_id: string | null;
  variant_id: string | null;
  service_id: string | null;
  name_snapshot: string;
  options_snapshot: Record<string, any>;
  print_config: (PrintConfig & { page_count: number | null }) | null;
  fields: Record<string, string>;
  quantity: number;
  unit_price_iqd: number | null;
  line_total_iqd: number | null;
  needs_quote: boolean;
  pricing_note: string | null;
  pro_discount_pct: number;
  pro_discount_iqd: number | null;
  notes: string | null;
  sort: number;
}

export interface OrderFile {
  id: string;
  owner_id: string;
  order_id: string | null;
  order_item_id: string | null;
  path: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  page_count: number | null;
  is_encrypted: boolean | null;
  is_corrupt: boolean | null;
  inspected_at: string | null;
  inspect_error: string | null;
  status: 'uploaded' | 'attached' | 'deleted';
  created_at: string;
}

export interface OrderStatusHistory {
  id: number;
  order_id: string;
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  actor_role: AppRole | null;
  note: string | null;
  created_at: string;
}

export interface Quote {
  id: string;
  order_id: string;
  version: number;
  status: QuoteStatus;
  subtotal_iqd: number;
  delivery_fee_iqd: number;
  total_iqd: number;
  pro_discount_iqd: number;
  delivery_discount_iqd: number;
  notes: string | null;
  valid_until: string | null;
  sent_at: string;
  responded_at: string | null;
  response_note: string | null;
  quote_items?: QuoteItem[];
}

export interface QuoteItem {
  id: string;
  quote_id: string;
  order_item_id: string | null;
  description: string;
  quantity: number;
  unit_price_iqd: number;
  line_total_iqd: number;
  pro_discount_pct: number;
  pro_discount_iqd: number;
  sort: number;
}

export interface Message {
  id: string;
  order_id: string;
  sender_id: string | null;
  sender_role: AppRole;
  body: string;
  read_at: string | null;
  created_at: string;
}

export interface AppNotification {
  id: string;
  user_id: string;
  type: 'order_received' | 'order_status' | 'quote' | 'message' | 'system' | 'announcement' | 'styli';
  title: string;
  body: string;
  data: {
    order_id?: string;
    status?: OrderStatus;
    message_id?: string;
    screen?: 'pro' | 'notifications' | 'styli';
    request_id?: string;
    /** إعلانات اللوحة */
    announcement_id?: string;
    outfit_id?: string;
    image_path?: string;
    link_type?: Banner['link_type'];
    link_value?: string;
  };
  read_at: string | null;
  created_at: string;
}

export interface PlaceOrderResult {
  order_id: string;
  order_number: string;
  subtotal_iqd: number;
  pro_applied: boolean;
  pro_discount_iqd: number;
  delivery_fee_iqd: number;
  delivery_discount_iqd: number;
  total_iqd: number;
  needs_quote: boolean;
  status: OrderStatus;
  duplicate: boolean;
  payment_method?: 'cod' | 'online';
  total_is_final?: boolean;
}

export interface MyAccess {
  user_id: string | null;
  role: AppRole;
  display_name: string | null;
  permissions: StaffPermission[];
  /** حساب مشاهدة جهة تعليمية (للقراءة فقط) */
  partner?: { id: string; name: string } | null;
}

/** محاولة دفع إلكتروني (SwiftPay) — يراها صاحبها والموظف المخول */
export interface OnlinePayment {
  id: string;
  kind: 'order' | 'pro';
  order_id: string | null;
  pro_request_id: string | null;
  status: 'creating' | 'pending' | 'succeeded' | 'refunded' | 'expired' | 'error';
  amount_iqd: number;
  pay_url: string | null;
  is_live: boolean | null;
  error_message: string | null;
  created_at: string;
  paid_at: string | null;
}
