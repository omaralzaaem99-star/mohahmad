// مكوّنات صفحات الموقع العامة: أيقونات خطية بسيطة وعارض نصوص السياسات
import type { ReactNode } from 'react';
import { LEGAL_LINKS, type LegalHref } from '@/lib/site';

const PATHS: Record<string, ReactNode> = {
  print: (
    <>
      <path d="M7 9V4h10v5" />
      <rect x="3.5" y="9" width="17" height="8" rx="2" />
      <path d="M7 14h10v6H7z" />
    </>
  ),
  book: (
    <>
      <path d="M3 5.5c3-1 6-1 9 1v13c-3-2-6-2-9-1z" />
      <path d="M21 5.5c-3-1-6-1-9 1v13c3-2 6-2 9-1z" />
    </>
  ),
  doc: (
    <>
      <path d="M7 3h7l4 4v14H7z" />
      <path d="M14 3v4h4" />
      <path d="M10 12h5M10 15.5h5" />
    </>
  ),
  id: (
    <>
      <rect x="6" y="3" width="12" height="18" rx="2" />
      <circle cx="12" cy="10.5" r="2.5" />
      <path d="M8.5 17c.8-1.6 2-2.4 3.5-2.4s2.7.8 3.5 2.4" />
    </>
  ),
  pencil: (
    <>
      <path d="M4 20l1-4L16 5l3 3L8 19z" />
      <path d="M14 7l3 3" />
    </>
  ),
  gift: (
    <>
      <rect x="4" y="9" width="16" height="11" rx="1.5" />
      <path d="M3 9h18M12 9v11" />
      <path d="M12 9c-1.5-3-5-3.5-5-1.2C7 9 9.5 9 12 9zm0 0c1.5-3 5-3.5 5-1.2C17 9 14.5 9 12 9z" />
    </>
  ),
  shirt: <path d="M8 3 3 6l2 5 2-1v11h10V10l2 1 2-5-5-3c-.5 1.5-2 2.5-4 2.5S8.5 4.5 8 3z" />,
  star: <path d="M12 3l2.2 5.6 5.8.7-4.5 3.9 1.4 5.8L12 16l-4.9 3 1.4-5.8L4 9.3l5.8-.7z" />,
  phone: <path d="M6.5 3.5h3l1.5 4-2 1.3a10 10 0 0 0 6.2 6.2l1.3-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z" />,
  chat: <path d="M4 19.5l1.2-3.6A8 8 0 1 1 8.4 18.6z" />,
  pin: (
    <>
      <path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.3" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  android: (
    <>
      <path d="M6 10.5h12v6.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 17z" />
      <path d="M6.5 9a5.5 5.5 0 0 1 11 0z" />
      <path d="M9 21v-2.5M15 21v-2.5M8 4.5l1.2 1.6M16 4.5l-1.2 1.6" />
    </>
  ),
  play: <path d="M7.5 4.8v14.4a.8.8 0 0 0 1.2.7l11.4-7.2a.8.8 0 0 0 0-1.4L8.7 4.1a.8.8 0 0 0-1.2.7z" />,
  mobile: (
    <>
      <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
      <path d="M10.5 18.5h3" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5S9.6 5.9 12 3.5z" />
    </>
  ),
};

export function Icon({ name, size = 22 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}

// ---------------------------------------------------------------------
// عارض نصوص السياسات (نص عادي من الإعدادات):
//   «١. عنوان» في سطر وحده → عنوان قسم
//   «• …» → عنصر قائمة
//   «١. عنوان: نص» → فقرة يبدأها العنوان بخط عريض
// ---------------------------------------------------------------------
type Block = { kind: 'h'; text: string } | { kind: 'p'; label?: string; text: string } | { kind: 'ul'; items: string[] };

const NUMBERED = /^[0-9٠-٩]+[.)]\s*/;

function parse(text: string): Block[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim());
  const out: Block[] = [];
  for (const line of lines) {
    if (!line) continue;
    if (line.startsWith('•') || line.startsWith('- ')) {
      const item = line.replace(/^(•|-)\s*/, '');
      const last = out[out.length - 1];
      if (last?.kind === 'ul') last.items.push(item);
      else out.push({ kind: 'ul', items: [item] });
      continue;
    }
    if (NUMBERED.test(line)) {
      const colon = line.indexOf(':');
      if (colon === -1 && line.length <= 70) {
        out.push({ kind: 'h', text: line });
        continue;
      }
      if (colon > 0 && colon <= 45) {
        out.push({ kind: 'p', label: line.slice(0, colon + 1), text: line.slice(colon + 1).trim() });
        continue;
      }
    }
    out.push({ kind: 'p', text: line });
  }
  return out;
}

export function LegalText({ text }: { text: string | null | undefined }) {
  const blocks = parse(text ?? '');
  if (!blocks.length) return <p className="rs-muted">لم يُضف هذا النص بعد.</p>;
  return (
    <div className="rs-doc">
      {blocks.map((b, i) =>
        b.kind === 'h' ? (
          <h2 key={i}>{b.text}</h2>
        ) : b.kind === 'ul' ? (
          <ul key={i}>
            {b.items.map((it, j) => (
              <li key={j}>{it}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>
            {b.label ? <strong>{b.label} </strong> : null}
            {b.text}
          </p>
        ),
      )}
    </div>
  );
}

/** زر متجر (Google Play / App Store) بأيقونة وسطرين */
export function StoreButton({ href, icon, store }: { href: string; icon: 'play' | 'mobile'; store: string }) {
  return (
    <a href={href} className="rs-store" target="_blank" rel="noopener noreferrer">
      <Icon name={icon} size={26} />
      <span>
        <small>نزّله من</small>
        <b>{store}</b>
      </span>
    </a>
  );
}

/** هيكل صفحات السياسات والتواصل: قائمة الصفحات جانبًا والنص */
export function LegalShell({ current, title, meta, children }: { current: LegalHref; title: string; meta?: string; children: ReactNode }) {
  return (
    <div className="rs-wrap rs-legal">
      <aside aria-label="صفحات السياسات">
        <ul>
          {LEGAL_LINKS.map((l) => (
            <li key={l.href}>
              <a href={l.href} aria-current={l.href === current ? 'page' : undefined}>
                {l.label}
              </a>
            </li>
          ))}
        </ul>
      </aside>
      <article>
        <h1>{title}</h1>
        {meta ? <p className="meta">{meta}</p> : null}
        {children}
      </article>
    </div>
  );
}
