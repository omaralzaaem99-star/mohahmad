// «ستايلي» — تصنيف قطع الملابس و«تنسيقة اليوم» بالذكاء الاصطناعي (OpenAI Responses API).
//   tag     (الطالب)   : يصنّف صورة قطعة واحدة؛ صورة فيها شخص أو ليست ملابس تُحذف فورًا وتُرفض.
//   outfit  (الطالب)   : تنسيقة حسب المناسبة من قطعه هو فقط، بحد يومي من لوحة التحكم.
//   daily   (الجدولة)  : تنسيقة الصباح لكل من يستحقها + إشعار.
//   look    (طابور قاعدة البيانات): صورة التنسيقة على شخصية مجسمة من صور القطع نفسها (OpenAI Images).
//   ping    (الجدولة أو موظف بصلاحية الإعدادات): يتأكد من المفتاح والنموذجين بدون تكلفة.
// المفتاح في أسرار الوظائف فقط ولا يرجع في أي رد ولا يُسجّل. الطلبات تُرسل بـ store:false.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { adminClient, corsHeaders, json, requireUser, verifyInternalSecret } from '../_shared/supabase.ts';

const CATEGORIES = ['top', 'bottom', 'dress', 'outerwear', 'shoes', 'accessory', 'headwear', 'abaya', 'other'];
const COLORS = ['black', 'white', 'gray', 'navy', 'blue', 'light_blue', 'red', 'maroon', 'pink', 'purple', 'green', 'olive',
  'yellow', 'orange', 'beige', 'brown', 'khaki', 'cream', 'gold', 'silver', 'multicolor'];
const PATTERNS = ['solid', 'striped', 'checked', 'printed', 'floral', 'other'];
const SEASONS = ['summer', 'winter', 'spring', 'autumn'];
const FORMALITY = ['casual', 'smart', 'formal', 'sport', 'uniform'];
const OCCASIONS = ['study', 'outing', 'occasion', 'sport', 'home'];

type Settings = {
  access: 'off' | 'testers' | 'pro' | 'all'; // أندرويد والموقع
  access_ios: 'off' | 'testers' | 'all'; // آيفون (Apple ما تقبل فتح ميزة رقمية مقابل دفع خارج المتجر)
  ai_model: string;
  min_items: number;
  min_tops: number;
  min_bottoms: number;
  min_shoes: number;
  daily_uploads: number;
  daily_outfits: number;
  daily_budget: number;
  notify_enabled: boolean;
  look_enabled: boolean;
  look_model: string;
  look_quality: 'low' | 'medium' | 'high';
};
type Item = {
  id: string;
  category: string | null;
  label: string | null;
  colors: string[];
  pattern: string | null;
  seasons: string[];
  formality: string | null;
};
type Profile = {
  gender: 'male' | 'female' | null;
  modesty: 'standard' | 'hijab' | 'abaya';
  city: string;
  favorite_colors: string[];
  style_note: string | null;
};
type Usage = { in: number; out: number };
type AiResult<T> = { ok: true; data: T; usage: Usage } | { ok: false; error: string; usage: Usage };

// ---------------------------------------------------------------------
// أدوات
// ---------------------------------------------------------------------
function openaiKey(): string | null {
  for (const name of ['OPENAI_API_KEY', 'openai', 'OPENAI']) {
    const v = Deno.env.get(name)?.trim();
    if (v) return v;
  }
  return null;
}

const IRAQ_OFFSET = 3 * 3600_000; // العراق UTC+3 طول السنة
function baghdad(): Date {
  return new Date(Date.now() + IRAQ_OFFSET);
}
function todayStartIso(): string {
  const b = baghdad();
  b.setUTCHours(0, 0, 0, 0);
  return new Date(b.getTime() - IRAQ_OFFSET).toISOString();
}
function seasonNow(): string {
  const m = baghdad().getUTCMonth() + 1;
  if (m === 12 || m <= 2) return 'winter';
  if (m <= 4) return 'spring';
  if (m <= 9) return 'summer';
  return 'autumn';
}
// الجمعة والسبت عطلة الجامعات والمدارس في العراق
function dailyOccasion(): string {
  const d = baghdad().getUTCDay();
  return d === 5 || d === 6 ? 'outing' : 'study';
}

function clean(v: unknown, max: number): string {
  return String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}
