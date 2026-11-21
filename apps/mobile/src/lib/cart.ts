import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { proPct, proUnitDiscount, type ExtraOption, type OrderItemPayload, type PricingMode, type PrintConfig, type ProItemRef, type ProTerms, type StoryInput } from '@retaj/shared';
import { uuid } from './uuid';

export interface CartFile {
  id: string;
  name: string;
  path: string;
}

export type CartItem =
  | {
      key: string;
      kind: 'product';
      productId: string;
      categoryId?: string | null; // لقواعد خصم Pro على مستوى القسم (للعرض فقط)
      variantId?: string | null;
      name: string;
      variantName?: string | null;
      coverPath?: string | null;
      pricingMode: PricingMode;
      basePrice: number | null; // سعر الوحدة بدون الخيارات وقت الإضافة (تقديري؛ الخادم يعيد الحساب)
      options: ExtraOption[];
      quantity: number;
      fields?: Record<string, string>;
      files?: CartFile[];
      notes?: string;
    }
  | {
      key: string;
      kind: 'print';
      fileId: string;
      filePath: string;
      fileName: string;
      mime: string;
      pageCount: number | null;
      config: PrintConfig;
      estimate: number | null; // null = يحدد بعد المراجعة
      notes?: string;
    }
  | {
      key: string;
      kind: 'service';
      serviceId: string;
      categoryId?: string | null;
      name: string;
      pricingMode: PricingMode;
      basePrice: number | null;
      options: { id: string; label: string; group: string; delta: number }[];
      quantity: number;
      fields?: Record<string, string>;
      files?: CartFile[];
      notes?: string;
    }
  | {
      key: string;
      kind: 'story';
      packageId: string;
      packageName: string;
      name: string; // «حكايتي — قصة سارة»
      price: number; // سعر الباكيج وقت الإضافة (الخادم يأخذ السعر من قاعدة البيانات)
      story: StoryInput;
      childPhotoId?: string | null;
      companionPhotoId?: string | null;
      files?: CartFile[]; // الصور المرفوعة (للحذف إن أزيلت من السلة)
      quantity: 1;
      notes?: string;
    };

export type NewCartItem =
  | Omit<Extract<CartItem, { kind: 'product' }>, 'key'>
  | Omit<Extract<CartItem, { kind: 'print' }>, 'key'>
  | Omit<Extract<CartItem, { kind: 'service' }>, 'key'>
  | Omit<Extract<CartItem, { kind: 'story' }>, 'key'>;

