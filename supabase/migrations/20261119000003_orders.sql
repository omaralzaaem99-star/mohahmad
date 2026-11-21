-- =====================================================================
-- مكتب ريتاج — 03: العناوين، الطلبات، الملفات، العروض، الرسائل، الإشعارات
-- =====================================================================

create table public.addresses (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  label           text,                         -- البيت، بيت الجد ...
  recipient_name  text not null check (char_length(btrim(recipient_name)) between 2 and 80),
  recipient_phone text not null check (recipient_phone ~ '^\+[1-9][0-9]{6,14}$'),
  zone_id         uuid references public.delivery_zones (id) on delete set null,
  governorate     text not null,
  area            text not null,
  address_line    text not null check (char_length(address_line) between 3 and 300),
  landmark        text,
  lat             double precision check (lat is null or lat between -90 and 90),
  lng             double precision check (lng is null or lng between -180 and 180),
  is_default      boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index addresses_user_idx on public.addresses (user_id);
create unique index addresses_one_default on public.addresses (user_id) where is_default;
create trigger addresses_touch before update on public.addresses
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------
-- الطلبات
-- ---------------------------------------------------------------------
create sequence public.order_number_seq;

create table public.orders (
  id               uuid primary key default gen_random_uuid(),
  order_number     text not null unique,
  user_id          uuid references public.profiles (id) on delete set null,
  idempotency_key  uuid not null,
  status           public.order_status not null default 'pending_review',
  payment_status   public.payment_status not null default 'unpaid',
  payment_method   text not null default 'cod' check (payment_method in ('cod')),
  fulfillment      public.fulfillment_method not null,
  -- لقطة بيانات المستلم والعنوان وقت الطلب (قد يختلف هاتف المستلم عن هاتف الحساب)
  recipient_name   text,
  recipient_phone  text,
  address_snapshot jsonb,
  delivery_zone_id uuid references public.delivery_zones (id) on delete set null,
  delivery_fee_iqd int not null default 0 check (delivery_fee_iqd >= 0),
  subtotal_iqd     int not null default 0 check (subtotal_iqd >= 0),
  total_iqd        int not null default 0 check (total_iqd >= 0),
  needs_quote      boolean not null default false,  -- يحتوي عنصرًا يحتاج مراجعة سعر
  total_is_final   boolean not null default true,
  accepted_quote_id uuid,
  customer_notes   text check (customer_notes is null or char_length(customer_notes) <= 1000),
  expected_ready_at timestamptz,
  cancel_reason    text,
  cancelled_by     uuid references auth.users (id) on delete set null,
  cancelled_at     timestamptz,
  completed_at     timestamptz,
  archived_at      timestamptz,
  is_demo          boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id, idempotency_key)
);
create index orders_user_idx on public.orders (user_id, created_at desc);
create index orders_status_idx on public.orders (status, created_at desc);
create index orders_created_idx on public.orders (created_at desc);
create trigger orders_touch before update on public.orders
  for each row execute function private.touch_updated_at();

create table public.order_items (
  id              uuid primary key default gen_random_uuid(),
  order_id        uuid not null references public.orders (id) on delete cascade,
  kind            public.item_kind not null,
  product_id      uuid references public.products (id) on delete set null,
  variant_id      uuid references public.product_variants (id) on delete set null,
  service_id      uuid references public.services (id) on delete set null,
  -- لقطة الاسم والخيارات والأسعار حتى لا تغيّر تعديلات الكتالوج تاريخ الطلب
  name_snapshot   text not null,
  options_snapshot jsonb not null default '{}'::jsonb,
  print_config    jsonb,
  fields          jsonb not null default '{}'::jsonb,
  quantity        int not null check (quantity between 1 and 1000),
  unit_price_iqd  int check (unit_price_iqd is null or unit_price_iqd >= 0),
  line_total_iqd  int check (line_total_iqd is null or line_total_iqd >= 0),
  needs_quote     boolean not null default false,
  pricing_note    text,
  notes           text check (notes is null or char_length(notes) <= 1000),
  sort            int not null default 0,
  created_at      timestamptz not null default now()
);
create index order_items_order_idx on public.order_items (order_id, sort);
create index order_items_product_idx on public.order_items (product_id);

