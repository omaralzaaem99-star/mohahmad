'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ORDER_STATUS_LABELS, type OrderStatus } from '@retaj/shared';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { getBrowserClient } from '@/lib/supabase/client';

type Kind = 'order' | 'status' | 'message' | 'pro';
type Alert = { key: string; kind: Kind; heading: string; body: string; href: string };
type OrderRow = { id: string; order_number: string };
type HistoryRow = { id: number; order_id: string; from_status: OrderStatus | null; to_status: OrderStatus; changed_by: string | null };
type MessageRow = { id: string; order_id: string; sender_role: string; sender_id: string | null; body: string };
type ProRow = { id: string; ref_number: string; kind: 'new' | 'renewal'; price_iqd: number };
type Embedded = { order_number?: string } | { order_number?: string }[] | null;
const embeddedNumber = (e: Embedded) => (Array.isArray(e) ? e[0]?.order_number : e?.order_number) ?? '';

const SOUND_KEY = 'retaj-sound';
const KIND_LABEL: Record<Kind, string> = { order: 'طلب جديد', status: 'تغيّرت حالة طلب', message: 'رسالة من زبون', pro: 'طلب اشتراك Pro' };

/**
 * تنبيهات مباشرة للوحة: طلب جديد، تغيّر حالة طلب (من الزبون أو موظف آخر)، رسالة من زبون.
 * التنبيه الصوتي مفعّل افتراضيًا؛ المتصفح يشغّل الصوت بعد أول نقرة أو ضغطة زر في الصفحة.
 * إشعارات سطح المكتب تظهر حين تكون اللوحة في تبويب غير ظاهر (بعد إذن المتصفح).
 */
