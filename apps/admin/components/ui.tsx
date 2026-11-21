import Link from 'next/link';
import {
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TONE,
  PAYMENT_STATUS_LABELS,
  QUOTE_STATUS_LABELS,
  type OrderStatus,
  type PaymentStatus,
  type QuoteStatus,
  type StatusTone,
} from '@retaj/shared';

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end gap-4">
      <div className="min-w-0 flex-1">
        <h1 className="font-display text-[26px] leading-tight text-ink-text">{title}</h1>
        {subtitle ? <p className="mt-1 text-[14px] text-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function Section({ title, children, actions, className = '' }: { title?: string; children: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <section className={`sheet p-5 ${className}`}>
      {title || actions ? (
        <div className="mb-4 flex items-center gap-3">
          {title ? <h2 className="flex-1 text-[16px] font-semibold">{title}</h2> : <span className="flex-1" />}
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

const TONE: Record<StatusTone, string> = {
  neutral: 'border-muted text-muted bg-paper',
  attention: 'border-gold text-gold-text bg-gold-soft',
  info: 'border-info text-info bg-info-soft',
  progress: 'border-ink text-ink bg-progress-soft',
  success: 'border-success text-success bg-success-soft',
  danger: 'border-danger text-danger bg-danger-soft',
};

export function StatusBadge({ status, stamp }: { status: OrderStatus; stamp?: boolean }) {
  const cls = TONE[ORDER_STATUS_TONE[status]];
  return stamp ? (
    <span className={`stamp ${cls}`}>{ORDER_STATUS_LABELS[status]}</span>
  ) : (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[12px] font-medium ${cls}`}>{ORDER_STATUS_LABELS[status]}</span>
  );
}

export function PaymentBadge({ status }: { status: PaymentStatus }) {
  const cls = status === 'paid' ? TONE.success : status === 'refunded' ? TONE.info : TONE.neutral;
  return <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[12px] ${cls}`}>{PAYMENT_STATUS_LABELS[status]}</span>;
}

export function QuoteBadge({ status }: { status: QuoteStatus }) {
  const tone: StatusTone = status === 'sent' ? 'attention' : status === 'accepted' ? 'success' : status === 'rejected' ? 'danger' : 'neutral';
  return <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[12px] ${TONE[tone]}`}>{QUOTE_STATUS_LABELS[status]}</span>;
}

export function Pill({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: StatusTone }) {
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-[12px] ${TONE[tone]}`}>{children}</span>;
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
      <p className="text-[16px] font-semibold">{title}</p>
      {body ? <p className="max-w-md text-[14px] text-muted">{body}</p> : null}
      {action}
    </div>
  );
}

export function Ltr({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <bdi className={`ltr ${className}`}>{children}</bdi>;
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'attention' | 'danger' | 'success'; children: React.ReactNode }) {
  const cls = { info: 'bg-info-soft text-info', attention: 'bg-gold-soft text-gold-text', danger: 'bg-danger-soft text-danger', success: 'bg-success-soft text-success' }[tone];
  return <div className={`rounded-lg px-4 py-3 text-[14px] ${cls}`}>{children}</div>;
}

export function Pagination({ page, hasMore, base }: { page: number; hasMore: boolean; base: string }) {
  const sep = base.includes('?') ? '&' : '?';
  return (
    <nav className="mt-4 flex items-center justify-between text-[14px]" aria-label="الصفحات">
      {page > 1 ? <Link className="btn-outline" href={`${base}${sep}page=${page - 1}`}>السابق</Link> : <span />}
      <span className="text-muted">صفحة {page}</span>
      {hasMore ? <Link className="btn-outline" href={`${base}${sep}page=${page + 1}`}>التالي</Link> : <span />}
    </nav>
  );
}

export function ProRequestBadge({ status, refunded }: { status: 'pending_payment' | 'approved' | 'rejected' | 'cancelled'; refunded?: boolean }) {
  if (refunded) return <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[12px] ${TONE.info}`}>مسترد</span>;
  const map = {
    pending_payment: { t: 'بانتظار الدفع', tone: 'attention' as StatusTone },
    approved: { t: 'مدفوع ومفعّل', tone: 'success' as StatusTone },
    rejected: { t: 'مرفوض', tone: 'danger' as StatusTone },
    cancelled: { t: 'ملغى', tone: 'neutral' as StatusTone },
  }[status];
  return <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[12px] ${TONE[map.tone]}`}>{map.t}</span>;
}

export function ProStateBadge({ state }: { state: 'active' | 'expired' | 'cancelled' | 'none' }) {
  const map = {
    active: { t: 'فعال', tone: 'success' as StatusTone },
    expired: { t: 'منتهي', tone: 'neutral' as StatusTone },
    cancelled: { t: 'ملغي', tone: 'danger' as StatusTone },
    none: { t: 'غير مشترك', tone: 'neutral' as StatusTone },
  }[state];
  return <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[12px] ${TONE[map.tone]}`}>{map.t}</span>;
}

/** روابط تبويب بسيطة تحفظ بقية معاملات البحث */
export function Tabs({ items, current, base, param = 'tab', keep }: { items: { value: string; label: string }[]; current: string; base: string; param?: string; keep?: Record<string, string | undefined> }) {
  return (
    <nav className="mb-4 flex flex-wrap gap-2" aria-label="تصفية">
      {items.map((i) => {
        const q = new URLSearchParams();
        for (const [k, v] of Object.entries(keep ?? {})) if (v) q.set(k, v);
        q.set(param, i.value);
        const on = i.value === current;
        return (
          <Link key={i.value} href={`${base}?${q.toString()}`} aria-current={on ? 'page' : undefined} className={on ? 'btn-primary' : 'btn-outline'}>
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
