import { formatBytes, formatDateTime, storyLabels, type OrderStatus, type StoryPreviewFile, type StoryRequest } from '@retaj/shared';
import { ActionForm, Submit } from '@/components/forms';
import { Notice, Pill, Section } from '@/components/ui';
import { deleteStoryPreviewFile, labelStoryPreviewFile, sendStoryPreview } from '../../hikayati/actions';
import { StoryPreviewUploader } from './StoryPreviewUploader';

type Req = StoryRequest & { story_preview_files: StoryPreviewFile[] };

/** «حكايتي» في صفحة الطلب: بيانات النموذج والصور، ورفع المعاينة وإرسالها للزبون */
export function StorySection({ r, orderId, orderStatus }: { r: Req; orderId: string; orderStatus: OrderStatus }) {
  const closed = orderStatus === 'completed' || orderStatus === 'cancelled';
  const files = [...(r.story_preview_files ?? [])].sort((a, b) => a.sort - b.sort || a.created_at.localeCompare(b.created_at));
  const tone = r.preview_status === 'approved' ? 'success' : r.preview_status === 'changes_requested' ? 'attention' : r.preview_status === 'sent' ? 'info' : 'neutral';
  const printingWithoutApproval =
    r.preview_status !== 'approved' && ['ready_for_pickup', 'out_for_delivery', 'completed'].includes(orderStatus);

  const rows: [string, string | null][] = [
    ['الاسم', r.child_name],
    ['العمر', `${r.child_age} سنوات (لأسلوب اللغة فقط، لا يُذكر في النص)`],
    ['النوع', storyLabels.gender(r.child_gender)],
    ['عالم المغامرة', storyLabels.world(r.world, r.world_custom)],
    ['القيمة المستفادة', storyLabels.lesson(r.lesson)],
    ['أسلوب الرسم', storyLabels.style(r.art_style)],
    ['ملابس البطل', storyLabels.outfit(r.outfit)],
    ['المناسبة', r.occasion === 'none' ? null : storyLabels.occasion(r.occasion)],
    ['المرافق', r.companion_relation ? `${storyLabels.relation(r.companion_relation)} — ${r.companion_name ?? ''}` : null],
    ['تفاصيل يحبها الطفل', r.favorites],
  ];

  return (
    <Section
      title={`حكايتي — قصة ${r.child_name}`}
      actions={<Pill tone={tone}>{storyLabels.preview(r.preview_status)}</Pill>}
    >
      <div className="space-y-5">
        {printingWithoutApproval ? <Notice tone="danger">تنبيه: الطلب تقدم للتسليم والزبون لم يوافق على المعاينة بعد.</Notice> : null}
        {r.preview_status === 'changes_requested' && r.customer_response_note ? (
          <Notice tone="attention">طلب الزبون تعديلًا ({formatDateTime(r.customer_response_at!)}): {r.customer_response_note}</Notice>
        ) : null}
        {r.preview_status === 'approved' ? (
          <Notice tone="success">وافق الزبون على المعاينة {r.customer_response_at ? formatDateTime(r.customer_response_at) : ''}. جاهزة للطباعة.{r.customer_response_note ? ` ملاحظته: ${r.customer_response_note}` : ''}</Notice>
        ) : null}

        <div className="grid gap-5 lg:grid-cols-[1fr_auto]">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[14px]">
            {rows.filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd className="font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="flex gap-3">
            <Photo id={r.child_photo_file_id} label="صورة الطفل" />
            {r.companion_relation ? <Photo id={r.companion_photo_file_id} label={`صورة ${storyLabels.relation(r.companion_relation)}`} /> : null}
          </div>
        </div>
        {r.dedication ? (
          <div className="rounded-lg bg-gold-soft px-3 py-2 text-[14px]">
            <span className="text-gold-text">إهداء الغلاف:</span> {r.dedication}
          </div>
        ) : null}

        <div className="space-y-3 border-t border-rule pt-4">
          <p className="font-semibold">ملفات المعاينة للزبون {r.preview_round ? `(أُرسلت ${r.preview_round} ${r.preview_round === 1 ? 'مرة' : 'مرات'})` : ''}</p>
          {files.length ? (
            <ul className="flex flex-wrap gap-2">
              {files.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-rule bg-paper px-3 py-1.5 text-[13px]">
                  {f.mime_type === 'video/mp4' ? <Pill tone="info">فيديو</Pill> : f.mime_type === 'application/pdf' ? <Pill>PDF</Pill> : null}
                  {!closed ? (
                    <ActionForm action={labelStoryPreviewFile} className="flex items-center gap-1">
                      <input type="hidden" name="id" value={f.id} />
                      <input type="hidden" name="order_id" value={orderId} />
                      <input name="label" list="story-preview-labels" defaultValue={f.label ?? ''} maxLength={60} placeholder="العنوان" className="field h-8 w-36 py-0 text-[13px]" aria-label={`عنوان ${f.name}`} />
                      <button type="submit" className="text-ink hover:underline">حفظ</button>
                    </ActionForm>
                  ) : f.label ? <span className="font-semibold">{f.label}</span> : null}
                  <span className="max-w-48 truncate text-muted">{f.name}</span>
                  <span className="text-faint">{formatBytes(f.size_bytes)}</span>
                  <a href={`/admin/story-files/${f.id}`} target="_blank" rel="noreferrer" className="text-ink hover:underline">فتح</a>
                  {!closed ? (
                    <ActionForm action={deleteStoryPreviewFile} confirm={`حذف ${f.name}؟`}>
                      <input type="hidden" name="id" value={f.id} />
                      <input type="hidden" name="order_id" value={orderId} />
                      <button type="submit" className="text-danger hover:underline">حذف</button>
                    </ActionForm>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-faint">لم تُرفع ملفات بعد. ارفع كتاب القصة (PDF أو صور)، وما يشمله الباكيج: كتاب الألعاب، الستيكرات، فيديو الأغنية.</p>
          )}
          {closed ? (
            <p className="text-[13px] text-faint">الطلب مغلق؛ لا يمكن تعديل المعاينة.</p>
          ) : (
            <>
              <StoryPreviewUploader requestId={r.id} orderId={orderId} />
              {files.length ? (
                <ActionForm action={sendStoryPreview} resetOnSuccess className="space-y-2 rounded-lg border border-rule p-3">
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="order_id" value={orderId} />
                  <label className="block">
                    <span className="label">ملاحظة للزبون مع المعاينة (اختيارية)</span>
                    <input name="note" maxLength={500} className="field" placeholder="مثال: هذه المسودة الأولى، أخبرنا بأي تعديل" />
                  </label>
                  <Submit>
                    {r.preview_status === 'sent' ? 'إعادة إرسال المعاينة' : r.preview_round ? 'إرسال المعاينة المعدّلة' : 'إرسال المعاينة للزبون'}
                  </Submit>
                  <p className="text-[12px] text-muted">يصله إشعار، ويرى الملفات في صفحة الطلب، ويوافق أو يطلب تعديلًا (يصلكم رده في المراسلة).</p>
                </ActionForm>
              ) : null}
            </>
          )}
        </div>
      </div>
    </Section>
  );
}

function Photo({ id, label }: { id: string | null; label: string }) {
  if (!id) {
    return (
      <div className="flex size-28 items-center justify-center rounded-lg border border-dashed border-rule-strong text-center text-[12px] text-faint">
        {label}: لم تُرفق
      </div>
    );
  }
  return (
    <a href={`/admin/files/${id}`} target="_blank" rel="noreferrer" className="block text-center text-[12px] text-muted hover:text-ink">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/admin/files/${id}`} alt={label} className="mb-1 size-28 rounded-lg border border-rule object-cover" />
      {label}
    </a>
  );
}