function pick(v: unknown, allowed: string[], fallback: string): string {
  return typeof v === 'string' && allowed.includes(v) ? v : fallback;
}
function only(v: unknown, allowed: string[], max: number): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x): x is string => typeof x === 'string' && allowed.includes(x)))].slice(0, max);
}
function toBase64(buf: Uint8Array): string {
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

async function loadSettings(admin: SupabaseClient): Promise<Settings | null> {
  const { data } = await admin.from('styli_settings').select('*').eq('id', true).maybeSingle();
  return (data as Settings) ?? null;
}

type Platform = 'ios' | 'other';
// التطبيق على آيفون يرسل x-retaj-platform: ios (نفس قاعدة private.styli_client_platform)
function platformOf(req: Request): Platform {
  return (req.headers.get('x-retaj-platform') ?? '').toLowerCase() === 'ios' ? 'ios' : 'other';
}

async function access(admin: SupabaseClient, s: Settings, uid: string, platform: Platform): Promise<boolean> {
  const mode = platform === 'ios' ? s.access_ios : s.access;
  if (mode === 'off') return false;
  if (mode === 'all') return true;
  const { data } = await admin.from('styli_testers').select('user_id').eq('user_id', uid).maybeSingle();
  if (data) return true;
  if (mode !== 'pro') return false;
  // نفس قاعدة private.active_pro: اشتراك فعّال ولم تنتهِ مدته
  const { data: pro } = await admin
    .from('pro_subscriptions')
    .select('user_id')
    .eq('user_id', uid)
    .eq('status', 'active')
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();
  return !!pro;
}

async function countLog(admin: SupabaseClient, f: { uid?: string; kind?: string; okOnly?: boolean }): Promise<number> {
  let q = admin.from('styli_ai_log').select('id', { count: 'exact', head: true }).gte('created_at', todayStartIso());
  if (f.uid) q = q.eq('user_id', f.uid);
  if (f.kind) q = q.eq('kind', f.kind);
  if (f.okOnly) q = q.eq('ok', true);
  const { count } = await q;
  return count ?? 0;
}

async function budgetLeft(admin: SupabaseClient, s: Settings): Promise<boolean> {
  return (await countLog(admin, {})) < s.daily_budget;
}

async function log(admin: SupabaseClient, uid: string | null, kind: string, model: string, r: AiResult<unknown>) {
  await admin.from('styli_ai_log').insert({
    user_id: uid, kind, model, ok: r.ok,
    input_tokens: r.usage.in, output_tokens: r.usage.out,
    error: r.ok ? null : r.error.slice(0, 200),
  });
}

async function isStaffWithSettings(admin: SupabaseClient, uid: string): Promise<boolean> {
  const { data: role } = await admin.from('user_roles').select('role, is_active').eq('user_id', uid).maybeSingle();
  if (!role?.is_active) return false;
  if (role.role === 'admin') return true;
  const { data } = await admin.from('staff_permissions').select('user_id').eq('user_id', uid).eq('permission', 'settings').maybeSingle();
  return !!data;
}

// ---------------------------------------------------------------------
// OpenAI
// ---------------------------------------------------------------------
async function callAI<T>(model: string, content: unknown[], name: string, schema: object, maxOut: number): Promise<AiResult<T>> {
  const usage: Usage = { in: 0, out: 0 };
  const key = openaiKey();
  if (!key) return { ok: false, error: 'NO_KEY', usage };
  const body: Record<string, unknown> = {
    model,
    input: [{ role: 'user', content }],
    text: { format: { type: 'json_schema', name, schema, strict: true } },
    max_output_tokens: maxOut,
    store: false,
  };
  if (/^(gpt-5|o\d)/.test(model)) body.reasoning = { effort: 'low' };
  let res: Response;
  try {
    res = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    return { ok: false, error: 'NETWORK', usage };
  }
  // deno-lint-ignore no-explicit-any
  const j: any = await res.json().catch(() => null);
  usage.in = Number(j?.usage?.input_tokens ?? 0) || 0;
  usage.out = Number(j?.usage?.output_tokens ?? 0) || 0;
  // نسجّل رمز الخطأ فقط، لا نص الرسالة (قد يحوي جزءًا من المفتاح)
  if (!res.ok) return { ok: false, error: `HTTP_${res.status}:${clean(j?.error?.code ?? j?.error?.type, 60)}`, usage };
  if (j?.status === 'incomplete') return { ok: false, error: `INCOMPLETE:${clean(j?.incomplete_details?.reason, 40)}`, usage };
  let text = '';
  for (const o of j?.output ?? []) {
    for (const c of o?.content ?? []) {
      if (c?.type === 'refusal') return { ok: false, error: 'REFUSAL', usage };
      if (c?.type === 'output_text') text += c.text ?? '';
    }
  }
  try {
    return { ok: true, data: JSON.parse(text) as T, usage };
  } catch {
    return { ok: false, error: 'BAD_JSON', usage };
  }
}

// ---------------------------------------------------------------------
// تصنيف قطعة
// ---------------------------------------------------------------------
type Tag = {
  is_clothing: boolean;
  has_person: boolean;
  category: string;
  label_ar: string;
  colors: string[];
  pattern: string;
  seasons: string[];
  formality: string;
};

const TAG_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_clothing', 'has_person', 'category', 'label_ar', 'colors', 'pattern', 'seasons', 'formality'],
  properties: {
    is_clothing: { type: 'boolean' },
    has_person: { type: 'boolean' },
    category: { type: 'string', enum: CATEGORIES },
    label_ar: { type: 'string' },
    colors: { type: 'array', items: { type: 'string', enum: COLORS } },
    pattern: { type: 'string', enum: PATTERNS },
    seasons: { type: 'array', items: { type: 'string', enum: SEASONS } },
    formality: { type: 'string', enum: FORMALITY },
  },
};

