import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  Address,
  AppNotification,
  Banner,
  Category,
  DeliveryZone,
  Message,
  MyPro,
  Order,
  OrderFile,
  OrderItem,
  OrderStatusHistory,
  PrintPriceRule,
  ProOffer,
  ProTerms,
  PartnerKind,
  Product,
  ProductVariant,
  Quote,
  Service,
  ServiceOption,
  StoreSettings,
  StoryPackage,
  StoryPreviewFile,
  StoryRequest,
  StorySample,
  StorySettings,
} from '@retaj/shared';
import { supabase } from './supabase';
import { useAuth } from './auth';

/**
 * قناة تحديث مباشر باسم فريد لكل استخدام.
 * Supabase يعيد القناة نفسها إذا تكرر الاسم، وإضافة مستمع لقناة مشتركة مسبقًا ترمي خطأ
 * (كان يُغلق التطبيق عند فتح «طلباتي» لأن الرئيسية تستخدم نفس القناة).
 */
let channelSeq = 0;
export function liveChannel(name: string) {
  channelSeq += 1;
  return supabase.channel(`${name}:${channelSeq}`);
}

async function unwrap<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data as T;
}

export const qk = {
  settings: ['settings'] as const,
  categories: ['categories'] as const,
  banners: ['banners'] as const,
  featured: ['products', 'featured'] as const,
  products: (categoryId: string, f?: object) => ['products', categoryId, f ?? {}] as const,
  product: (id: string) => ['product', id] as const,
  services: (categoryId: string) => ['services', categoryId] as const,
  service: (id: string) => ['service', id] as const,
  edu: ['edu'] as const,
  printRules: ['printRules'] as const,
  zones: ['zones'] as const,
  addresses: (uid?: string) => ['addresses', uid] as const,
  orders: (uid?: string) => ['orders', uid] as const,
  order: (id: string) => ['order', id] as const,
  messages: (orderId: string) => ['messages', orderId] as const,
  notifications: (uid?: string) => ['notifications', uid] as const,
  search: (q: string) => ['search', q] as const,
  proOffer: ['proOffer'] as const,
  myPro: (uid?: string) => ['myPro', uid] as const,
  proPartners: (q: string) => ['proPartners', q] as const,
  story: ['story'] as const,
};

export function useStoreSettings() {
  return useQuery({
    queryKey: qk.settings,
    queryFn: () => unwrap<StoreSettings>(supabase.from('store_settings').select('*').single()),
    staleTime: 5 * 60_000,
  });
}

export interface StoryPage {
  settings: StorySettings;
  packages: StoryPackage[];
  samples: StorySample[];
}

/** «حكايتي»: محتوى الصفحة والباكيجات وصور النماذج (يحررها المكتب من اللوحة) */
export function useStoryPage() {
  return useQuery({
    queryKey: qk.story,
    queryFn: async (): Promise<StoryPage> => {
      const [settings, packages, samples] = await Promise.all([
        unwrap<StorySettings>(supabase.from('story_settings').select('*').single()),
        unwrap<StoryPackage[]>(supabase.from('story_packages').select('*').eq('is_active', true).order('sort').order('price_iqd')),
        unwrap<StorySample[]>(supabase.from('story_samples').select('*').eq('is_visible', true).order('sort').order('created_at')),
      ]);
      return { settings, packages, samples };
    },
    staleTime: 5 * 60_000,
  });
}

export function useCategories() {
  return useQuery({
    queryKey: qk.categories,
    queryFn: () => unwrap<Category[]>(supabase.from('categories').select('*').order('sort')),
    staleTime: 10 * 60_000,
  });
}

export function useBanners() {
  return useQuery({
    queryKey: qk.banners,
    queryFn: () => unwrap<Banner[]>(supabase.from('banners').select('*').order('sort')),
  });
}

export type ProductWithVariants = Product & { product_variants: ProductVariant[] };

export function useFeaturedProducts() {
  return useQuery({
    queryKey: qk.featured,
    queryFn: () =>
      unwrap<ProductWithVariants[]>(
        supabase.from('products').select('*, product_variants(*)').eq('is_featured', true).order('sort').limit(12),
      ),
  });
}

export interface ProductFilters {
  stageId?: string | null;
  gradeId?: string | null;
  subjectId?: string | null;
  search?: string;
}

