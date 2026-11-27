import { useEffect, useState } from 'react';
import { Linking, Switch, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { toArabicError } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Divider, Sheet } from '@/components/Sheet';
import { Notice } from '@/components/Misc';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { registerForPush, type PushResult } from '@/lib/push';
import { setSoundOn, useSoundOn } from '@/lib/alerts';
import { useColors } from '@/theme/theme';
import { space } from '@/theme/tokens';

const PREFS = [
  { key: 'order_updates', label: 'تحديثات حالة الطلب', hint: 'الاستلام، التأكيد، التجهيز، الجاهزية، التوصيل' },
  { key: 'quotes', label: 'عروض الأسعار', hint: 'عند وصول عرض سعر يحتاج موافقتك' },
  { key: 'messages', label: 'رسائل المكتب', hint: 'ردود الموظفين على استفساراتك' },
  { key: 'announcements', label: 'العروض والإعلانات', hint: 'أخبار المكتب والعروض الجديدة' },
] as const;

export default function NotificationSettings() {
  const c = useColors();
  const { user, profile, refreshProfile } = useAuth();
  const [prefs, setPrefs] = useState(profile?.notification_prefs ?? {});
  const [perm, setPerm] = useState<string>('undetermined');
  const [result, setResult] = useState<PushResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const soundOn = useSoundOn();

  useEffect(() => {
    Notifications.getPermissionsAsync().then((p) => setPerm(p.status));
  }, [result]);

  const toggle = async (key: (typeof PREFS)[number]['key'], value: boolean) => {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    const { error: err } = await supabase.from('profiles').update({ notification_prefs: next }).eq('id', user!.id);
    if (err) {
      setPrefs(prefs);
      setError(toArabicError(err));
    } else refreshProfile();
  };

  return (
    <Screen back title="الإشعارات">
      <Sheet padded={false}>
        {PREFS.map((p, i) => (
          <View key={p.key}>
            {i ? <Divider /> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg }}>
              <View style={{ flex: 1 }}>
                <AppText variant="body">{p.label}</AppText>
                <AppText variant="caption" tone="muted">
                  {p.hint}
                </AppText>
              </View>
              <Switch
                value={prefs[p.key] !== false}
                onValueChange={(v) => toggle(p.key, v)}
                trackColor={{ true: c.primary, false: c.ruleStrong }}
                thumbColor={c.white}
                accessibilityLabel={p.label}
              />
            </View>
          </View>
        ))}
      </Sheet>
      <AppText variant="caption" tone="muted">
        الإشعارات داخل التطبيق تبقى في مركز الإشعارات دائمًا. هذه الخيارات تتحكم بالتنبيهات على الجهاز.
      </AppText>

      <Sheet padded={false}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg }}>
          <View style={{ flex: 1 }}>
            <AppText variant="body">التنبيه الصوتي</AppText>
            <AppText variant="caption" tone="muted">
              صوت عند وصول طلب أو تغيّر حالته أو رسالة من المكتب
            </AppText>
          </View>
          <Switch
            value={soundOn}
            onValueChange={setSoundOn}
            trackColor={{ true: c.primary, false: c.ruleStrong }}
            thumbColor={c.white}
            accessibilityLabel="التنبيه الصوتي"
          />
        </View>
      </Sheet>

      <Sheet style={{ gap: space.md }}>
        <AppText variant="heading">تنبيهات الجهاز</AppText>
        <AppText variant="body" tone="muted">
          {perm === 'granted' ? 'مفعّلة على هذا الجهاز.' : perm === 'denied' ? 'مرفوضة من إعدادات الجهاز.' : 'غير مفعّلة بعد.'}
        </AppText>
        {perm === 'denied' ? (
          <Button title="فتح إعدادات الجهاز" variant="outline" size="md" onPress={() => Linking.openSettings()} />
        ) : (
          <Button title={perm === 'granted' ? 'إعادة تسجيل الجهاز' : 'تفعيل التنبيهات'} variant="outline" size="md" onPress={async () => setResult(await registerForPush({ ask: true }))} />
        )}
        {result === 'unsupported' ? <Notice>التنبيهات تعمل على جهاز حقيقي فقط، وليس على المحاكي.</Notice> : null}
        {result === 'not_configured' ? (
          <Notice tone="attention">التنبيهات تعمل الآن أثناء فتح التطبيق. لتصلك والتطبيق مغلق تمامًا، يحتاج المكتب ربط خدمة الإشعارات (Firebase) في نسخة قادمة.</Notice>
        ) : null}
        {result === 'error' ? <Notice tone="danger">تعذر تسجيل الجهاز. حاول لاحقًا.</Notice> : null}
        {result === 'registered' ? <Notice>تم تسجيل الجهاز لاستقبال التنبيهات.</Notice> : null}
      </Sheet>
      {error ? <Notice tone="danger">{error}</Notice> : null}
    </Screen>
  );
}