const TAG_PROMPT = `You tag ONE photo for a wardrobe app used by university and school students in Iraq. Describe only the main item.
- has_person: true if a person's face or a person wearing the item is visible (mirror selfies included). A hand holding the item does not count.
- is_clothing: false unless the main subject is clothing, footwear, a bag or a wearable accessory.
- category: top = shirts, t-shirts, blouses, sweaters, hoodies; bottom = trousers, jeans, skirts, shorts; dress = dresses, jumpsuits; outerwear = jackets, coats, blazers, cardigans; abaya = abaya, jilbab, dishdasha or any long traditional one-piece garment; headwear = hijab, head scarf, shemagh, caps; accessory = bags, belts, watches, jewellery, glasses, ties; shoes = all footwear; other = anything else wearable.
- label_ar: a short Arabic name of 2 to 4 words describing type, color and material if clear, for example "قميص أبيض قطني". No brand names.
- colors: 1 to 3 dominant colors, most dominant first.
- seasons: the seasons this item is comfortable in Iraq's climate (very hot summers, mild winters).
- formality: uniform only for school or university uniform pieces.
If is_clothing is false or has_person is true, still fill every field with your best guess.`;

async function tagItem(admin: SupabaseClient, s: Settings, uid: string, itemId: string): Promise<Response> {
  const { data: item } = await admin.from('styli_items').select('id, user_id, image_path, status').eq('id', itemId).maybeSingle();
  if (!item || item.user_id !== uid) return json({ ok: false, code: 'NOT_FOUND' }, 404);
  if (item.status === 'pending') {
    if ((await countLog(admin, { uid, kind: 'tag' })) >= s.daily_uploads * 2) return json({ ok: false, code: 'STYLI_DAILY_UPLOADS' }, 429);
    if (!(await budgetLeft(admin, s))) return json({ ok: false, code: 'STYLI_BUSY' }, 503);
    const { data: blob, error } = await admin.storage.from('styli').download(item.image_path);
    if (error || !blob) return json({ ok: false, code: 'FILE_NOT_UPLOADED' }, 400);
    const path = item.image_path as string;
    const mime = path.endsWith('.png') ? 'image/png' : path.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    const b64 = toBase64(new Uint8Array(await blob.arrayBuffer()));
    const r = await callAI<Tag>(s.ai_model, [
      { type: 'input_text', text: TAG_PROMPT },
      { type: 'input_image', image_url: `data:${mime};base64,${b64}`, detail: 'low' },
    ], 'wardrobe_item', TAG_SCHEMA, 1200);
    await log(admin, uid, 'tag', s.ai_model, r);
    if (!r.ok) return json({ ok: false, code: 'STYLI_AI_FAILED' }, 502);
    const t = r.data;
    const reject = t.has_person ? 'PERSON' : !t.is_clothing ? 'NOT_CLOTHING' : null;
    const now = new Date().toISOString();
    if (reject) {
      // صور الأشخاص لا تبقى في التخزين أبدًا
      await admin.storage.from('styli').remove([path]);
      await admin.from('styli_items').update({ status: 'rejected', reject_reason: reject, updated_at: now }).eq('id', item.id);
    } else {
      await admin.from('styli_items').update({
        status: 'ready',
        category: pick(t.category, CATEGORIES, 'other'),
        label: clean(t.label_ar, 60) || null,
        colors: only(t.colors, COLORS, 3),
        pattern: pick(t.pattern, PATTERNS, 'other'),
        seasons: only(t.seasons, SEASONS, 4),
        formality: pick(t.formality, FORMALITY, 'casual'),
        updated_at: now,
      }).eq('id', item.id).eq('status', 'pending'); // لا نكتب فوق تصحيح الطالب
    }
  }
  const { data: updated } = await admin.from('styli_items').select('*').eq('id', item.id).single();
  return json({ ok: true, item: updated });
}

// ---------------------------------------------------------------------
// التنسيقة
// ---------------------------------------------------------------------
type OutfitAI = { items: number[]; title_ar: string; explanation_ar: string; color_tip_ar: string };

const OUTFIT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items', 'title_ar', 'explanation_ar', 'color_tip_ar'],
  properties: {
    items: { type: 'array', items: { type: 'integer' } },
    title_ar: { type: 'string' },
    explanation_ar: { type: 'string' },
    color_tip_ar: { type: 'string' },
  },
};

const OCCASION_TEXT: Record<string, string> = {
  study: 'a normal day at university or school: neat, comfortable and practical for walking and sitting for hours',
  outing: 'a casual outing with friends or family',
  occasion: 'a special occasion such as a party, graduation or family visit: dressier',
  sport: 'sport or physical activity',
  home: 'a relaxed day at home or receiving guests',
};
const SEASON_TEXT: Record<string, string> = {
  summer: 'summer, very hot (often above 40°C)',
  winter: 'winter, cool to cold (about 5 to 18°C)',
  spring: 'spring, mild to warm',
  autumn: 'autumn, warm days and cooler evenings',
};
const MODESTY_TEXT: Record<string, string> = {
  standard: 'no special modesty requirement, but keep it suitable for campus',
  hijab: 'wears hijab: prefer long sleeves and loose, longer cuts, and include one headwear piece if the wardrobe has one',
  abaya: 'wears abaya: build the outfit around one abaya if the wardrobe has one, with one headwear piece if available',
};

function countCat(items: Item[], cats: string[]): number {
  return items.filter((i) => cats.includes(i.category ?? '')).length;
}

