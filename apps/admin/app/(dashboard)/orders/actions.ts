'use server';
import { revalidatePath } from 'next/cache';
import { messageSchema, quoteFormSchema, firstError, type OrderStatus, type PaymentStatus } from '@retaj/shared';
import { assertPerm, ActionError } from '@/lib/auth';
import { check, run, str, strOrNull, type ActionState } from '@/lib/action';
import { createClient } from '@/lib/supabase/server';

export async function updateStatus(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('orders');
    const supabase = await createClient();
    const id = str(fd, 'order_id');
    check(await supabase.rpc('update_order_status', { p_order_id: id, p_to: str(fd, 'to') as OrderStatus, p_note: strOrNull(fd, 'note') }));
    revalidatePath(`/orders/${id}`);
    return 'تم تحديث الحالة وإبلاغ الزبون.';
  });
}

export async function setEta(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('orders');
    const supabase = await createClient();
    const id = str(fd, 'order_id');
    const v = str(fd, 'eta');
    // حقل datetime-local بتوقيت بغداد
    const eta = v ? new Date(`${v}:00+03:00`).toISOString() : null;
    check(await supabase.rpc('set_order_eta', { p_order_id: id, p_eta: eta }));
    revalidatePath(`/orders/${id}`);
    return 'تم حفظ الموعد المتوقع.';
  });
}

export async function recordPayment(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('orders');
    const supabase = await createClient();
    const id = str(fd, 'order_id');
    check(await supabase.rpc('record_payment', { p_order_id: id, p_status: str(fd, 'status') as PaymentStatus, p_note: strOrNull(fd, 'note') }));
    revalidatePath(`/orders/${id}`);
    return 'تم تسجيل الدفع.';
  });
}

export async function sendQuote(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('quotes');
    const id = str(fd, 'order_id');
    const descriptions = fd.getAll('desc').map(String);
    const items = descriptions
      .map((d, i) => ({
        order_item_id: String(fd.getAll('order_item_id')[i] ?? '') || null,
        description: d,
        quantity: String(fd.getAll('qty')[i] ?? '1'),
        unit_price_iqd: String(fd.getAll('unit')[i] ?? ''),
      }))
      .filter((x) => x.description.trim() || x.unit_price_iqd);
    const parsed = quoteFormSchema.safeParse({
      items,
      delivery_fee_iqd: str(fd, 'delivery_fee'),
      notes: strOrNull(fd, 'notes'),
      valid_until: strOrNull(fd, 'valid_until'),
    });
    if (!parsed.success) throw new ActionError(firstError(parsed.error));
    const supabase = await createClient();
    check(
      await supabase.rpc('send_quote', {
        p_order_id: id,
        p_items: parsed.data.items,
        p_delivery_fee_iqd: parsed.data.delivery_fee_iqd,
        p_notes: parsed.data.notes ?? null,
        p_valid_until: parsed.data.valid_until ? new Date(`${parsed.data.valid_until}T23:59:00+03:00`).toISOString() : null,
      }),
    );
    revalidatePath(`/orders/${id}`);
    return 'أُرسل العرض للزبون بانتظار موافقته.';
  });
}

export async function replyMessage(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('messages');
    const parsed = messageSchema.safeParse({ body: str(fd, 'body') });
    if (!parsed.success) throw new ActionError(firstError(parsed.error));
    const supabase = await createClient();
    const id = str(fd, 'order_id');
    check(await supabase.from('messages').insert({ order_id: id, body: parsed.data.body }));
    await supabase.rpc('mark_messages_read', { p_order_id: id });
    revalidatePath('/', 'layout');
    return 'أُرسلت الرسالة.';
  });
}

/** تُستدعى عند فتح صفحة الطلب: تعلّم رسائل الزبون فيه كمقروءة. */
export async function markMessagesRead(orderId: string): Promise<boolean> {
  try {
    await assertPerm('orders');
  } catch {
    return false;
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc('mark_messages_read', { p_order_id: orderId });
  if (error) return false;
  revalidatePath('/', 'layout');
  return true;
}

/** من صفحة الرسائل: تعليم كل رسائل الزبائن غير المقروءة كمقروءة. */
export async function markAllMessagesRead(_: ActionState, __: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('messages');
    const supabase = await createClient();
    const { data, error } = await supabase.from('messages').select('order_id').eq('sender_role', 'customer').is('read_at', null).limit(1000);
    if (error) throw error;
    const ids = [...new Set((data ?? []).map((m) => m.order_id as string))];
    for (const id of ids) check(await supabase.rpc('mark_messages_read', { p_order_id: id }));
    revalidatePath('/', 'layout');
    return ids.length ? 'عُلّمت كل الرسائل كمقروءة.' : 'لا توجد رسائل غير مقروءة.';
  });
}

export async function addInternalNote(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('orders');
    const body = str(fd, 'body');
    if (body.length < 1) throw new ActionError('اكتب الملاحظة.');
    const supabase = await createClient();
    const id = str(fd, 'order_id');
    check(await supabase.from('internal_order_notes').insert({ order_id: id, body: body.slice(0, 2000) }));
    revalidatePath(`/orders/${id}`);
    return 'أُضيفت الملاحظة الداخلية.';
  });
}
