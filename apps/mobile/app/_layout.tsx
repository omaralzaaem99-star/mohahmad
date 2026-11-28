import 'react-native-get-random-values';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Stack, router, useSegments, type ErrorBoundaryProps } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { useFonts, Tajawal_400Regular, Tajawal_500Medium, Tajawal_700Bold, Tajawal_800ExtraBold } from '@expo-google-fonts/tajawal';
import { queryClient } from '@/lib/query';
import { AuthProvider, useAuth } from '@/lib/auth';
import { isConfigured } from '@/lib/env';
import { supabase } from '@/lib/supabase';
import { registerForPush } from '@/lib/push';
import { liveChannel, qk, useStoreSettings } from '@/lib/api';
import { loadAlertPrefs, presentLive, type LiveNotification } from '@/lib/alerts';
import { ThemeProvider } from '@/theme/theme';
import { palette } from '@/theme/tokens';
import { AppText } from '@/components/AppText';
import { BrandIntro } from '@/components/BrandIntro';
import { setupWebShell } from '@/lib/webShell';

SplashScreen.preventAutoHideAsync().catch(() => undefined);
setupWebShell();

export default function RootLayout() {
  const [loaded, fontError] = useFonts({
    Tajawal_400Regular,
    Tajawal_500Medium,
    Tajawal_700Bold,
    Tajawal_800ExtraBold,
  });

  // الافتتاحية بالشعار الكامل تُعرض مرة واحدة عند فتح التطبيق، فوق الواجهة وهي تُحمَّل
  const [intro, setIntro] = useState(true);
  const endIntro = useCallback(() => setIntro(false), []);

  useEffect(() => {
    if (loaded || fontError) SplashScreen.hideAsync().catch(() => undefined);
  }, [loaded, fontError]);

  if (!loaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      {isConfigured ? (
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <AuthProvider>
              <AppEffects />
              <StatusBar style="light" />
              <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.paper } }}>
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="auth/phone" options={{ gestureEnabled: true }} />
                <Stack.Screen name="auth/verify" />
                <Stack.Screen name="auth/reset" />
                <Stack.Screen name="auth/complete-profile" options={{ gestureEnabled: false }} />
                <Stack.Screen name="order/success" options={{ gestureEnabled: false, animation: 'fade' }} />
              </Stack>
            </AuthProvider>
          </ThemeProvider>
        </QueryClientProvider>
      ) : (
        <ConfigMissing />
      )}
      {intro ? <BrandIntro onDone={endIntro} /> : null}
    </SafeAreaProvider>
  );
}