export function useProducts(categoryId: string | undefined, f: ProductFilters = {}) {
  return useQuery({
    queryKey: qk.products(categoryId ?? '-', f),
    enabled: !!categoryId,
    queryFn: () => {
      let q = supabase.from('products').select('*, product_variants(*)').eq('category_id', categoryId!);
      if (f.stageId) q = q.eq('stage_id', f.stageId);
      if (f.gradeId) q = q.eq('grade_id', f.gradeId);
      if (f.subjectId) q = q.eq('subject_id', f.subjectId);
      if (f.search?.trim()) q = q.ilike('name', `%${f.search.trim()}%`);
      return unwrap<ProductWithVariants[]>(q.order('sort').limit(100));
    },
  });
}

export function useProduct(id: string | undefined) {
  return useQuery({
    queryKey: qk.product(id ?? '-'),
    enabled: !!id,
    queryFn: () =>
      unwrap<ProductWithVariants & { product_images: { id: string; path: string; sort: number }[] }>(
        supabase.from('products').select('*, product_variants(*), product_images(*)').eq('id', id!).single(),
      ),
  });
}

export function useServices(categoryId: string | undefined) {
  return useQuery({
    queryKey: qk.services(categoryId ?? '-'),
    enabled: !!categoryId,
    queryFn: () => unwrap<Service[]>(supabase.from('services').select('*').eq('category_id', categoryId!).order('sort')),
  });
}

export function useService(id: string | undefined) {
  return useQuery({
    queryKey: qk.service(id ?? '-'),
    enabled: !!id,
    queryFn: () =>
      unwrap<Service & { service_options: ServiceOption[] }>(
        supabase.from('services').select('*, service_options(*)').eq('id', id!).single(),
      ),
  });
}

export function useEducationMeta() {
  return useQuery({
    queryKey: qk.edu,
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const [stages, grades, subjects] = await Promise.all([
        unwrap<{ id: string; name: string; sort: number }[]>(supabase.from('education_stages').select('*').order('sort')),
        unwrap<{ id: string; stage_id: string; name: string; sort: number }[]>(supabase.from('grades').select('*').order('sort')),
        unwrap<{ id: string; name: string; sort: number }[]>(supabase.from('subjects').select('*').order('sort')),
      ]);
      return { stages, grades, subjects };
    },
  });
}

export function usePrintRules() {
  return useQuery({
    queryKey: qk.printRules,
    queryFn: () => unwrap<PrintPriceRule[]>(supabase.from('printing_price_rules').select('*').order('sort')),
  });
}

export function useZones() {
  return useQuery({
    queryKey: qk.zones,
    queryFn: () => unwrap<DeliveryZone[]>(supabase.from('delivery_zones').select('*').order('sort')),
  });
}

export function useAddresses() {
  const { user } = useAuth();
  return useQuery({
    queryKey: qk.addresses(user?.id),
    enabled: !!user,
    queryFn: () =>
      unwrap<Address[]>(supabase.from('addresses').select('*').order('is_default', { ascending: false }).order('created_at')),
  });
}

export type OrderListItem = Order & { order_items: { id: string; name_snapshot: string; kind: string }[] };

export function useMyOrders() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: qk.orders(user?.id),
    enabled: !!user,
    queryFn: () =>
      unwrap<OrderListItem[]>(
        supabase
          .from('orders')
          .select('*, order_items(id, name_snapshot, kind)')
          .eq('user_id', user!.id)
          .order('created_at', { ascending: false })
          .limit(100),
      ),
  });
  // تحديث مباشر لحالة الطلبات
  useEffect(() => {
    if (!user) return;
    const ch = liveChannel(`my-orders-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `user_id=eq.${user.id}` }, () => {
        qc.invalidateQueries({ queryKey: qk.orders(user.id) });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [user, qc]);
  return query;
}

export type OrderDetail = Order & {
  order_items: OrderItem[];
  order_files: OrderFile[];
  order_status_history: OrderStatusHistory[];
  quotes: (Quote & { quote_items: Quote['quote_items'] })[];
  story_requests: (StoryRequest & { story_preview_files: StoryPreviewFile[] })[];
};

export function useOrder(id: string | undefined) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: qk.order(id ?? '-'),
    enabled: !!id,
    queryFn: () =>
      unwrap<OrderDetail | null>(
        supabase
          .from('orders')
          .select('*, order_items(*), order_files(*), order_status_history(*), quotes!quotes_order_id_fkey(*, quote_items(*)), story_requests(*, story_preview_files(*))')
          .eq('id', id!)
          .maybeSingle(),
      ),
  });
  useEffect(() => {
    if (!id) return;
    const ch = liveChannel(`order-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `id=eq.${id}` }, () =>
        qc.invalidateQueries({ queryKey: qk.order(id) }),
      )
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'order_status_history', filter: `order_id=eq.${id}` }, () =>
        qc.invalidateQueries({ queryKey: qk.order(id) }),
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quotes', filter: `order_id=eq.${id}` }, () =>
        qc.invalidateQueries({ queryKey: qk.order(id) }),
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'story_requests', filter: `order_id=eq.${id}` }, () =>
        qc.invalidateQueries({ queryKey: qk.order(id) }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [id, qc]);
  return query;
}

