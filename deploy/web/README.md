# نسخة الموقع (retaj-web.vercel.app)

واجهة التطبيق نفسها مصدّرة للويب بـ `npx expo export -p web` من `apps/mobile`
(الإعداد في `app.config.ts` → `web`، وتعديلات الويب في `src/lib/webShell.ts` و`metro.config.js`).

- مشروع Vercel: `retaj-web` (prj_xAtuo6Mr2SIkvM3pUnZxM2ygXITP)، الإنتاج على https://retaj-web.vercel.app
- رابط تحميل تطبيق أندرويد الثابت: https://retaj-web.vercel.app/downloads/retaj-latest.apk
- `fetch.mjs` يُشغَّل أثناء بناء Vercel: ينزّل ملف الويب المضغوط وملف APK من جلسة البناء،
  ويتحقق من sha256 لكل منهما قبل النشر، ويرفض البناء عند أي اختلاف.

لنشر إصدار جديد: صدّر الويب وابنِ الـAPK في جلسة البناء، شغّل خادم الملفات فيها،
حدّث `SOURCE` والبصمتين في `fetch.mjs`، ثم انشر هذا المجلد إلى مشروع `retaj-web`.
