# نشر «منصة مكتب ريتاج» على متجر Apple

هذا الملف يجمع ما يلزم لرفع نسخة الآيفون. لا تكتب هنا أي كلمة مرور أو مفتاح.

## قبل أول بناء

- **حساب مطوّر Apple** مفعّل (فرد أو شركة)، مع تفعيل التحقق بخطوتين على Apple ID.
- **معرّف التطبيق:** `com.ritaj.office` (نفس معرّف أندرويد). إذا كان محجوزًا عند Apple، يُغيَّر لنسخة iOS فقط
  بمتغير البيئة `APP_BUNDLE_ID` وقت البناء، ولا يتغير شيء في أندرويد.
- **الأجهزة:** آيفون فقط (`supportsTablet: false`)، فلا تطلب Apple صور شاشة للآيباد.
- **الدخول إلى Apple:** إما أن تسجّل الدخول بنفسك عندما يطلبه أمر البناء، أو تنشئ مفتاح App Store Connect
  (Users and Access ← Integrations) وتضعه في لوحة Expo (Project ← Credentials). لا يُلصق في المحادثة.
- **الإشعارات:** مفتاح إشعارات Apple (APNs) يُنشئه Expo تلقائيًا أثناء أول بناء بعد الدخول إلى حساب Apple.

## البناء والرفع

**مرة واحدة فقط (شهادات Apple):** البناء من GitHub لا يستطيع تسجيل الدخول إلى Apple بنفسه، لذلك تُحفظ شهادات iOS في Expo أول مرة
من حاسوب صاحب الحساب (ويندوز أو ماك، لا يلزم ماك):

```bash
git clone https://github.com/mahmoodkawany/retaj-office.git
cd retaj-office && npm install
cd apps/mobile
npx eas-cli@latest login
npx eas-cli@latest credentials -p ios
#   Which build profile → production
#   Log in to your Apple account → Y  (كلمة المرور ورمز التحقق تُكتب في الطرفية فقط)
#   Build Credentials → All: Set up all the required credentials
#   Push Notifications → Set up (مفتاح إشعارات Apple)
```

**كل بناء بعدها من موقع Expo:** Builds ← Build from GitHub ← Platform: **iOS** ← Branch: `main` ← Build profile: **`production`**.
الناتج ملف `.ipa` لا يُثبَّت مباشرة على الآيفون؛ يصل إلى الأجهزة عن طريق TestFlight أو المتجر فقط.

**الرفع إلى App Store Connect** (من صفحة البناء في موقع Expo، أو من الحاسوب):

```bash
npx eas-cli@latest submit -p ios --profile production --latest
```

**رقم البناء:** `appVersionSource: local`، فرقم البناء يأتي من `ios.buildNumber` في `app.config.ts`. كل رفع جديد إلى App Store Connect
يحتاج رقمًا أكبر من السابق (يُرفع في الكود قبل البناء).
«إرسال للمراجعة» داخل App Store Connect خطوة منفصلة يوافق عليها صاحب الحساب.

## بيانات صفحة المتجر في App Store Connect

| الحقل | القيمة |
|---|---|
| الاسم | منصة مكتب ريتاج |
| اللغة الأساسية | العربية |
| الفئة | Shopping (أو Education كفئة ثانوية) |
| رابط سياسة الخصوصية | https://retajoffice.app/privacy |
| رابط الدعم | https://retajoffice.app/contact |
| التصنيف العمري | 4+ |
| التشفير | لا يستخدم تشفيرًا غير معفى (مضبوط في `ITSAppUsesNonExemptEncryption`) |

**صور الشاشة:** مطلوبة لمقاس آيفون 6.9 بوصة على الأقل (مثل 1320×2868). يكفي 3 إلى 5 صور:
الرئيسية، الطباعة، السلة، الطلب، حكايتي.

**خصوصية التطبيق (App Privacy):** البيانات التي يجمعها التطبيق مرتبطة بحساب المستخدم وغير مستخدمة للتتبع.
راجعها قبل الإرسال:
- معلومات التواصل: الاسم، رقم الهاتف، البريد الإلكتروني، عنوان التوصيل.
- الموقع الدقيق: اختياري، فقط عند إرفاقه بعنوان التوصيل.
- محتوى المستخدم: الملفات والصور المرفوعة للطباعة وصور «حكايتي»، ورسائل محادثة الطلب.
- المشتريات: سجل الطلبات.
- المعرّفات: معرّف المستخدم، ورمز الإشعارات للجهاز.

## حساب المراجِع

موظف Apple يحتاج حسابًا يدخل به. رمز SMS لا يصله، ولا نضع رمزًا ثابتًا أو تجاوزًا للتحقق في نسخة الإنتاج،
لذلك نستخدم الدخول بالبريد وكلمة المرور (مفعّل من إعدادات اللوحة: `email_login_enabled`):

1. من التطبيق: «أنشئ حسابك» بالبريد، ببريد تملكه للمراجعة فقط، وكلمة مرور جديدة لا تستخدمها في أي مكان آخر.
2. أدخل رمز التأكيد الذي يصل البريد، ثم أكمل الاسم في الملف الشخصي.
3. اكتب البريد وكلمة المرور في App Store Connect فقط (App Review Information ← Sign-in required).
4. أبقِ الدخول بالبريد مفعّلًا حتى تنتهي المراجعة.
5. بعد النشر: غيّر كلمة المرور أو احذف الحساب من التطبيق (حسابي ← حذف الحساب).

## ملاحظات للمراجِع (تُلصق في App Review Information ← Notes)

```text
Retaj Office is a stationery and printing shop in Iraq. The app lets customers order
physical goods and services that are delivered or picked up outside the app:
document printing, printed booklets and books, stationery, gifts, photo services,
and "Hikayati" — a personalised children's story book that the shop writes,
illustrates, prints and delivers as a physical book. A short song video made for
the same order is shared as a download link as part of that physical order.

"Pro" is a membership that gives discounts on these physical orders and on delivery.
No digital content or features are unlocked inside the app, so payments use cash on
delivery or the local online gateway (SwiftPay IQ), not In-App Purchase
(App Review Guideline 3.1.3(e)).

Sign in: use the email and password provided above (email login). Phone sign-in uses
an SMS code sent to Iraqi numbers only.

Account deletion: Account tab > Delete account.
Privacy policy: Account tab > Privacy policy, also at the URL in the listing.
The interface is in Arabic (right-to-left).
```
