// Expo يضبط Metro تلقائيًا للمستودعات المتعددة (workspaces) منذ SDK 52.
const { getDefaultConfig } = require('expo/metro-config');

module.exports = getDefaultConfig(__dirname);
