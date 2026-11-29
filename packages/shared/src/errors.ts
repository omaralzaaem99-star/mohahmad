// رسائل عربية لأخطاء الخادم (رموز RPC) وأخطاء Supabase Auth.

const RPC_MESSAGES: Record<string, string> = {
  AUTH_REQUIRED: 'سجّل الدخول أولًا للمتابعة.',
  FORBIDDEN: 'ليس لديك صلاحية لهذا الإجراء.',
  PROFILE_INCOMPLETE: 'أكمل اسمك في الحساب قبل إرسال الطلب.',
  TERMS_VERSION_MISMATCH: 'تم تحديث الشروط. اقرأها ووافق عليها من جديد.',
  INVALID_NAME: 'اكتب اسمك الكامل (حرفان على الأقل).',
  INVALID_PAYLOAD: 'بيانات الطلب غير مكتملة. حدّث الصفحة وحاول مجددًا.',
  EMPTY_OR_TOO_MANY_ITEMS: 'السلة فارغة أو فيها عناصر أكثر من المسموح (50).',
  PAYMENT_METHOD_UNAVAILABLE: 'طريقة الدفع غير متاحة حاليًا.',
  PICKUP_UNAVAILABLE: 'الاستلام من المكتب متوقف مؤقتًا.',
  DELIVERY_UNAVAILABLE: 'التوصيل متوقف مؤقتًا. اختر الاستلام من المكتب.',
  DELIVERY_ZONE_UNAVAILABLE: 'منطقة التوصيل غير متاحة. اختر منطقة أخرى.',
  ADDRESS_NOT_FOUND: 'العنوان المختار لم يعد موجودًا. اختر عنوانًا آخر.',
  ADDRESS_REQUIRED: 'اكتب العنوان بالتفصيل.',
  RECIPIENT_REQUIRED: 'اكتب اسم المستلم ورقم هاتف صحيح.',
  INVALID_QUANTITY: 'الكمية غير صحيحة.',
  PRODUCT_UNAVAILABLE: 'أحد المنتجات لم يعد متوفرًا. احذفه من السلة.',
  VARIANT_REQUIRED: 'اختر اللون أو المقاس للمنتج.',
  OPTION_UNAVAILABLE: 'أحد الخيارات المختارة لم يعد متاحًا.',
  OUT_OF_STOCK: 'الكمية المطلوبة غير متوفرة حاليًا.',
  FILE_NOT_AVAILABLE: 'أحد الملفات غير متاح أو مرفق بطلب آخر. ارفعه من جديد.',
  FILE_INVALID: 'أحد الملفات محمي بكلمة سر أو تالف. ارفع نسخة سليمة.',
  FILE_REQUIRED: 'هذه الخدمة تحتاج رفع ملف.',
  TITLE_REQUIRED: 'اكتب عنوان التقرير.',
  DUE_DATE_REQUIRED: 'حدد الموعد المطلوب.',
  SERVICE_UNAVAILABLE: 'الخدمة غير متاحة حاليًا.',
  PRINT_OPTION_UNAVAILABLE: 'خيار الطباعة المختار غير متاح. غيّر المقاس أو نوع الورق.',
  FINISHING_UNAVAILABLE: 'نوع التجليد أو التغليف غير متاح حاليًا.',
  INVALID_COPIES: 'عدد النسخ بين 1 و500.',
  INVALID_PAGE_RANGE: 'نطاق الصفحات غير صحيح. مثال: 1-5,8,10',
  INVALID_ITEM_KIND: 'عنصر غير معروف في السلة.',
  ORDER_NOT_FOUND: 'الطلب غير موجود.',
  CANNOT_CANCEL_NOW: 'لا يمكن إلغاء الطلب بعد بدء تجهيزه. تواصل مع المكتب.',
  CANCEL_REASON_REQUIRED: 'اكتب سبب الإلغاء.',
  INVALID_TRANSITION: 'لا يمكن نقل الطلب إلى هذه الحالة مباشرة.',
  QUOTE_REQUIRED: 'الطلب يحتاج عرض سعر مقبولًا أولًا.',
  QUOTE_NOT_FOUND: 'عرض السعر غير موجود.',
  QUOTE_NOT_PENDING: 'هذا العرض لم يعد بانتظار الرد. حدّث الصفحة.',
  QUOTE_EXPIRED: 'انتهت صلاحية العرض. اطلب عرضًا جديدًا من المكتب.',
  QUOTE_NOT_ALLOWED_NOW: 'لا يمكن إرسال عرض سعر في حالة الطلب الحالية.',
  QUOTE_ITEMS_REQUIRED: 'أضف بندًا واحدًا على الأقل للعرض.',
  INVALID_QUOTE_ITEM: 'أحد بنود العرض غير مكتمل.',
  INVALID_AMOUNT: 'المبلغ غير صحيح.',
  INVALID_PAYMENT_TRANSITION: 'لا يمكن تغيير حالة الدفع بهذا الشكل.',
  STOCK_NEGATIVE: 'لا يمكن أن يصبح المخزون أقل من صفر.',
  PRODUCT_NOT_FOUND: 'المنتج غير موجود.',
  LAST_ADMIN: 'لا يمكن إزالة آخر مدير فعّال.',
  STAFF_NOT_FOUND: 'الموظف غير موجود.',
  INVALID_ROLE: 'الدور غير صحيح.',
  CONTACT_PHONE_REQUIRED: 'اكتب رقم هاتف نتواصل معك عليه بخصوص طلباتك.',
  INVALID_PHONE: 'رقم الهاتف غير صحيح. مثال: 0770 123 4567',
  PHONE_IS_VERIFIED: 'رقمك موثّق. غيّره من «تغيير رقم الهاتف» برمز تحقق.',
  LOGIN_METHOD_DISABLED: 'طريقة الدخول هذه متوقفة حاليًا. استخدم الطريقة الأخرى.',
  PRO_NOT_ACCEPTING: 'استقبال اشتراكات Pro متوقف حاليًا.',
  PARTNER_UNAVAILABLE: 'الجهة المختارة غير متاحة. اختر جهة أخرى.',
  PRO_RENEWAL_TOO_EARLY: 'اشتراكك فعّال. التجديد يتاح بالشهر الأخير قبل انتهاء الاشتراك.',
  PRO_REQUEST_PENDING: 'لديك طلب اشتراك بانتظار الدفع. ادفعه في المحل أو ألغه أولًا.',
  PRO_REQUEST_NOT_PENDING: 'هذا الطلب لم يعد بانتظار الدفع. حدّث الصفحة.',
  PRO_REQUEST_NOT_FOUND: 'طلب الاشتراك غير موجود.',
  PRO_REFUND_NOT_ALLOWED: 'لا يمكن استرداد هذه العملية (غير مفعّلة أو مستردة سابقًا).',
  PRO_NOT_ACTIVE: 'الاشتراك غير فعال.',
  CUSTOMER_NOT_FOUND: 'حساب الزبون غير موجود.',
  REASON_REQUIRED: 'اكتب السبب (3 أحرف على الأقل).',
  INVALID_RANGE: 'الفترة غير صحيحة.',
  PAYOUT_EXCEEDS_DUE: 'المبلغ أكبر من المبلغ المطلوب للجهة. راجع الرقم.',
  INVALID_DATE: 'التاريخ غير صحيح (لا يكون في المستقبل).',
  PRODUCT_IN_OPEN_ORDER: 'المنتج موجود في طلبات قيد التنفيذ. أخفِه أو أرشفه الآن، واحذفه بعد إكمال تلك الطلبات أو إلغائها.',
  NOT_FOUND: 'العنصر غير موجود أو حُذف مسبقًا.',
  ONLINE_PAYMENT_UNAVAILABLE: 'الدفع الإلكتروني غير متاح حاليًا. حاول لاحقًا أو تواصل مع المكتب.',
  PAYMENT_NOT_ALLOWED: 'لا يمكن دفع هذا الطلب الآن.',
  ALREADY_PAID: 'هذا الطلب مدفوع مسبقًا.',
  PAYMENT_REQUIRED: 'الطلب بانتظار الدفع الإلكتروني. لا يبدأ التجهيز قبل الدفع.',
  PAYMENT_IN_PROGRESS: 'جارٍ تجهيز صفحة الدفع. انتظر لحظة ثم حاول مجددًا.',
  GATEWAY_ERROR: 'تعذر الاتصال ببوابة الدفع. حاول بعد قليل.',
  GATEWAY_NOT_CONFIGURED: 'أكمل إعدادات البوابة أولًا: العنوان والمفتاح وسر التوقيع.',
  INVALID_SECRET_FORMAT: 'القيمة غير صحيحة. المفتاح يبدأ بـ spi_live_ أو spi_test_، وسر التوقيع يبدأ بـ whsec_.',
  INVALID_URL: 'العنوان غير صحيح. يجب أن يبدأ بـ https://',
  STORY_UNAVAILABLE: 'قسم «حكايتي» لا يستقبل طلبات حاليًا.',
  DUPLICATE_ANNOUNCEMENT: 'أرسلت نفس الإعلان قبل دقائق. غيّر العنوان أو النص إذا تريد إرساله مرة ثانية.',
  SECTION_UNAVAILABLE: 'في السلة شيء من قسم غير متوفر حاليًا. احذفه من السلة ثم أكّد الطلب.',
  STORY_PACKAGE_UNAVAILABLE: 'الباكيج المختار لم يعد متاحًا. اختر باكيجًا آخر.',
  STORY_CHILD_NAME_REQUIRED: 'اكتب اسم الطفل.',
  STORY_WORLD_REQUIRED: 'اكتب وصف عالم المغامرة الذي تريده.',
  STORY_COMPANION_NAME_REQUIRED: 'اكتب اسم المرافق من العائلة.',
  STORY_PHOTO_REQUIRED: 'أرفق صورة الطفل حتى نرسمه بنفس ملابسها، أو اختر «ملابس تناسب القصة».',
  STORY_INVALID: 'بعض اختيارات القصة غير صحيحة. راجع النموذج.',
  STORY_ORDER_CLOSED: 'الطلب مكتمل أو ملغي، لا يمكن تعديل المعاينة.',
  STORY_PREVIEW_EMPTY: 'ارفع ملف المعاينة أولًا.',
  STORY_PREVIEW_NOT_PENDING: 'هذه المعاينة لم تعد بانتظار ردك. حدّث الصفحة.',
  STORY_NOTE_REQUIRED: 'اكتب التعديل الذي تريده.',
  TOO_MANY_FILES: 'وصلت للحد الأقصى من الملفات.',
  STYLI_CLOSED: 'قسم ستايلي غير متاح لحسابك حاليًا.',
  STYLI_PROFILE_REQUIRED: 'أكمل ملف أسلوبك أولًا (ولد أو بنت والمدينة).',
  STYLI_WARDROBE_FULL: 'خزانتك وصلت للحد الأقصى. احذف قطعًا لا تلبسها ثم أضف الجديدة.',
  STYLI_DAILY_UPLOADS: 'وصلت لحد رفع القطع اليوم. أكمل غدًا.',
  STYLI_NOT_READY: 'أضف قطعًا أكثر حتى نقدر ننسّق لك: الحد الأدنى من التيشرتات والبنطلونات والأحذية.',
  STYLI_OUTFITS_LIMIT: 'استخدمت كل تنسيقات اليوم. ارجع غدًا لتنسيقات جديدة.',
  STYLI_BUSY: 'ستايلي مشغول الآن. حاول بعد قليل.',
  STYLI_AI_FAILED: 'تعذر تجهيز النتيجة الآن. حاول مرة ثانية بعد قليل.',
  STYLI_ALREADY_TODAY: 'تنسيقة اليوم جاهزة مسبقًا.',
  STYLI_USER_NOT_FOUND: 'لا يوجد حساب زبون بهذا الرقم أو البريد.',
  STYLI_NOT_CUSTOMER: 'هذا حساب موظف أو جهة، والاختبار لحسابات الزبائن فقط.',
  FILE_NOT_UPLOADED: 'لم يكتمل رفع الصورة. حاول مرة ثانية.',
};

