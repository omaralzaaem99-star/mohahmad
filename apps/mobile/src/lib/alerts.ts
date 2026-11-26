import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';

/**
 * التنبيهات على الجهاز: صوت + إشعار عند كل إشعار جديد للزبون (طلب، تغيير حالة، عرض سعر، رسالة).
 * المصدران: إشعار فوري من الخادم (Expo Push، يحتاج FCM على Android) أو التحديث المباشر
 * من Supabase Realtime أثناء عمل التطبيق. نمنع التكرار برقم الإشعار.
 */

const SOUND_KEY = 'retaj-alert-sound';
export const CHANNEL_SOUND = 'orders';
export const CHANNEL_QUIET = 'orders_quiet';

let soundOn = true;
let pushActive = false; // سُجّل رمز Expo Push بنجاح في هذه الجلسة
const listeners = new Set<(v: boolean) => void>();
const seen = new Set<string>();

function remember(id: string) {
  seen.add(id);
  if (seen.size > 300) seen.delete(seen.values().next().value as string);
}

Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const nid = n.request.content.data?.notification_id;
    const isLocal = typeof nid === 'string' && n.request.identifier === `local-${nid}`;
    if (typeof nid === 'string' && !isLocal) {
      // وصل الإشعار من الخادم بعد أن عرضناه محليًا: لا نكرره
      if (seen.has(nid)) return { shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false };
      remember(nid);
    }
    return { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: soundOn, shouldSetBadge: false };
  },
});

export async function loadAlertPrefs() {
  try {
    soundOn = (await AsyncStorage.getItem(SOUND_KEY)) !== '0';
  } catch {
    soundOn = true;
  }
  listeners.forEach((l) => l(soundOn));
}

export async function setSoundOn(v: boolean) {
  soundOn = v;
  listeners.forEach((l) => l(v));
  try {
    await AsyncStorage.setItem(SOUND_KEY, v ? '1' : '0');
  } catch {
    /* يبقى في الذاكرة لهذه الجلسة */
  }
}

/** حالة التنبيه الصوتي (مفعّل افتراضيًا) */
export function useSoundOn(): boolean {
  const [v, setV] = useState(soundOn);
  useEffect(() => {
    listeners.add(setV);
    setV(soundOn);
    return () => {
      listeners.delete(setV);
    };
  }, []);
  return v;
}

export function setPushActive(v: boolean) {
  pushActive = v;
}

/** قناتان على Android: بصوت وبدون صوت (لا يمكن تغيير صوت قناة بعد إنشائها) */
export async function ensureChannels() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_SOUND, {
    name: 'تحديثات الطلبات',
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'default',
    vibrationPattern: [0, 250, 150, 250],
    lightColor: '#E6BA16',
  });
  await Notifications.setNotificationChannelAsync(CHANNEL_QUIET, {
    name: 'تحديثات الطلبات (بدون صوت)',
    importance: Notifications.AndroidImportance.DEFAULT,
    sound: null,
    enableVibrate: false,
  });
}

export interface LiveNotification {
  id: string;
  title: string;
  body: string;
  data?: Record<string, unknown> | null;
  push_status?: string;
}

/**
 * يعرض إشعارًا محليًا بصوت لإشعار جديد وصل عبر التحديث المباشر.
 * إذا كان الإشعار الفوري من الخادم يعمل والتطبيق في الخلفية نتركه للخادم.
 */
export async function presentLive(n: LiveNotification) {
  if (n.push_status === 'skipped') return; // الزبون أوقف هذا النوع من الإعدادات
  if (seen.has(n.id)) return;
  if (pushActive && AppState.currentState !== 'active') return;
  if (Platform.OS === 'web') return; // الموقع: يظهر في مركز الإشعارات داخل التطبيق فقط
  remember(n.id);
  try {
    await Notifications.scheduleNotificationAsync({
      identifier: `local-${n.id}`,
      content: {
        title: n.title,
        body: n.body,
        data: { ...(n.data ?? {}), notification_id: n.id },
        sound: soundOn ? 'default' : false,
      },
      trigger: Platform.OS === 'android' ? { channelId: soundOn ? CHANNEL_SOUND : CHANNEL_QUIET } : null,
    });
  } catch {
    /* بلا إذن إشعارات: يبقى الإشعار في مركز الإشعارات داخل التطبيق */
  }
}