interface CartState {
  ownerId: string | null;
  items: CartItem[];
  /** مفتاح منع التكرار للطلب الجاري: يبقى ثابتًا عند إعادة المحاولة بعد انقطاع الشبكة */
  pendingOrderKey: string | null;
  add: (item: NewCartItem) => void;
  updateQty: (key: string, qty: number) => void;
  remove: (key: string) => void;
  clear: () => void;
  bindOwner: (uid: string) => void;
  ensureOrderKey: () => string;
  resetOrderKey: () => void;
}

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      ownerId: null,
      items: [],
      pendingOrderKey: null,
      add: (item) =>
        set((s) => {
          // دمج نفس المنتج بنفس الخيارات
          if (item.kind === 'product' && !item.files?.length && !item.fields) {
            const sig = optSig(item.options);
            const existing = s.items.find(
              (i) => i.kind === 'product' && i.productId === item.productId && (i.variantId ?? null) === (item.variantId ?? null) && optSig(i.options) === sig && !i.files?.length && !i.fields,
            );
            if (existing && existing.kind === 'product') {
              return {
                items: s.items.map((i) => (i.key === existing.key ? { ...existing, quantity: Math.min(1000, existing.quantity + item.quantity) } : i)),
                pendingOrderKey: null,
              };
            }
          }
          return { items: [...s.items, { ...item, key: uuid() } as CartItem], pendingOrderKey: null };
        }),
      updateQty: (key, qty) =>
        set((s) => ({
          items: s.items.map((i) => (i.key === key && i.kind !== 'print' && i.kind !== 'story' ? { ...i, quantity: Math.max(1, Math.min(1000, qty)) } : i)),
          pendingOrderKey: null,
        })),
      remove: (key) => set((s) => ({ items: s.items.filter((i) => i.key !== key), pendingOrderKey: null })),
      clear: () => set({ items: [], pendingOrderKey: null, ownerId: null }),
      bindOwner: (uid) =>
        set((s) => {
          if (s.ownerId === uid) return s;
          // سلة زائر (بدون ملفات) تنتقل للحساب؛ سلة حساب آخر تُمسح
          const guestItems = s.ownerId == null ? s.items.filter((i) => i.kind === 'product' && !i.files?.length) : [];
          return { ownerId: uid, items: guestItems, pendingOrderKey: null };
        }),
      ensureOrderKey: () => {
        const k = get().pendingOrderKey ?? uuid();
        if (!get().pendingOrderKey) set({ pendingOrderKey: k });
        return k;
      },
      resetOrderKey: () => set({ pendingOrderKey: null }),
    }),
    { name: 'retaj-cart-v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

function optSig(opts: ExtraOption[]) {
  return opts.map((o) => o.code).sort().join('|');
}

export function itemUnitEstimate(i: CartItem): number | null {
  if (i.kind === 'print') return i.estimate;
  if (i.kind === 'story') return i.price;
  if (i.pricingMode === 'quote' || i.basePrice == null) return null;
  const extras = i.kind === 'product' ? i.options.reduce((s, o) => s + o.price_iqd, 0) : i.options.reduce((s, o) => s + o.delta, 0);
  return i.basePrice + extras;
}

export function itemLineEstimate(i: CartItem): number | null {
  const u = itemUnitEstimate(i);
  if (u == null) return null;
  return i.kind === 'print' ? u : u * i.quantity;
}

export function cartSummary(items: CartItem[]) {
  let subtotal = 0;
  let needsQuote = false;
  for (const i of items) {
    const l = itemLineEstimate(i);
    if (l == null) needsQuote = true;
    else subtotal += l;
  }
  const count = items.reduce((s, i) => s + (i.kind === 'print' ? 1 : i.quantity), 0);
  return { subtotal, needsQuote, count };
}

export function itemProRef(i: CartItem): ProItemRef {
  if (i.kind === 'product') return { kind: 'product', productId: i.productId, categoryId: i.categoryId ?? null };
  if (i.kind === 'service') return { kind: 'service', serviceId: i.serviceId, categoryId: i.categoryId ?? null };
  return { kind: 'print' };
}

/** نسبة وخصم Pro لكل عنصر بنفس قاعدة الخادم (خصم الوحدة لأسفل × الكمية) — للعرض فقط */
export function itemProEstimate(i: CartItem, terms: ProTerms | null) {
  // «حكايتي» بسعر الباكيج الثابت، خارج خصم Pro (نفس قاعدة الخادم)
  if (i.kind === 'story') return { pct: 0, discount: 0, reviewed: false };
  const pct = proPct(terms, itemProRef(i));
  const unit = itemUnitEstimate(i);
  const qty = i.kind === 'print' ? 1 : i.quantity;
  const discount = unit == null ? 0 : proUnitDiscount(unit, pct) * qty;
  return { pct, discount, reviewed: unit == null };
}

export function cartProSummary(items: CartItem[], terms: ProTerms | null) {
  const base = cartSummary(items);
  const discount = terms ? items.reduce((s, i) => s + itemProEstimate(i, terms).discount, 0) : 0;
  return { ...base, discount, after: base.subtotal - discount };
}

export function toPayloadItems(items: CartItem[]): OrderItemPayload[] {
  return items.map((i): OrderItemPayload => {
    switch (i.kind) {
      case 'product':
        return {
          kind: 'product',
          product_id: i.productId,
          variant_id: i.variantId ?? null,
          quantity: i.quantity,
          selected_options: i.options.map((o) => o.code),
          fields: i.fields,
          file_ids: i.files?.map((f) => f.id),
          notes: i.notes,
        };
      case 'print':
        return { kind: 'print', file_id: i.fileId, print_config: i.config, notes: i.notes };
      case 'service':
        return {
          kind: 'service',
          service_id: i.serviceId,
          quantity: i.quantity,
          option_ids: i.options.map((o) => o.id),
          fields: i.fields,
          file_ids: i.files?.map((f) => f.id),
          notes: i.notes,
        };
      case 'story':
        return {
          kind: 'story',
          package_id: i.packageId,
          story: i.story,
          child_photo_id: i.childPhotoId ?? null,
          companion_photo_id: i.companionPhotoId ?? null,
          notes: i.notes,
        };
    }
  });
}
