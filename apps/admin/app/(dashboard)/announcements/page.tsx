import { formatDateTime } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { publicUrl } from '@/lib/storage';
import { ActionForm, Input, Select, Submit, Textarea } from '@/components/forms';
import { ImageUpload } from '@/components/ImageUpload';
import { Empty, Notice, PageHeader, Pill, Section } from '@/components/ui';
import { sendAnnouncement } from './actions';

const LINKS = [
  { value: 'none', label: 'يفتح الإشعارات فقط' },
  { value: 'print', label: 'شاشة الطباعة' },
  { value: 'category', label: 'قسم (slug)' },
  { value: 'product', label: 'منتج (معرّف)' },
  { value: 'url', label: 'رابط خارجي https' },
];
const LINK_LABEL: Record<string, string> = Object.fromEntries(LINKS.map((l) => [l.value, l.label]));

type Sent = {
  id: string;
  title: string;
  body: string;
  image_path: string | null;
  link_type: string;
  link_value: string | null;
  recipients: number;
  read_count: number;
  push_sent: number;
  created_at: string;
  expired?: boolean;
  expires_at?: string;
  sent_by: string | null;
};

export default async function AnnouncementsPage({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  await requirePermPage('content');
  const sp = await searchParams;
  const supabase = await createClient();
  const [aud, hist] = await Promise.all([supabase.rpc('admin_announcement_audience'), supabase.rpc('admin_announcements', { p_limit: 30 })]);
  const audience = (aud.data ?? { customers: 0, push_enabled: 0 }) as { customers: number; push_enabled: number };
  const sent = (hist.data ?? []) as Sent[];
  const justSent = sp.sent != null && /^\d+$/.test(sp.sent) ? Number(sp.sent) : null;

  return (
    <>
      <PageHeader title="الإعلانات" subtitle="رسالة بعنوان ونص وصورة اختيارية، تصل لكل زبائن التطبيق في الإشعارات" />
      {justSent != null ? (
        <div className="mb-4">
          <Notice tone="success">{`أُرسل الإعلان إلى ${justSent.toLocaleString('ar-IQ')} زبون.`}</Notice>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="إعلان جديد">
          <ActionForm
            action={sendAnnouncement}
            confirm={`إرسال الإعلان إلى ${audience.customers.toLocaleString('ar-IQ')} زبون؟ لا يمكن سحبه بعد الإرسال.`}
            className="space-y-3"
          >
            <Input label="العنوان" name="title" required minLength={2} maxLength={80} placeholder="مثال: خصم 20٪ على القرطاسية" />
            <Textarea label="النص" name="body" required minLength={2} maxLength={500} rows={4} placeholder="تفاصيل العرض أو الخبر، حتى 500 حرف" />
            <ImageUpload name="image_path" label="صورة (اختيارية)" folder="announcements" />
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label="عند الضغط على الإعلان" name="link_type" defaultValue="none" options={LINKS} />
              <Input label="قيمة الرابط" name="link_value" ltr hint="للقسم أو المنتج أو الرابط الخارجي فقط" />
            </div>

            <div className="rounded-lg border border-rule bg-paper p-3 text-[13px] leading-6 text-muted">
              {`يصل إلى ${audience.customers.toLocaleString('ar-IQ')} زبون في مركز الإشعارات داخل التطبيق، ويظهر تنبيهًا فوريًا لمن يكون التطبيق مفتوحًا عنده. يبقى بالتطبيق 24 ساعة وبعدها ينحذف تلقائيًا.`}
              {audience.push_enabled > 0 ? (
                <> {`منهم ${audience.push_enabled.toLocaleString('ar-IQ')} يستلمونه إشعارًا على الهاتف حتى والتطبيق مغلق.`}</>
              ) : (
                <>
                  {' '}
                  <b className="font-semibold text-ink-text">لا توجد بعد أجهزة مسجّلة للإشعار والتطبيق مغلق</b>
                  {' — يعمل ذلك بعد ربط التطبيق بـ Firebase.'}
                </>
              )}
            </div>
            <div>
              <Submit>إرسال الإعلان</Submit>
            </div>
          </ActionForm>
        </Section>

        <Section title="الإعلانات المرسلة">
          {!sent.length ? (
            <Empty title="لم ترسل أي إعلان بعد" body="الإعلانات التي ترسلها تظهر هنا مع عدد من وصلهم ومن قرأها." />
          ) : (
            <ul className="divide-y divide-rule">
              {sent.map((a) => {
                const img = a.image_path ? publicUrl(a.image_path) : null;
                return (
                  <li key={a.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                    {img ? <img src={img} alt="" className="size-16 shrink-0 rounded-lg border border-rule object-cover" /> : null}
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-ink-text">{a.title}</p>
                      <p className="line-clamp-2 text-[13px] text-muted">{a.body}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px] text-faint">
                        <span>{formatDateTime(a.created_at)}</span>
                        {a.sent_by ? <span>{a.sent_by}</span> : null}
                        <Pill>{`وصل ${a.recipients.toLocaleString('ar-IQ')}`}</Pill>
                        <Pill tone="success">{`قرأه ${a.read_count.toLocaleString('ar-IQ')}`}</Pill>
                        {a.push_sent > 0 ? <Pill>{`على الهاتف ${a.push_sent.toLocaleString('ar-IQ')}`}</Pill> : null}
                        {a.link_type !== 'none' ? <Pill tone="attention">{LINK_LABEL[a.link_type] ?? a.link_type}</Pill> : null}
                        {a.expired ? (
                          <Pill>انحذف من التطبيق</Pill>
                        ) : a.expires_at ? (
                          <span>{`ينحذف من التطبيق ${formatDateTime(a.expires_at)}`}</span>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
