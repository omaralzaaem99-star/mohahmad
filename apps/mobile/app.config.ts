import type { ExpoConfig } from 'expo/config';

// معرّفات المتجر — غيّرها قبل أول بناء إنتاجي
const BUNDLE_ID = process.env.APP_BUNDLE_ID ?? 'com.retaj.office';
// مشروع EAS الخاص بمكتب ريتاج (ليس سرًا؛ يمكن تغييره بمتغير البيئة)
const EAS_PROJECT_ID = process.env.EAS_PROJECT_ID || '5f608563-c225-4eeb-b59f-ce298738d74e';

const config: ExpoConfig = {
  name: 'مكتب ريتاج',
  slug: 'retaj-office',
  scheme: 'retaj',
  version: '1.4.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  backgroundColor: '#F1F2EE',
  ios: {
    bundleIdentifier: BUNDLE_ID,
    buildNumber: '5',
    supportsTablet: true,
    infoPlist: {
      NSPhotoLibraryUsageDescription: 'لاختيار صورة مرجعية للهدية أو صور للطباعة.',
      NSCameraUsageDescription: 'لتصوير المستند أو الصورة التي تريد طباعتها.',
      NSLocationWhenInUseUsageDescription: 'لإرفاق موقعك مع عنوان التوصيل (اختياري).',
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: BUNDLE_ID,
    versionCode: 9,
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#0A1716', // الأيقونة مصممة على الخلفية الداكنة
    },
    permissions: ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION'],
    blockedPermissions: ['android.permission.RECORD_AUDIO'],
  },
  plugins: [
    'expo-router',
    ['expo-splash-screen', { image: './assets/splash-icon.png', imageWidth: 240, resizeMode: 'contain', backgroundColor: '#14201E' }],
    'expo-secure-store',
    'expo-font',
    ['expo-localization', { supportedLocales: { ios: ['ar'], android: ['ar'] }, forcesRTL: true }],
    [
      'expo-notifications',
      { icon: './assets/notification-icon.png', color: '#0A6E62', defaultChannel: 'orders' },
    ],
    ['expo-image-picker', { photosPermission: 'لاختيار صورة مرجعية للهدية أو صور للطباعة.' }],
    ['expo-location', { locationWhenInUsePermission: 'لإرفاق موقعك مع عنوان التوصيل (اختياري).' }],
    '@config-plugins/react-native-blob-util',
    '@config-plugins/react-native-pdf',
  ],
  experiments: { typedRoutes: true },
  extra: {
    eas: EAS_PROJECT_ID ? { projectId: EAS_PROJECT_ID } : undefined,
  },
};

export default config;
