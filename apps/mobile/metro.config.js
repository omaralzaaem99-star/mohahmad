// Expo يضبط Metro تلقائيًا للمستودعات المتعددة (workspaces) منذ SDK 52.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// وحدات أصلية فقط: لا تُضمَّن في نسخة الموقع (عارض PDF في المتصفح يحل محلها)
const NATIVE_ONLY = new Set(['react-native-pdf', 'react-native-blob-util']);
const resolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && NATIVE_ONLY.has(moduleName)) return { type: 'empty' };
  return resolve ? resolve(context, moduleName, platform) : context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