export function useMessages(orderId: string | undefined) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: qk.messages(orderId ?? '-'),
    enabled: !!orderId,
    queryFn: () =>
      unwrap<Message[]>(supabase.from('messages').select('*').eq('order_id', orderId!).order('created_at')),
  });
  useEffect(() => {
    if (!orderId) return;
    const ch = liveChannel(`messages-${orderId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `order_id=eq.${orderId}` }, () =>
        qc.invalidateQueries({ queryKey: qk.messages(orderId) }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [orderId, qc]);
  return query;
}

export function useNotifications() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: qk.notifications(user?.id),
    enabled: !!user,
    queryFn: () =>
      unwrap<AppNotification[]>(
        supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(100),
      ),
  });
  useEffect(() => {
    if (!user) return;
    const ch = liveChannel(`notifications-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, () =>
        qc.invalidateQueries({ queryKey: qk.notifications(user.id) }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [user, qc]);
  return query;
}

export function useSearch(q: string) {
  const term = q.trim();
  return useQuery({
    queryKey: qk.search(term),
    enabled: term.length >= 2,
    queryFn: async () => {
      const [products, services] = await Promise.all([
        unwrap<ProductWithVariants[]>(supabase.from('products').select('*, product_variants(*)').ilike('name', `%${term}%`).limit(30)),
        unwrap<Service[]>(supabase.from('services').select('*').ilike('name', `%${term}%`).limit(10)),
      ]);
      return { products, services };
    },
  });
}

// ---------------------------------------------------------------------
// اشتراك Pro
// ---------------------------------------------------------------------
export function useProOffer() {
  return useQuery({
    queryKey: qk.proOffer,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('pro_offer');
      if (error) throw error;
      return (data ?? { accepting: false }) as ProOffer;
    },
  });
}

export function useMyPro() {
  const { user } = useAuth();
  return useQuery({
    queryKey: qk.myPro(user?.id),
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_pro');
      if (error) throw error;
      return data as MyPro;
    },
  });
}

export type ProPartner = { id: string; name: string; kind: PartnerKind; logo_path: string | null };

export function useProPartners(search: string) {
  const term = search.trim();
  return useQuery({
    queryKey: qk.proPartners(term),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('pro_partners', { p_search: term || null });
      if (error) throw error;
      return (data ?? []) as ProPartner[];
    },
  });
}

/**
 * الشروط التي يُعرض بها سعر Pro:
 *   مشترك فعال ← مزاياه المحفوظة في اشتراكه | غير مشترك ← العرض الحالي إن كان المكتب يستقبل اشتراكات
 * للعرض فقط؛ الخادم يحسب السعر النهائي عند تأكيد الطلب.
 */
export function useProPricing(): {
  terms: ProTerms | null;
  mode: 'active' | 'offer' | 'none';
  pending: boolean;
  zoneNames: string[];
} {
  const offer = useProOffer();
  const mine = useMyPro();
  const sub = mine.data?.subscription;
  if (sub && sub.state === 'active') {
    return { terms: sub.terms, mode: 'active', pending: !!mine.data?.pending, zoneNames: sub.free_delivery_zone_names ?? [] };
  }
  if (offer.data?.accepting && offer.data.terms) {
    return { terms: offer.data.terms, mode: 'offer', pending: !!mine.data?.pending, zoneNames: offer.data.free_delivery_zone_names ?? [] };
  }
  return { terms: null, mode: 'none', pending: !!mine.data?.pending, zoneNames: [] };
}