const AUTH_MESSAGES: Record<string, string> = {
  otp_expired: 'الرمز غير صحيح أو انتهت صلاحيته. تأكد منه أو اطلب رمزًا جديدًا.',
  invalid_credentials: 'البريد أو كلمة المرور غير صحيحة.',
  email_not_confirmed: 'بريدك غير مؤكد بعد. أدخل رمز التأكيد الذي وصلك على البريد.',
  user_already_exists: 'هذا البريد مسجّل مسبقًا. سجّل الدخول بكلمة المرور.',
  email_exists: 'هذا البريد مسجّل مسبقًا. سجّل الدخول بكلمة المرور.',
  same_password: 'كلمة المرور الجديدة مطابقة للقديمة. اختر كلمة مختلفة.',
  over_sms_send_rate_limit: 'طلبت رموزًا كثيرة. انتظر قليلًا ثم حاول.',
  over_request_rate_limit: 'محاولات كثيرة. انتظر قليلًا ثم حاول.',
  sms_send_failed: 'تعذر إرسال الرسالة إلى هذا الرقم. تأكد منه أو حاول لاحقًا.',
  phone_provider_disabled: 'تسجيل الدخول بالهاتف غير مفعّل حاليًا.',
  otp_disabled: 'تسجيل الدخول بالرمز غير مفعّل حاليًا.',
  signup_disabled: 'إنشاء الحسابات متوقف مؤقتًا.',
  phone_exists: 'هذا الرقم مرتبط بحساب آخر.',
  phone_not_confirmed: 'الرقم غير مؤكد.',
  same_phone: 'هذا هو رقمك الحالي.',
  session_expired: 'انتهت الجلسة. سجّل الدخول من جديد.',
  session_not_found: 'انتهت الجلسة. سجّل الدخول من جديد.',
  refresh_token_not_found: 'انتهت الجلسة. سجّل الدخول من جديد.',
  user_banned: 'هذا الحساب موقوف. تواصل مع المكتب.',
  validation_failed: 'رقم الهاتف أو البريد غير صحيح.',
  weak_password: 'كلمة المرور ضعيفة. اختر كلمة أطول تجمع حروفًا وأرقامًا.',
  email_address_invalid: 'البريد الإلكتروني غير صحيح.',
  email_provider_disabled: 'الدخول بالبريد الإلكتروني غير مفعّل حاليًا.',
  over_email_send_rate_limit: 'طلبت رموزًا كثيرة على البريد. انتظر قليلًا ثم حاول.',
  email_address_not_authorized: 'لا يمكن الإرسال إلى هذا البريد حاليًا. جرّب بريدًا آخر أو تواصل مع المكتب.',
  unexpected_failure: 'تعذر إكمال الطلب الآن. حاول بعد قليل.',
};