/** تأثيرات على مستوى التطبيق: إكمال الملف، الإشعارات، فتح الطلب من الإشعار */
function AppEffects() {
  const { session, profile } = useAuth();
  const settings = useStoreSettings();
  const segments = useSegments();
  const promptedFor = useRef<string | null>(null);

  // تحقق الهاتف ولم يكتمل الملف (أُغلق التطبيق قبل الإكمال)، أو تغيّرت نسخة الشروط → أعد توجيهه
  useEffect(() => {
    const onAuth = segments[0] === 'auth' || segments[0] === 'legal';
    const termsOutdated = !!settings.data && !!profile?.terms_version && profile.terms_version !== settings.data.terms_version;
    const key = `${session?.user.id}:${settings.data?.terms_version}`;
    if (session && profile && (!profile.is_complete || termsOutdated) && !onAuth && promptedFor.current !== key) {
      promptedFor.current = key;
      router.push({ pathname: '/auth/complete-profile', params: { depth: '1' } });
    }
  }, [session, profile, segments, settings.data]);

  useEffect(() => {
    loadAlertPrefs();
  }, []);

  // إذن الإشعارات: نطلبه مرة واحدة بعد إكمال الحساب، ثم تسجيل صامت في كل مرة
  useEffect(() => {
    if (!session || !profile?.is_complete) return;
    (async () => {
      const asked = await AsyncStorage.getItem('retaj-notif-asked').catch(() => '1');
      await registerForPush({ ask: !asked });
      if (!asked) await AsyncStorage.setItem('retaj-notif-asked', '1').catch(() => undefined);
    })();
  }, [session?.user.id, profile?.is_complete]);

  // تنبيه فوري بصوت عند كل إشعار جديد (طلب، حالة، عرض سعر، رسالة) أثناء عمل التطبيق
  const qc = useQueryClient();
  const uid = session?.user.id;
  useEffect(() => {
    if (!uid) return;
    const ch = liveChannel(`live-alerts-${uid}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, (payload) => {
        const n = payload.new as LiveNotification;
        qc.invalidateQueries({ queryKey: qk.notifications(uid) });
        qc.invalidateQueries({ queryKey: qk.orders(uid) });
        const orderId = n.data?.order_id;
        if (typeof orderId === 'string') {
          qc.invalidateQueries({ queryKey: qk.order(orderId) });
          qc.invalidateQueries({ queryKey: qk.messages(orderId) });
        }
        // تفعيل/رفض/استرداد اشتراك Pro: الأسعار في كل الشاشات تتحدث فورًا
        if (n.data?.screen === 'pro') {
          qc.invalidateQueries({ queryKey: qk.myPro(uid) });
          qc.invalidateQueries({ queryKey: qk.proOffer });
        }
        if (n.data?.screen === 'styli') qc.invalidateQueries({ queryKey: ['styli'] });
        presentLive(n);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [uid, qc]);

  // الضغط على إشعار يفتح الطلب الصحيح — شاشة الطلب تتحقق من الصلاحية عبر RLS
  useEffect(() => {
    if (Platform.OS === 'web') return; // لا إشعارات نظام في نسخة الموقع
    const open = (r: Notifications.NotificationResponse | null) => {
      const data = r?.notification.request.content.data;
      const orderId = data?.order_id;
      if (data?.screen === 'pro') {
        router.push('/pro');
      } else if (data?.screen === 'styli') {
        router.push('/styli'); // تنسيقة الصباح
      } else if (data?.screen === 'notifications') {
        router.push('/notifications'); // إعلان: يظهر كاملًا بصورته في مركز الإشعارات
      } else if (typeof orderId === 'string' && /^[0-9a-f-]{36}$/.test(orderId)) {
        router.push({ pathname: '/order/[id]', params: { id: orderId } });
      }
    };
    Notifications.getLastNotificationResponseAsync().then(open).catch(() => undefined);
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, []);

  return null;
}

function ConfigMissing() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: palette.paper, gap: 12 }}>
      <AppText variant="title" align="center">
        إعداد التطبيق غير مكتمل
      </AppText>
      <AppText variant="body" tone="muted" align="center">
        أنشئ ملف apps/mobile/.env من .env.example وضع فيه عنوان مشروع Supabase والمفتاح العام، ثم أعد تشغيل Metro.
      </AppText>
    </View>
  );
}

/** أي خطأ غير متوقع في شاشة يعرض هذه الصفحة بدل إغلاق التطبيق */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: palette.paper, gap: 16 }}>
      <AppText variant="title" align="center">
        حدث خطأ غير متوقع
      </AppText>
      <AppText variant="body" tone="muted" align="center">
        لم يُفقد شيء من طلباتك. حاول مرة أخرى، وإن تكرر الخطأ أغلق التطبيق وافتحه.
      </AppText>
      <Pressable
        onPress={() => {
          retry();
        }}
        accessibilityRole="button"
        style={{ backgroundColor: palette.ink, paddingHorizontal: 28, paddingVertical: 12, borderRadius: 10 }}
      >
        <AppText variant="bodyStrong" color={palette.white}>
          حاول مرة أخرى
        </AppText>
      </Pressable>
      <Pressable onPress={() => router.replace('/')} accessibilityRole="button" hitSlop={8}>
        <AppText variant="label" tone="muted">
          الرجوع للرئيسية
        </AppText>
      </Pressable>
    </View>
  );
}