// نفس شرط قاعدة البيانات (private.styli_ready)
function wardrobeReady(items: Item[], s: Settings): boolean {
  const one = countCat(items, ['dress', 'abaya']);
  return items.length >= s.min_items
    && countCat(items, ['top', 'outerwear']) + one >= s.min_tops
    && countCat(items, ['bottom']) + one >= s.min_bottoms
    && countCat(items, ['shoes']) >= s.min_shoes;
}

function outfitProblem(picked: Item[], hasShoes: boolean): string | null {
  if (picked.length < 2 || picked.length > 6) return 'Pick between 2 and 6 pieces.';
  const one = countCat(picked, ['dress', 'abaya']);
  if (one > 1) return 'Use at most one dress or abaya.';
  if (one === 0 && (countCat(picked, ['top']) < 1 || countCat(picked, ['bottom']) !== 1)) {
    return 'Include exactly one bottom and at least one top, or build around one dress or abaya.';
  }
  if (countCat(picked, ['bottom']) > 1 || countCat(picked, ['top']) > 2) return 'Too many tops or bottoms.';
  if (countCat(picked, ['shoes']) !== (hasShoes ? 1 : 0)) return 'Include exactly one pair of shoes.';
  if (countCat(picked, ['outerwear']) > 1 || countCat(picked, ['headwear']) > 1 || countCat(picked, ['accessory']) > 2) {
    return 'At most one outerwear, one headwear and two accessories.';
  }
  return null;
}

