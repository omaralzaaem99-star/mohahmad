'use server';
import { revalidatePath } from 'next/cache';
import { ActionError, assertPerm } from '@/lib/auth';
import { bool, check, num, run, str, type ActionState } from '@/lib/action';
import { createClient } from '@/lib/supabase/server';

function intIn(v: number | null, min: number, max: number, msg: string): number {
  if (v == null || !Number.isInteger(v) || v < min || v > max) throw new ActionError(msg);
  return v;
}

/** العرض والسعر والخصم — يسري على طلبات الاشتراك الجديدة والتجديدات فقط */
export async function saveProSettings(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const title = str(fd, 'title');
    if (title.length < 2 || title.length > 60) throw new ActionError('اسم الاشتراك بين 2 و60 حرفًا.');
    const benefits = str(fd, 'benefits')
      .split('\n')
      .map((b) => b.trim())
      .filter(Boolean)
      .slice(0, 12)
      .map((b) => b.slice(0, 160));
    const supabase = await createClient();
    check(
      await supabase
        .from('pro_settings')
        .update({
          title,
          description: str(fd, 'description').slice(0, 1000),
          benefits,
          terms_note: str(fd, 'terms_note').slice(0, 1500) || null,
          price_iqd: intIn(num(fd, 'price_iqd'), 0, 100_000_000, 'سعر الاشتراك غير صحيح.'),
          duration_days: intIn(num(fd, 'duration_days'), 1, 3650, 'مدة الاشتراك بين 1 و3650 يومًا.'),
          default_discount_pct: intIn(num(fd, 'default_discount_pct'), 0, 100, 'نسبة الخصم بين 0 و100.'),
          discount_scope: str(fd, 'discount_scope') === 'selected' ? 'selected' : 'all',
          quote_discount: bool(fd, 'quote_discount'),
          accepting_requests: bool(fd, 'accepting_requests'),
        })
        .eq('id', true),
    );
    revalidatePath('/pro/settings');
    return 'تم الحفظ. التغيير يسري على طلبات الاشتراك الجديدة والتجديدات؛ المشتركون الحاليون يحتفظون بمزاياهم.';
  });
}

/** قاعدة خصم: target = "category:<id>" | "product:<id>" | "service:<id>" | "print" */
export async function addProRule(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const target = str(fd, 'target');
    const [type, id] = target.split(':');
    if (!['category', 'product', 'service', 'print'].includes(type ?? '')) throw new ActionError('اختر القسم أو المنتج أو الخدمة.');
    if (type !== 'print' && !id) throw new ActionError('اختر القسم أو المنتج أو الخدمة.');
    const mode = str(fd, 'mode') === 'exclude' ? 'exclude' : 'include';
    const pctRaw = num(fd, 'discount_pct');
    const pct = mode === 'include' && pctRaw != null ? intIn(pctRaw, 1, 100, 'النسبة الخاصة بين 1 و100.') : null;
    const row: Record<string, unknown> = { target_type: type, mode, discount_pct: pct };
    if (type === 'category') row.category_id = id;
    if (type === 'product') row.product_id = id;
    if (type === 'service') row.service_id = id;
    const supabase = await createClient();
    const { error } = await supabase.from('pro_discount_rules').insert(row);
    if (error?.code === '23505') throw new ActionError('لهذا العنصر قاعدة مسبقًا. احذفها أولًا لتغييرها.');
    if (error) throw error;
    revalidatePath('/pro/settings');
    return mode === 'exclude' ? 'أُضيف الاستثناء.' : 'أُضيفت القاعدة.';
  });
}

export async function deleteProRule(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const supabase = await createClient();
    check(await supabase.from('pro_discount_rules').delete().eq('id', str(fd, 'id')));
    revalidatePath('/pro/settings');
    return 'حُذفت القاعدة.';
  });
}

/** التوصيل المجاني: تفعيل، كل المناطق المدعومة أو مناطق محددة، وحد أدنى بعد الخصم (فارغ = بلا حد) */
export async function saveFreeDelivery(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const enabled = bool(fd, 'enabled');
    const all = str(fd, 'zones_mode') !== 'selected';
    const zones = [...new Set(fd.getAll('zones').map(String).filter(Boolean))];
    const minRaw = num(fd, 'min_iqd');
    const min = minRaw == null ? null : intIn(minRaw, 0, 100_000_000, 'الحد الأدنى غير صحيح.');
    if (enabled && !all && zones.length === 0) throw new ActionError('اختر منطقة واحدة على الأقل، أو اجعله لكل المناطق المدعومة.');
    const supabase = await createClient();
    check(
      await supabase
        .from('pro_settings')
        .update({ free_delivery_enabled: enabled, free_delivery_all_zones: all, free_delivery_min_iqd: min })
        .eq('id', true),
    );
    const { data: current } = await supabase.from('pro_free_delivery_zones').select('zone_id');
    const have = new Set((current ?? []).map((z) => z.zone_id as string));
    const want = new Set(all ? [] : zones);
    const remove = [...have].filter((z) => !want.has(z));
    const add = [...want].filter((z) => !have.has(z));
    if (remove.length) check(await supabase.from('pro_free_delivery_zones').delete().in('zone_id', remove));
    if (add.length) check(await supabase.from('pro_free_delivery_zones').insert(add.map((zone_id) => ({ zone_id }))));
    revalidatePath('/pro/delivery');
    return 'تم حفظ شروط التوصيل المجاني للاشتراكات الجديدة والتجديدات.';
  });
}

// ---------------------------------------------------------------------
// طلبات الاشتراك
// ---------------------------------------------------------------------
export async function approveProRequest(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('subscriptions');
    const supabase = await createClient();
    check(await supabase.rpc('approve_pro_request', { p_request_id: str(fd, 'id'), p_note: str(fd, 'note') || null }));
    revalidatePath('/pro/requests');
    revalidatePath(`/pro/requests/${str(fd, 'id')}`);
    return 'تم تأكيد استلام المبلغ وتفعيل الاشتراك، وسُجلت حصة الجهة ووصل إشعار للزبون.';
  });
}

export async function rejectProRequest(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('subscriptions');
    const supabase = await createClient();
    check(await supabase.rpc('reject_pro_request', { p_request_id: str(fd, 'id'), p_reason: str(fd, 'reason') }));
    revalidatePath('/pro/requests');
    revalidatePath(`/pro/requests/${str(fd, 'id')}`);
    return 'رُفض الطلب ووصل السبب للزبون.';
  });
}

export async function refundProRequest(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const supabase = await createClient();
    check(await supabase.rpc('refund_pro_request', { p_request_id: str(fd, 'id'), p_reason: str(fd, 'reason') }));
    revalidatePath('/pro/requests');
    revalidatePath(`/pro/requests/${str(fd, 'id')}`);
    revalidatePath('/pro/subscriptions');
    return 'سُجل الاسترداد وتسوية عكسية لحصة الجهة. العملية الأصلية باقية في السجل.';
  });
}

export async function cancelProSubscription(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const supabase = await createClient();
    check(await supabase.rpc('cancel_pro_subscription', { p_user_id: str(fd, 'user_id'), p_reason: str(fd, 'reason') }));
    revalidatePath('/pro/subscriptions');
    return 'أُلغي الاشتراك. حصة الجهة المكتسبة لا تتغير.';
  });
}
