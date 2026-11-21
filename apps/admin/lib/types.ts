export * from '@retaj/shared';
import type { Message, Order, OrderFile, OrderItem, OrderStatusHistory, Quote, QuoteItem } from '@retaj/shared';

export type OrderDetailAdmin = Order & {
  profiles: { full_name: string | null; phone: string | null } | null;
  order_items: OrderItem[];
  order_files: OrderFile[];
  order_status_history: OrderStatusHistory[];
  quotes: (Quote & { quote_items: QuoteItem[] })[];
  messages: Message[];
  internal_order_notes: { id: string; body: string; created_at: string; author_id: string | null }[];
  payments: { id: string; status: string; amount_iqd: number; created_at: string }[];
};