export const NETWORK_ERROR_MESSAGE = 'لا يوجد اتصال بالإنترنت. تحقق من الشبكة وحاول مجددًا.';

interface ErrorLike {
  message?: string;
  code?: string;
  status?: number;
  details?: string | null;
  name?: string;
}

export function isNetworkError(err: unknown): boolean {
  const e = err as ErrorLike;
  const m = (e?.message ?? '').toLowerCase();
  return (
    e?.name === 'AuthRetryableFetchError' ||
    m.includes('network request failed') ||
    m.includes('failed to fetch') ||
    m.includes('networkerror') ||
    m.includes('fetch failed') ||
    e?.status === 0
  );
}

/** ثوانٍ الانتظار من رسالة Supabase: «only request this after 42 seconds» */
export function retryAfterSeconds(err: unknown): number | null {
  const m = (err as ErrorLike)?.message?.match(/after (\d+) seconds?/i);
  return m?.[1] ? Number(m[1]) : null;
}

export function toArabicError(err: unknown, fallback = 'حدث خطأ غير متوقع. حاول مرة أخرى.'): string {
  if (!err) return fallback;
  if (isNetworkError(err)) return NETWORK_ERROR_MESSAGE;
  const e = err as ErrorLike;
  if (e.code && AUTH_MESSAGES[e.code]) return AUTH_MESSAGES[e.code]!;
  const msg = (e.message ?? '').trim();
  const rpcCode = msg.split(':')[0]?.trim() ?? '';
  if (RPC_MESSAGES[rpcCode]) {
    const base = RPC_MESSAGES[rpcCode]!;
    return e.details && (rpcCode === 'OUT_OF_STOCK' || rpcCode === 'VARIANT_REQUIRED' || rpcCode === 'FILE_INVALID')
      ? `${base} (${e.details})`
      : base;
  }
  if (/database error saving new user/i.test(msg)) return RPC_MESSAGES.LOGIN_METHOD_DISABLED!;
  if (/for security purposes/i.test(msg)) {
    const s = retryAfterSeconds(err);
    return s ? `انتظر ${s} ثانية قبل طلب رمز جديد.` : AUTH_MESSAGES.over_request_rate_limit!;
  }
  if (/token has expired or is invalid/i.test(msg)) return AUTH_MESSAGES.otp_expired!;
  if (/invalid login credentials/i.test(msg)) return AUTH_MESSAGES.invalid_credentials!;
  if (/email not confirmed/i.test(msg)) return AUTH_MESSAGES.email_not_confirmed!;
  if (/user already registered/i.test(msg)) return AUTH_MESSAGES.user_already_exists!;
  if (/row-level security|permission denied/i.test(msg)) return RPC_MESSAGES.FORBIDDEN!;
  if (/jwt expired|invalid jwt/i.test(msg)) return AUTH_MESSAGES.session_expired!;
  return fallback;
}