export function RealtimeOrders() {
  const router = useRouter();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [sound, setSound] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [desktop, setDesktop] = useState<NotificationPermission | 'unsupported'>('unsupported');
  const [live, setLive] = useState<'connecting' | 'live' | 'retrying' | 'offline'>('connecting');
  const audio = useRef<AudioContext | null>(null);
  const soundRef = useRef(true);
  const me = useRef<string | null>(null);

  useEffect(() => {
    try {
      const on = localStorage.getItem(SOUND_KEY) !== '0';
      setSound(on);
      soundRef.current = on;
    } catch {}
    if (typeof Notification !== 'undefined') setDesktop(Notification.permission);
  }, []);

  // المتصفحات تمنع الصوت قبل تفاعل المستخدم: نجهّزه عند أول نقرة أو ضغطة زر
  useEffect(() => {
    const unlock = () => {
      try {
        if (!audio.current) audio.current = new AudioContext();
        audio.current.resume().then(() => setUnlocked(audio.current?.state === 'running'));
      } catch {}
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const notify = useCallback(
    (a: Alert) => {
      setAlerts((list) => [...list.filter((x) => x.key !== a.key).slice(-3), a]);
      setTimeout(() => setAlerts((list) => list.filter((x) => x.key !== a.key)), 15000);
      const ctx = audio.current;
      if (soundRef.current && ctx) {
        if (ctx.state === 'running') play(ctx, a.kind);
        else ctx.resume().then(() => ctx.state === 'running' && play(ctx, a.kind)).catch(() => {});
      }
      // إشعار النظام يصدر صوته الخاص: نظهره إذا كان التبويب مخفيًا أو صوت الصفحة لم يُفعَّل بعد
      const pageSound = soundRef.current && ctx?.state === 'running';
      if ((document.hidden || !pageSound) && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          const n = new Notification(`${KIND_LABEL[a.kind]} — ${a.heading}`, { body: a.body, tag: a.key, lang: 'ar', dir: 'rtl' });
          n.onclick = () => {
            window.focus();
            router.push(a.href);
            n.close();
          };
        } catch {}
      }
    },
    [router],
  );

  useEffect(() => {
    const supabase = getBrowserClient();
    let active = true;
    let ch: RealtimeChannel | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const seen = new Set<string>();
    // مؤشرات آخر سجل رآه الاستطلاع الاحتياطي لكل جدول (بتوقيت الخادم، فلا يؤثر فرق ساعة الحاسبة)
    const cursor: Record<'o' | 'h' | 'm' | 'p', string | null> = { o: null, h: null, m: null, p: null };

    const fire = (a: Alert) => {
      if (!active || seen.has(a.key)) return;
      seen.add(a.key);
      if (seen.size > 500) seen.delete(seen.values().next().value as string);
      notify(a);
    };
    const orderNumber = async (id: string) => {
      const { data } = await supabase.from('orders').select('order_number').eq('id', id).maybeSingle();
      return (data as { order_number?: string } | null)?.order_number ?? '';
    };
    const onOrder = (o: OrderRow) => {
      router.refresh();
      fire({ key: `o:${o.id}`, kind: 'order', heading: o.order_number, body: 'وصل طلب جديد للمراجعة.', href: `/orders/${o.id}` });
    };
    const onStatus = (h: HistoryRow, num: string) => {
      // الطلب الجديد له تنبيهه الخاص، وتغييرات الموظف نفسه لا تحتاج تنبيهًا
      if (!h.from_status || (h.changed_by && h.changed_by === me.current)) return;
      router.refresh();
      fire({ key: `s:${h.id}`, kind: 'status', heading: num, body: ORDER_STATUS_LABELS[h.to_status] ?? h.to_status, href: `/orders/${h.order_id}` });
    };
    const onMessage = (m: MessageRow, num: string) => {
      if (m.sender_role !== 'customer' || (m.sender_id && m.sender_id === me.current)) return;
      router.refresh();
      fire({ key: `m:${m.id}`, kind: 'message', heading: num, body: m.body.slice(0, 140), href: `/orders/${m.order_id}` });
    };

    const onPro = (r: ProRow) => {
      router.refresh();
      fire({
        key: `p:${r.id}`,
        kind: 'pro',
        heading: r.ref_number,
        body: `${r.kind === 'renewal' ? 'تجديد' : 'اشتراك جديد'} بانتظار الدفع في المحل — ${new Intl.NumberFormat('en-US').format(r.price_iqd)} د.ع`,
        href: `/pro/requests/${r.id}`,
      });
    };

    // الاتصال المباشر: يجب تمرير جلسة الموظف قبل الاشتراك، وإلا يدخل القناة كزائر فتحجب RLS كل الأحداث
    const connect = async () => {
      clearTimeout(retry);
      const { data } = await supabase.auth.getSession();
      const session = data.session;
      if (!active) return;
      if (!session) {
        setLive('offline');
        return;
      }
      me.current = session.user.id;
      await supabase.realtime.setAuth(session.access_token);
      if (!active) return;
      if (ch) await supabase.removeChannel(ch);
      ch = supabase
        .channel(`admin-live-${Math.random().toString(36).slice(2)}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, (payload: { new: unknown }) => {
          onOrder(payload.new as OrderRow);
        })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'order_status_history' }, async (payload: { new: unknown }) => {
          const h = payload.new as HistoryRow;
          if (!h.from_status || (h.changed_by && h.changed_by === me.current)) return;
          onStatus(h, await orderNumber(h.order_id));
        })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, async (payload: { new: unknown }) => {
          const m = payload.new as MessageRow;
          router.refresh();
          if (m.sender_role !== 'customer' || (m.sender_id && m.sender_id === me.current)) return;
          onMessage(m, await orderNumber(m.order_id));
        })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'pro_requests' }, (payload: { new: unknown }) => {
          onPro(payload.new as ProRow);
        })
        .subscribe((status: string) => {
          if (!active) return;
          if (status === 'SUBSCRIBED') setLive('live');
          else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setLive('retrying');
            retry = setTimeout(connect, 5000);
          }
        });
    };

    // استطلاع احتياطي كل 20 ثانية: يلتقط أي حدث فات الاتصال المباشر (انقطاع شبكة، نوم الحاسبة)
    const latest = async (table: string) => {
      const { data } = await supabase.from(table).select('created_at').order('created_at', { ascending: false }).limit(1);
      return ((data as { created_at: string }[] | null)?.[0]?.created_at ?? '1970-01-01T00:00:00Z') as string;
    };
    let polling = false;
    const poll = async () => {
      if (polling || !active) return;
      polling = true;
      try {
        if (!cursor.o || !cursor.h || !cursor.m || !cursor.p) {
          const [o, h, m, pr] = await Promise.all([latest('orders'), latest('order_status_history'), latest('messages'), latest('pro_requests')]);
          cursor.o = o;
          cursor.h = h;
          cursor.m = m;
          cursor.p = pr;
          return;
        }
        const [o, h, m, pr] = await Promise.all([
          supabase.from('orders').select('id, order_number, created_at').gt('created_at', cursor.o).order('created_at').limit(20),
          supabase
            .from('order_status_history')
            .select('id, order_id, from_status, to_status, changed_by, created_at, orders(order_number)')
            .gt('created_at', cursor.h)
            .order('created_at')
            .limit(20),
          supabase
            .from('messages')
            .select('id, order_id, sender_role, sender_id, body, created_at, orders(order_number)')
            .gt('created_at', cursor.m)
            .order('created_at')
            .limit(20),
          supabase.from('pro_requests').select('id, ref_number, kind, price_iqd, created_at').gt('created_at', cursor.p).order('created_at').limit(20),
        ]);
        for (const row of (o.data ?? []) as (OrderRow & { created_at: string })[]) {
          cursor.o = row.created_at;
          onOrder(row);
        }
        for (const row of (h.data ?? []) as (HistoryRow & { created_at: string; orders: Embedded })[]) {
          cursor.h = row.created_at;
          onStatus(row, embeddedNumber(row.orders));
        }
        for (const row of (m.data ?? []) as (MessageRow & { created_at: string; orders: Embedded })[]) {
          cursor.m = row.created_at;
          onMessage(row, embeddedNumber(row.orders));
        }
        for (const row of (pr.data ?? []) as (ProRow & { created_at: string })[]) {
          cursor.p = row.created_at;
          onPro(row);
        }
      } catch {
        // الشبكة مقطوعة: نعيد المحاولة في الدورة القادمة
      } finally {
        polling = false;
      }
    };

    connect();
    poll();
    const timer = setInterval(poll, 20000);
    const wake = () => {
      if (document.visibilityState === 'visible') poll();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', connect);
    const { data: sub } = supabase.auth.onAuthStateChange((event: string, session: { access_token: string } | null) => {
      if (session && (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN')) supabase.realtime.setAuth(session.access_token);
    });
    return () => {
      active = false;
      clearTimeout(retry);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', connect);
      sub.subscription.unsubscribe();
      if (ch) supabase.removeChannel(ch);
    };
  }, [router, notify]);

  const toggleSound = () => {
    try {
      if (!audio.current) audio.current = new AudioContext();
      audio.current.resume().then(() => setUnlocked(audio.current?.state === 'running'));
    } catch {}
    const next = !sound;
    setSound(next);
    soundRef.current = next;
    try {
      localStorage.setItem(SOUND_KEY, next ? '1' : '0');
    } catch {}
    if (next && audio.current) play(audio.current, 'order');
  };

  const askDesktop = async () => {
    if (typeof Notification === 'undefined') return;
    setDesktop(await Notification.requestPermission());
  };

  return (
    <>
      {live === 'retrying' ? <span className="text-[12px] text-muted">يعاد الاتصال بالتنبيهات…</span> : null}
      {live === 'offline' ? <span className="text-[12px] text-muted">سجّل الدخول من جديد لتصلك التنبيهات</span> : null}
      {sound && !unlocked ? <span className="text-[12px] text-muted">انقر في أي مكان بالصفحة لتشغيل الصوت</span> : null}
      {desktop === 'default' ? (
        <button onClick={askDesktop} className="btn-ghost no-print text-[13px]">
          تفعيل إشعارات المتصفح
        </button>
      ) : null}
      <button onClick={toggleSound} className="btn-ghost no-print text-[13px]" aria-pressed={sound}>
        {sound ? 'التنبيه الصوتي مفعّل' : 'التنبيه الصوتي متوقف'}
      </button>
      <div aria-live="polite" className="fixed bottom-4 end-4 z-50 flex w-80 flex-col gap-2">
        {alerts.map((a) => (
          <Link key={a.key} href={a.href} className="sheet block border-gold p-4 shadow-lg">
            <p className="text-[13px] text-muted">{KIND_LABEL[a.kind]}</p>
            {a.heading ? (
              <p className="font-display text-[20px] text-ink">
                <bdi className="ltr">{a.heading}</bdi>
              </p>
            ) : null}
            <p className="text-[14px]">{a.body}</p>
          </Link>
        ))}
      </div>
    </>
  );
}

function tone(ctx: AudioContext, freq: number, at: number, dur: number) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(0.22, at + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(ctx.destination);
  o.start(at);
  o.stop(at + dur + 0.05);
}

/** لكل نوع نغمة مميزة: طلب جديد (ثلاث نغمات صاعدة)، حالة (نغمتان)، رسالة (نقرتان قصيرتان) */
function play(ctx: AudioContext, kind: Kind) {
  const t = ctx.currentTime + 0.01;
  if (kind === 'order') {
    tone(ctx, 660, t, 0.2);
    tone(ctx, 880, t + 0.18, 0.2);
    tone(ctx, 1320, t + 0.36, 0.45);
  } else if (kind === 'pro') {
    tone(ctx, 523, t, 0.18);
    tone(ctx, 784, t + 0.16, 0.18);
    tone(ctx, 1047, t + 0.32, 0.18);
    tone(ctx, 1568, t + 0.48, 0.5);
  } else if (kind === 'status') {
    tone(ctx, 740, t, 0.3);
    tone(ctx, 988, t + 0.24, 0.4);
  } else {
    tone(ctx, 880, t, 0.14);
    tone(ctx, 880, t + 0.22, 0.14);
  }
}