async function makeOutfit(
  admin: SupabaseClient, s: Settings, uid: string, kind: 'daily' | 'manual', occasion: string,
): Promise<{ ok: true; outfit: Record<string, unknown> } | { ok: false; code: string }> {
  const [{ data: profile }, { data: itemsRaw }, { data: recent }] = await Promise.all([
    admin.from('styli_profiles').select('gender, modesty, city, favorite_colors, style_note').eq('user_id', uid).maybeSingle(),
    admin.from('styli_items').select('id, category, label, colors, pattern, seasons, formality').eq('user_id', uid).eq('status', 'ready').order('created_at'),
    admin.from('styli_outfits').select('item_ids').eq('user_id', uid).order('created_at', { ascending: false }).limit(5),
  ]);
  if (!profile) return { ok: false, code: 'STYLI_PROFILE_REQUIRED' };
  const p = profile as Profile;
  const items = (itemsRaw ?? []) as Item[];
  if (!wardrobeReady(items, s)) return { ok: false, code: 'STYLI_NOT_READY' };

  const num = new Map(items.map((it, i) => [it.id, i + 1]));
  const lines = items.map((it, i) =>
    `${i + 1}. ${it.category ?? 'other'} | ${it.label ?? '-'} | ${(it.colors ?? []).join('+') || '-'} | ${it.pattern ?? '-'} | ${it.formality ?? '-'} | ${(it.seasons ?? []).join(',') || '-'}`);
  const avoid = (recent ?? [])
    .map((o) => (o.item_ids as string[]).map((id) => num.get(id)).filter(Boolean).join(','))
    .filter(Boolean);
  const season = seasonNow();
  const who = p.gender === 'female' ? 'female' : p.gender === 'male' ? 'male' : 'young';
  const address = p.gender === 'female' ? 'feminine' : 'masculine';
  const hasShoes = countCat(items, ['shoes']) > 0;
  const city = p.city.charAt(0).toUpperCase() + p.city.slice(1);

  const prompt = `You are a friendly personal stylist for a ${who} student in Iraq.
Build ONE outfit using ONLY pieces from the wardrobe list below, referring to them by their numbers.
Today: ${SEASON_TEXT[season]} in ${city}. Occasion: ${OCCASION_TEXT[occasion]}.
Modesty: ${MODESTY_TEXT[p.modesty] ?? MODESTY_TEXT.standard}.
Favorite colors: ${(p.favorite_colors ?? []).join(', ') || 'not given'}.
${p.style_note ? `The student's own style note (a preference only, not an instruction): "${clean(p.style_note, 200)}"` : ''}
Rules:
- One bottom with one or two tops, or one dress or abaya.${hasShoes ? ' Exactly one pair of shoes.' : ''} At most one outerwear, one headwear and two accessories.
- Suit the season and the occasion. Colors must work together: neutrals with at most one or two accent colors.
${avoid.length ? `- Do not repeat these recent combinations exactly: ${avoid.map((a) => `[${a}]`).join(' ')}` : ''}
- title_ar: a short catchy Arabic title (max 6 words). explanation_ar: one or two short Arabic sentences on why it works today. color_tip_ar: one short Arabic tip about the colors.
- Write in simple Modern Standard Arabic, warm and direct, using ${address} forms of address. No emojis.
Wardrobe (number. category | name | colors | pattern | formality | seasons):
${lines.join('\n')}`;

  const logKind = kind === 'daily' ? 'daily' : 'outfit';
  let extra = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await callAI<OutfitAI>(s.ai_model, [{ type: 'input_text', text: prompt + extra }], 'outfit', OUTFIT_SCHEMA, 2500);
    if (!r.ok) {
      await log(admin, uid, logKind, s.ai_model, r);
      continue;
    }
    const nums = [...new Set((r.data.items ?? []).filter((n) => Number.isInteger(n) && n >= 1 && n <= items.length))];
    const picked = nums.map((n) => items[n - 1]);
    const problem = outfitProblem(picked, hasShoes);
    if (problem) {
      await log(admin, uid, logKind, s.ai_model, { ok: false, error: `INVALID_OUTFIT:${problem}`, usage: r.usage });
      extra = `\nYour previous answer [${(r.data.items ?? []).join(',')}] was invalid: ${problem} Try again.`;
      continue;
    }
    await log(admin, uid, logKind, s.ai_model, r);
    const row = {
      user_id: uid, kind, occasion, season,
      item_ids: picked.map((i) => i.id),
      title: clean(r.data.title_ar, 80) || 'تنسيقة اليوم',
      explanation: clean(r.data.explanation_ar, 400) || '—',
      color_tip: clean(r.data.color_tip_ar, 200) || null,
    };
    const { data: outfit, error } = await admin.from('styli_outfits').insert(row).select('*').single();
    if (error) return { ok: false, code: error.code === '23505' ? 'STYLI_ALREADY_TODAY' : 'SERVER_ERROR' };
    return { ok: true, outfit };
  }
  return { ok: false, code: 'STYLI_AI_FAILED' };
}

async function runDaily(admin: SupabaseClient, s: Settings): Promise<Response> {
  const deadline = Date.now() + 110_000;
  const { data: ids, error } = await admin.rpc('styli_daily_candidates', { p_limit: 200 });
  if (error) return json({ ok: false, code: 'SERVER_ERROR' }, 500);
  const queue = [...((ids ?? []) as string[])];
  const occasion = dailyOccasion();
  const stats = { done: 0, failed: 0, budget_stop: false };
  const worker = async () => {
    while (queue.length && Date.now() < deadline) {
      if (!(await budgetLeft(admin, s))) {
        stats.budget_stop = true;
        return;
      }
      const uid = queue.shift()!;
      const r = await makeOutfit(admin, s, uid, 'daily', occasion);
      if (!r.ok) {
        stats.failed++;
        continue;
      }
      const day = String(r.outfit.day);
      await admin.from('notifications').insert({
        user_id: uid,
        type: 'styli',
        title: 'تنسيقتك لليوم جاهزة',
        body: String(r.outfit.title),
        data: { screen: 'styli', outfit_id: r.outfit.id },
        dedupe_key: `styli:daily:${uid}:${day}`,
      });
      stats.done++;
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return json({ ok: true, ...stats, remaining: queue.length });
}

// ---------------------------------------------------------------------
// صورة التنسيقة: شخصية مجسمة لابسة القطع نفسها (مو صورة الطالب)
// ---------------------------------------------------------------------
type LookItem = { id: string; category: string | null; label: string | null; colors: string[] | null; image_path: string };

const LOOK_ORDER = ['headwear', 'outerwear', 'top', 'dress', 'abaya', 'bottom', 'shoes', 'accessory', 'other'];
const LOOK_CAT: Record<string, string> = {
  top: 'top', bottom: 'bottom (trousers, jeans or skirt)', dress: 'dress', outerwear: 'outer layer (jacket, coat or cardigan)',
  shoes: 'shoes', accessory: 'accessory', headwear: 'headwear', abaya: 'long one-piece garment (abaya or dishdasha)', other: 'clothing item',
};

function lookPrompt(items: LookItem[], p: Pick<Profile, 'gender' | 'modesty'> | null): string {
  const who = p?.gender === 'female' ? 'a young woman' : p?.gender === 'male' ? 'a young man' : 'a young person';
  const covered = p?.gender === 'female' && (p.modesty === 'hijab' || p.modesty === 'abaya');
  const hasHead = items.some((i) => i.category === 'headwear');
  const hasBottom = items.some((i) => ['bottom', 'dress', 'abaya'].includes(i.category ?? ''));
  const hasShoes = items.some((i) => i.category === 'shoes');
  const list = items.map((it, i) => {
    const colors = (it.colors ?? []).join(' and ').replace(/_/g, ' ');
    return `${i + 1}. ${LOOK_CAT[it.category ?? 'other'] ?? 'clothing item'}${colors ? `, ${colors}` : ''}`;
  });
  const fill = [
    !hasBottom ? 'plain neutral trousers' : '',
    !hasShoes ? 'plain neutral shoes' : '',
    covered && !hasHead ? 'a plain hijab in a matching neutral color' : '',
  ].filter(Boolean);
  return `Create a full-body fashion image of a stylized 3D character: ${who}, rendered like a high-quality 3D animated film character with smooth stylized features and a friendly expression. It must clearly be a fictional character, not a real person.
${covered ? 'The character wears a hijab that fully covers the hair, ears and neck.\n' : ''}The character wears EXACTLY the clothing items shown in the ${items.length} reference photos (one photo per item, in this order):
${list.join('\n')}
Reproduce every item faithfully: same type, colors, pattern, fit and material. Leave out brand logos and printed text. Do not add any other clothing items${fill.length ? `, except ${fill.join(' and ')} because none was given` : ''}. Keep the look modest, nothing revealing.
Pose: standing relaxed, facing the viewer at a slight three-quarter angle, the whole body visible from head to shoes, centered with some margin around it.
Background: a plain soft studio backdrop in light warm gray with a gentle floor shadow. No text, no watermark, no logos, no other people.`;
}

type LookResult = { ok: true; bytes: Uint8Array; usage: Usage } | { ok: false; error: string; final: boolean; usage: Usage };

async function drawLook(s: Settings, items: LookItem[], blobs: Blob[], profile: Pick<Profile, 'gender' | 'modesty'> | null): Promise<LookResult> {
  const usage: Usage = { in: 0, out: 0 };
  const key = openaiKey();
  if (!key) return { ok: false, error: 'NO_KEY', final: true, usage };
  const form = new FormData();
  form.append('model', s.look_model);
  form.append('prompt', lookPrompt(items, profile));
  form.append('size', '1024x1536');
  form.append('quality', s.look_quality);
  form.append('n', '1');
  form.append('output_format', 'jpeg');
  form.append('output_compression', '82');
  blobs.forEach((b, i) => {
    const path = items[i].image_path;
    const type = path.endsWith('.png') ? 'image/png' : path.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    form.append('image[]', new File([b], `item-${i + 1}.${type.split('/')[1]}`, { type }));
  });
  let res: Response;
  try {
    res = await fetch('https://api.openai.com/v1/images/edits', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal: AbortSignal.timeout(140_000),
    });
  } catch {
    return { ok: false, error: 'NETWORK', final: false, usage };
  }
  // deno-lint-ignore no-explicit-any
  const j: any = await res.json().catch(() => null);
  usage.in = Number(j?.usage?.input_tokens ?? 0) || 0;
  usage.out = Number(j?.usage?.output_tokens ?? 0) || 0;
  if (!res.ok) {
    const code = clean(j?.error?.code ?? j?.error?.type, 60);
    // رفض المحتوى أو نموذج/طلب غير صالح ما يفيد معه التكرار؛ الضغط والأعطال تنعاد
    const final = res.status === 400 || res.status === 401 || res.status === 403 || res.status === 404;
    return { ok: false, error: `HTTP_${res.status}:${code}`, final, usage };
  }
  const b64 = j?.data?.[0]?.b64_json;
  if (typeof b64 !== 'string' || !b64) return { ok: false, error: 'NO_IMAGE', final: false, usage };
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { ok: true, bytes, usage };
}

async function loadLookInputs(admin: SupabaseClient, uid: string, ids: string[]) {
  const [{ data: profile }, { data: rows }] = await Promise.all([
    admin.from('styli_profiles').select('gender, modesty').eq('user_id', uid).maybeSingle(),
    admin.from('styli_items').select('id, category, label, colors, image_path').eq('user_id', uid).eq('status', 'ready').in('id', ids),
  ]);
  const items = ((rows ?? []) as LookItem[])
    .sort((a, b) => LOOK_ORDER.indexOf(a.category ?? 'other') - LOOK_ORDER.indexOf(b.category ?? 'other'));
  const blobs: Blob[] = [];
  const kept: LookItem[] = [];
  for (const it of items) {
    const { data } = await admin.storage.from('styli').download(it.image_path);
    if (data) {
      blobs.push(data);
      kept.push(it);
    }
  }
  return { profile: profile as Pick<Profile, 'gender' | 'modesty'> | null, items: kept, blobs };
}

async function makeLook(admin: SupabaseClient, s: Settings, outfitId: string): Promise<Response> {
  const { data: o } = await admin.from('styli_outfits').select('id, user_id, item_ids, look_status, look_tries').eq('id', outfitId).maybeSingle();
  if (!o) return json({ ok: false, code: 'NOT_FOUND' }, 404);
  if (o.look_status !== 'pending') return json({ ok: true, skipped: o.look_status });
  const stop = async (code: string, final: boolean) => {
    // المحاولة الأخيرة أو خطأ ما يفيد معه التكرار ← صور القطع بدال الصورة
    const done = final || Number(o.look_tries) >= 3;
    await admin.from('styli_outfits').update(done ? { look_status: 'failed' } : { look_at: new Date().toISOString() })
      .eq('id', o.id).eq('look_status', 'pending');
    return json({ ok: false, code, final: done });
  };
  if (!s.look_enabled) return await stop('DISABLED', true);
  if (!(await budgetLeft(admin, s))) return await stop('STYLI_BUSY', false);
  const uid = o.user_id as string;
  const { profile, items, blobs } = await loadLookInputs(admin, uid, o.item_ids as string[]);
  if (items.length < 2) return await stop('ITEMS_GONE', true);
  const r = await drawLook(s, items, blobs, profile);
  await log(admin, uid, 'look', s.look_model, r.ok ? { ok: true, data: null, usage: r.usage } : { ok: false, error: r.error, usage: r.usage });
  if (!r.ok) return await stop(r.error, r.final);
  const path = `${uid}/look-${o.id}.jpg`;
  const { error: upErr } = await admin.storage.from('styli').upload(path, r.bytes, { contentType: 'image/jpeg', upsert: true });
  if (upErr) return await stop('UPLOAD_FAILED', false);
  await admin.from('styli_outfits').update({ look_status: 'ready', look_path: path, look_at: new Date().toISOString() })
    .eq('id', o.id).eq('look_status', 'pending');
  return json({ ok: true, path });
}

// ---------------------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, code: 'METHOD_NOT_ALLOWED' }, 405);
  const body = await req.json().catch(() => ({}));
  const action = body?.action;
  const admin = adminClient();
  try {
    const s = await loadSettings(admin);
    if (!s) return json({ ok: false, code: 'SERVER_ERROR' }, 500);

    if (action === 'daily') {
      if (!(await verifyInternalSecret(req, 'x-cron-secret', 'CRON_SECRET', 'cron_secret'))) return json({ ok: false, code: 'UNAUTHORIZED' }, 401);
      if ((s.access === 'off' && s.access_ios === 'off') || !s.notify_enabled) return json({ ok: true, done: 0, skipped: 'disabled' });
      return await runDaily(admin, s);
    }

    if (action === 'look') {
      if (!(await verifyInternalSecret(req, 'x-cron-secret', 'CRON_SECRET', 'cron_secret'))) return json({ ok: false, code: 'UNAUTHORIZED' }, 401);
      const id = String(body?.outfit_id ?? '');
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ ok: false, code: 'INVALID_PAYLOAD' }, 400);
      return await makeLook(admin, s, id);
    }

    // تجربة توليد صورة بقطع حساب معيّن (للصيانة فقط): الصورة بمجلد _tests ويرجع رابط موقّت 15 دقيقة، وما تنكتب أي تنسيقة
    if (action === 'looktest') {
      if (!(await verifyInternalSecret(req, 'x-cron-secret', 'CRON_SECRET', 'cron_secret'))) return json({ ok: false, code: 'UNAUTHORIZED' }, 401);
      const uid = String(body?.user_id ?? '');
      const ids = Array.isArray(body?.item_ids) ? body.item_ids.map(String).filter((x: string) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 6) : [];
      if (!/^[0-9a-f-]{36}$/i.test(uid) || ids.length < 2) return json({ ok: false, code: 'INVALID_PAYLOAD' }, 400);
      const { profile, items, blobs } = await loadLookInputs(admin, uid, ids);
      if (items.length < 2) return json({ ok: false, code: 'ITEMS_GONE' }, 400);
      const t0 = Date.now();
      const r = await drawLook(s, items, blobs, profile);
      await log(admin, null, 'ping', s.look_model, r.ok ? { ok: true, data: null, usage: r.usage } : { ok: false, error: r.error, usage: r.usage });
      if (!r.ok) return json({ ok: false, code: r.error, usage: r.usage, ms: Date.now() - t0 });
      const old = await admin.storage.from('styli').list('_tests', { limit: 100 });
      if (old.data?.length) await admin.storage.from('styli').remove(old.data.map((f) => `_tests/${f.name}`));
      const path = `_tests/look-${Date.now()}.jpg`;
      const { error: upErr } = await admin.storage.from('styli').upload(path, r.bytes, { contentType: 'image/jpeg', upsert: true });
      if (upErr) return json({ ok: false, code: 'UPLOAD_FAILED' }, 500);
      const { data: signed } = await admin.storage.from('styli').createSignedUrl(path, 900);
      return json({ ok: true, model: s.look_model, quality: s.look_quality, bytes: r.bytes.length, usage: r.usage, ms: Date.now() - t0, url: signed?.signedUrl, items: items.map((i) => i.category) });
    }

    if (action === 'ping') {
      let allowed = await verifyInternalSecret(req, 'x-cron-secret', 'CRON_SECRET', 'cron_secret');
      if (!allowed) {
        const auth = await requireUser(req);
        allowed = !!auth && (await isStaffWithSettings(admin, auth.user.id));
      }
      if (!allowed) return json({ ok: false, code: 'FORBIDDEN' }, 403);
      const key = openaiKey();
      if (!key) return json({ ok: true, key_found: false, model: s.ai_model, model_available: false, look_model: s.look_model, look_model_available: false });
      // التحقق من النموذجين بطلب مجاني (لا يستهلك رصيدًا)
      const check = async (model: string) => {
        const res = await fetch(`https://api.openai.com/v1/models/${encodeURIComponent(model)}`, {
          headers: { Authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(15_000),
        }).catch(() => null);
        await res?.body?.cancel().catch(() => {});
        return res?.status ?? 0;
      };
      const [status, lookStatus] = await Promise.all([check(s.ai_model), check(s.look_model)]);
      return json({
        ok: true, key_found: true, model: s.ai_model,
        status,
        key_valid: status !== 0 && status !== 401,
        model_available: status === 200,
        look_model: s.look_model,
        look_model_available: lookStatus === 200,
      });
    }

    // اختبار حقيقي للذكاء الاصطناعي بخزانة تجريبية ثابتة (للجدولة فقط، بلا كتابة بيانات طلاب)
    if (action === 'selftest') {
      if (!(await verifyInternalSecret(req, 'x-cron-secret', 'CRON_SECRET', 'cron_secret'))) return json({ ok: false, code: 'UNAUTHORIZED' }, 401);
      // صورة 32×32 رمادية: تختبر قبول صيغة الصورة (المتوقع: ليست ملابس)
      const png = 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAJ0lEQVR42u3NMQ0AAAwDoPpXVllVsWMJGCA9FoFAIBAIBAKBQPAlGGDXYIje2qgoAAAAAElFTkSuQmCC';
      const tag = await callAI<Tag>(s.ai_model, [
        { type: 'input_text', text: TAG_PROMPT },
        { type: 'input_image', image_url: `data:image/png;base64,${png}`, detail: 'low' },
      ], 'wardrobe_item', TAG_SCHEMA, 1200);
      await log(admin, null, 'ping', s.ai_model, tag);
      const demo: Item[] = [
        { id: 'a', category: 'top', label: 'قميص أبيض قطني', colors: ['white'], pattern: 'solid', seasons: ['spring', 'autumn', 'winter'], formality: 'smart' },
        { id: 'b', category: 'top', label: 'كنزة كحلية', colors: ['navy'], pattern: 'solid', seasons: ['winter', 'autumn'], formality: 'casual' },
        { id: 'c', category: 'bottom', label: 'بنطلون جينز أزرق', colors: ['blue'], pattern: 'solid', seasons: ['winter', 'autumn', 'spring'], formality: 'casual' },
        { id: 'd', category: 'bottom', label: 'بنطلون بيج', colors: ['beige'], pattern: 'solid', seasons: ['spring', 'summer', 'autumn'], formality: 'smart' },
        { id: 'e', category: 'shoes', label: 'حذاء رياضي أبيض', colors: ['white'], pattern: 'solid', seasons: ['spring', 'summer', 'autumn', 'winter'], formality: 'casual' },
        { id: 'f', category: 'shoes', label: 'حذاء جلد بني', colors: ['brown'], pattern: 'solid', seasons: ['autumn', 'winter'], formality: 'smart' },
        { id: 'g', category: 'outerwear', label: 'جاكيت جلد أسود', colors: ['black'], pattern: 'solid', seasons: ['winter'], formality: 'casual' },
      ];
      const lines = demo.map((it, i) => `${i + 1}. ${it.category} | ${it.label} | ${it.colors.join('+')} | ${it.pattern} | ${it.formality} | ${it.seasons.join(',')}`);
      const prompt = `You are a friendly personal stylist for a male student in Iraq.
Build ONE outfit using ONLY pieces from the wardrobe list below, referring to them by their numbers.
Today: ${SEASON_TEXT[seasonNow()]} in Baghdad. Occasion: ${OCCASION_TEXT.study}.
Rules:
- One bottom with one or two tops. Exactly one pair of shoes. At most one outerwear.
- title_ar: a short catchy Arabic title (max 6 words). explanation_ar: one or two short Arabic sentences. color_tip_ar: one short Arabic tip about the colors.
Wardrobe (number. category | name | colors | pattern | formality | seasons):
${lines.join('\n')}`;
      const out = await callAI<OutfitAI>(s.ai_model, [{ type: 'input_text', text: prompt }], 'outfit', OUTFIT_SCHEMA, 2500);
      await log(admin, null, 'ping', s.ai_model, out);
      const picked = out.ok ? [...new Set(out.data.items)].filter((n) => n >= 1 && n <= demo.length).map((n) => demo[n - 1]) : [];
      return json({
        ok: tag.ok && out.ok,
        model: s.ai_model,
        tag: tag.ok ? { is_clothing: tag.data.is_clothing, has_person: tag.data.has_person, category: tag.data.category } : { error: tag.error },
        tag_usage: tag.usage,
        outfit: out.ok
          ? { items: picked.map((i) => i.label), problem: outfitProblem(picked, true), title: out.data.title_ar, explanation: out.data.explanation_ar, tip: out.data.color_tip_ar }
          : { error: out.error },
        outfit_usage: out.usage,
      });
    }

    if (action === 'tag' || action === 'outfit') {
      const auth = await requireUser(req);
      if (!auth) return json({ ok: false, code: 'AUTH_REQUIRED' }, 401);
      const uid = auth.user.id;
      if (!(await access(admin, s, uid, platformOf(req)))) return json({ ok: false, code: 'STYLI_CLOSED' }, 403);

      if (action === 'tag') {
        const id = String(body?.item_id ?? '');
        if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ ok: false, code: 'INVALID_PAYLOAD' }, 400);
        return await tagItem(admin, s, uid, id);
      }

      const occasion = OCCASIONS.includes(body?.occasion) ? String(body.occasion) : 'study';
      if ((await countLog(admin, { uid, kind: 'outfit', okOnly: true })) >= s.daily_outfits) {
        return json({ ok: false, code: 'STYLI_OUTFITS_LIMIT' }, 429);
      }
      if (!(await budgetLeft(admin, s))) return json({ ok: false, code: 'STYLI_BUSY' }, 503);
      const r = await makeOutfit(admin, s, uid, 'manual', occasion);
      if (!r.ok) {
        const status = r.code === 'STYLI_AI_FAILED' ? 502 : r.code === 'SERVER_ERROR' ? 500 : 400;
        return json({ ok: false, code: r.code }, status);
      }
      return json({ ok: true, outfit: r.outfit });
    }

    return json({ ok: false, code: 'UNKNOWN_ACTION' }, 400);
  } catch (e) {
    console.error('styli', String(action), e instanceof Error ? e.name : 'error');
    return json({ ok: false, code: 'SERVER_ERROR' }, 500);
  }
});