-- ملفات الزبائن (المرفوعة إلى حاوية customer-files الخاصة)
create table public.order_files (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  order_id       uuid references public.orders (id) on delete set null,
  order_item_id  uuid references public.order_items (id) on delete set null,
  bucket         text not null default 'customer-files' check (bucket = 'customer-files'),
  path           text not null unique,
  original_name  text not null check (char_length(original_name) between 1 and 200),
  mime_type      text not null check (mime_type in (
                   'application/pdf',
                   'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                   'image/jpeg', 'image/png')),
  size_bytes     bigint not null check (size_bytes > 0),
  page_count     int check (page_count is null or page_count > 0),
  is_encrypted   boolean,
  is_corrupt     boolean,
  inspected_at   timestamptz,
  inspect_error  text,
  status         public.file_status not null default 'uploaded',
  deleted_at     timestamptz,
  created_at     timestamptz not null default now()
);
create index order_files_owner_idx on public.order_files (owner_id, created_at desc);
create index order_files_order_idx on public.order_files (order_id);
create index order_files_cleanup_idx on public.order_files (status, created_at);

create table public.order_status_history (
  id          bigint generated always as identity primary key,
  order_id    uuid not null references public.orders (id) on delete cascade,
  from_status public.order_status,
  to_status   public.order_status not null,
  changed_by  uuid references auth.users (id) on delete set null,
  actor_role  public.app_role,
  note        text,
  created_at  timestamptz not null default now()
);
create index order_status_history_order_idx on public.order_status_history (order_id, created_at);

-- ---------------------------------------------------------------------
-- عروض الأسعار (نسخ محفوظة، لا تعديل بعد الإرسال)
-- ---------------------------------------------------------------------
create table public.quotes (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders (id) on delete cascade,
  version          int not null check (version > 0),
  status           public.quote_status not null default 'sent',
  subtotal_iqd     int not null check (subtotal_iqd >= 0),
  delivery_fee_iqd int not null default 0 check (delivery_fee_iqd >= 0),
  total_iqd        int not null check (total_iqd >= 0),
  notes            text,
  valid_until      timestamptz,
  created_by       uuid references auth.users (id) on delete set null,
  sent_at          timestamptz not null default now(),
  responded_at     timestamptz,
  response_note    text,
  created_at       timestamptz not null default now(),
  unique (order_id, version)
);
create index quotes_order_idx on public.quotes (order_id, version desc);
alter table public.orders add constraint orders_accepted_quote_fk
  foreign key (accepted_quote_id) references public.quotes (id) on delete set null;

create table public.quote_items (
  id             uuid primary key default gen_random_uuid(),
  quote_id       uuid not null references public.quotes (id) on delete cascade,
  order_item_id  uuid references public.order_items (id) on delete set null,
  description    text not null,
  quantity       int not null check (quantity > 0),
  unit_price_iqd int not null check (unit_price_iqd >= 0),
  line_total_iqd int not null check (line_total_iqd >= 0),
  sort           int not null default 0
);
create index quote_items_quote_idx on public.quote_items (quote_id, sort);

-- ---------------------------------------------------------------------
-- المحادثة المرتبطة بالطلب (يراها الزبون) والملاحظات الداخلية (لا يراها)
-- ---------------------------------------------------------------------
create table public.messages (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.orders (id) on delete cascade,
  sender_id   uuid default auth.uid() references auth.users (id) on delete set null,
  sender_role public.app_role not null default 'customer',
  body        text not null check (char_length(btrim(body)) between 1 and 2000),
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index messages_order_idx on public.messages (order_id, created_at);
create index messages_unread_idx on public.messages (sender_role, read_at) where read_at is null;

create table public.internal_order_notes (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders (id) on delete cascade,
  author_id  uuid default auth.uid() references auth.users (id) on delete set null,
  body       text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index internal_order_notes_order_idx on public.internal_order_notes (order_id, created_at);

-- ---------------------------------------------------------------------
-- الإشعارات ورموز الأجهزة
-- ---------------------------------------------------------------------
create table public.notifications (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  type            text not null check (type in ('order_received', 'order_status', 'quote', 'message', 'system')),
  title           text not null,
  body            text not null,
  data            jsonb not null default '{}'::jsonb,
  dedupe_key      text not null unique,
  read_at         timestamptz,
  push_status     text not null default 'pending'
                    check (push_status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  push_attempts   int not null default 0,
  push_error      text,
  push_ticket_ids text[],
  push_sent_at    timestamptz,
  created_at      timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_push_idx on public.notifications (push_status, created_at) where push_status in ('pending', 'failed');

create table public.push_tokens (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  token        text not null unique check (token ~ '^(ExponentPushToken|ExpoPushToken)\[.+\]$'),
  platform     text not null check (platform in ('ios', 'android')),
  device_name  text,
  is_valid     boolean not null default true,
  invalid_reason text,
  last_seen_at timestamptz not null default now(),
  created_at   timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id) where is_valid;

-- ---------------------------------------------------------------------
-- المدفوعات (الدفع عند الاستلام الآن؛ البنية جاهزة لبوابة لاحقًا)
-- ---------------------------------------------------------------------
create table public.payments (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders (id) on delete cascade,
  method       text not null default 'cod',
  amount_iqd   int not null check (amount_iqd >= 0),
  status       public.payment_status not null,
  provider     text,
  provider_ref text,
  recorded_by  uuid references auth.users (id) on delete set null,
  note         text,
  created_at   timestamptz not null default now()
);
create index payments_order_idx on public.payments (order_id, created_at);

-- ---------------------------------------------------------------------
-- حركات المخزون — كل تغيير في الكمية يمر من هنا
-- الفهرس الفريد يمنع خصم أو إرجاع نفس عنصر الطلب مرتين
-- ---------------------------------------------------------------------
create table public.inventory_movements (
  id            bigint generated always as identity primary key,
  product_id    uuid not null references public.products (id) on delete cascade,
  variant_id    uuid references public.product_variants (id) on delete cascade,
  delta         int not null check (delta <> 0),
  reason        text not null check (reason in ('initial', 'order', 'cancel', 'restock', 'adjust')),
  order_id      uuid references public.orders (id) on delete set null,
  order_item_id uuid references public.order_items (id) on delete set null,
  note          text,
  created_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index inventory_movements_product_idx on public.inventory_movements (product_id, created_at desc);
create unique index inventory_movements_once_per_item
  on public.inventory_movements (order_item_id, reason)
  where order_item_id is not null and reason in ('order', 'cancel');
