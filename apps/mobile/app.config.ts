import fs from 'node:fs';
import type { ExpoConfig } from 'expo/config';

// معرّف التطبيق بالمتاجر (رابط Google Play: ?id=com.ritaj.office). ثابت للأبد بعد أول رفع للمتجر.
// كان com.retaj.office لحد نسخة 1.5.1 الموزّعة كملف APK — تغييره يعني تطبيق جديد على الجهاز.
const BUNDLE_ID = process.env.APP_BUNDLE_ID ?? 'com.ritaj.office';
// مشروع EAS الخاص بمكتب ريتاج (ليس سرًا؛ يمكن تغييره بمتغير البيئة)
const EAS_PROJECT_ID = process.env.EAS_PROJECT_ID || '5f608563-c225-4eeb-b59f-ce298738d74e';
// ربط Firebase (FCM) لإشعارات أندرويد والتطبيق مغلق. على Expo يُرفع google-services.json كمتغير بيئة من نوع «ملف»
// باسم GOOGLE_SERVICES_JSON (بيئة production)؛ محليًا يُقرأ من مجلد التطبيق إن وُجد. بدونه يُبنى التطبيق عادي بلا إشعارات خارجية.
// الملف لازم يحتوي تطبيق Android بنفس المعرّف، وإلا Gradle يوقف البناء («No matching client found»)؛
// فإذا ما يطابق نتجاوزه بتنبيه واضح بسجل البناء، والتطبيق يُبنى بلا إشعارات خارجية لحد ما يُحدَّث الملف.
const GOOGLE_SERVICES_FILE = (() => {
  const file =
    process.env.GOOGLE_SERVICES_JSON || (fs.existsSync('./google-services.json') ? './google-services.json' : undefined);
  if (!file) return undefined;
  try {
    const json = JSON.parse(fs.readFileSync(file, 'utf8')) as {
      client?: { client_info?: { android_client_info?: { package_name?: string } } }[];
    };
    const packages = (json.client ?? []).map((c) => c.client_info?.android_client_info?.package_name);
    if (packages.includes(BUNDLE_ID)) return file;
    console.warn(
      `[retaj] google-services.json ما بيه تطبيق ${BUNDLE_ID} (الموجود: ${packages.join(', ') || 'لا شيء'}). ` +
        'البناء يكمل بلا إشعارات FCM — أضف التطبيق بـ Firebase وحدّث الملف.',
    );
  } catch {
    console.warn('[retaj] تعذّر قراءة google-services.json — البناء يكمل بلا إشعارات FCM.');
  }
  return undefined;
})();

const config: ExpoConfig = {
  // الاسم الظاهر تحت الأيقونة وفي إعدادات الجهاز
  name: 'منصة مكتب ريتاج',
  slug: 'retaj-office',
  scheme: 'retaj',
  version: '1.5.1',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  backgroundColor: '#F1F2EE',
  ios: {
    bundleIdentifier: BUNDLE_ID,
    buildNumber: '11',
    supportsTablet: false,
    infoPlist: {
      NSPhotoLibraryUsageDescription: 'لاختيار صورة مرجعية للهدية أو صور للطباعة.',
      NSCameraUsageDescription: 'لتصوير المستند الذي تريد طباعته، أو قطع ملابسك في ستايلي.',
      NSLocationWhenInUseUsageDescription: 'لإرفاق موقعك مع عنوان التوصيل (اختياري).',
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: BUNDLE_ID,
    versionCode: 15,
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#0A1716', // الأيقونة مصممة على الخلفية الداكنة
    },
    ...(GOOGLE_SERVICES_FILE ? { googleServicesFile: GOOGLE_SERVICES_FILE } : {}),
    permissions: ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION'],
    blockedPermissions: ['android.permission.RECORD_AUDIO'],
  },
  plugins: [
    'expo-router',
    // شعار مربع بخلفية الأيقونة نفسها وهامش يكفي قناع الدائرة في Android 12+ (لا يُقص الشعار ولا يظهر النص صغيرًا)
    ['expo-splash-screen', { image: './assets/splash-icon.png', imageWidth: 200, resizeMode: 'contain', backgroundColor: '#0A1716' }],
    'expo-secure-store',
    'expo-font',
    ['expo-localization', { supportedLocales: { ios: ['ar'], android: ['ar'] }, forcesRTL: true }],
    [
      'expo-notifications',
      { icon: './assets/notification-icon.png', color: '#0A6E62', defaultChannel: 'orders' },
    ],
    ['expo-image-picker', { photosPermission: 'لاختيار صورة مرجعية للهدية أو صور للطباعة أو صور ملابسك في ستايلي.', cameraPermission: 'لتصوير قطع ملابسك في ستايلي أو المستند الذي تريد طباعته.' }],
    ['expo-location', { locationWhenInUsePermission: 'لإرفاق موقعك مع عنوان التوصيل (اختياري).' }],
    '@config-plugins/react-native-blob-util',
    '@config-plugins/react-native-pdf',
  ],
  web: {
    // نسخة الموقع: نفس واجهة التطبيق كصفحة واحدة تُستضاف على Vercel
    bundler: 'metro',
    output: 'single',
    favicon: './assets/favicon.png',
    name: 'منصة مكتب ريتاج',
    shortName: 'ريتاج',
    lang: 'ar',
    dir: 'rtl',
    description: 'اطبع ملفاتك واطلب الملازم والقرطاسية والهدايا من مكتب ريتاج.',
    themeColor: '#0A1716',
    backgroundColor: '#F1F2EE',
  },
  experiments: { typedRoutes: true },
  extra: {
    eas: EAS_PROJECT_ID ? { projectId: EAS_PROJECT_ID } : undefined,
  },
};

export default config;
