import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { supabase } from './supabase';
import { ensureChannels, setPushActive } from './alerts';

const TOKEN_KEY = 'retaj-push-token';

// معالج عرض الإشعارات (الصوت ومنع التكرار) في alerts.ts

export type PushResult = 'registered' | 'denied' | 'unsupported' | 'not_configured' | 'error';

/**
 * يسجل رمز Expo Push للجهاز ويربطه بالحساب الحالي على الخادم.
 * يحتاج Development Build على جهاز فعلي (لا يعمل على المحاكي ولا في Expo Go على Android).
 */
export async function registerForPush(opts: { ask: boolean }): Promise<PushResult> {
  try {
    if (Platform.OS === 'web' || !Device.isDevice) return 'unsupported';
    // على Android 13+ يجب إنشاء القناة قبل طلب الإذن
    await ensureChannels();
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted' && opts.ask) {
      status = (await Notifications.requestPermissionsAsync()).status;
    }
    if (status !== 'granted') return 'denied';

    const projectId =
      (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
      Constants.easConfig?.projectId;
    if (!projectId) return 'not_configured';

    let token: string;
    try {
      token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    } catch {
      // على Android يحتاج الإشعار والتطبيق مغلق إلى ربط Firebase (FCM)؛ التنبيهات أثناء عمل التطبيق تبقى تعمل
      return 'not_configured';
    }
    const { error } = await supabase.rpc('register_push_token', {
      p_token: token,
      p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
      p_device_name: Device.modelName ?? null,
    });
    if (error) return 'error';
    await AsyncStorage.setItem(TOKEN_KEY, token);
    setPushActive(true);
    return 'registered';
  } catch {
    return 'error';
  }
}

/** عند تسجيل الخروج: الجهاز لم يعد يستقبل إشعارات هذا الحساب */
export async function unregisterPushToken() {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (!token) return;
  await supabase.rpc('unregister_push_token', { p_token: token });
  await AsyncStorage.removeItem(TOKEN_KEY);
}
