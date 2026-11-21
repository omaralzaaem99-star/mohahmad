import { useEffect, useState } from 'react';
import { View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { useColors } from '@/theme/theme';

export function useIsOffline() {
  const [offline, setOffline] = useState(false);
  useEffect(
    () => NetInfo.addEventListener((s) => setOffline(s.isConnected === false || s.isInternetReachable === false)),
    [],
  );
  return offline;
}

export function OfflineBanner() {
  const c = useColors();
  const offline = useIsOffline();
  if (!offline) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.accentSoft, paddingHorizontal: 16, paddingVertical: 8 }}
    >
      <Ionicons name="cloud-offline-outline" size={18} color={c.attention} />
      <AppText variant="caption" color={c.attention} style={{ flex: 1 }}>
        لا يوجد اتصال. ستُحدَّث البيانات تلقائيًا عند رجوع الإنترنت.
      </AppText>
    </View>
  );
}
