import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '@/components/Screen';
import { AppText, LtrText } from '@/components/AppText';
import { Divider, SectionTitle, Sheet } from '@/components/Sheet';
import { ErrorState, Loading } from '@/components/States';
import { useStoreSettings } from '@/lib/api';
import { officeStatus, todayName } from '@/lib/hours';
import { callPhone, openWhatsApp } from '@/lib/nav';
import { useColors } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';

/** المكتب وساعات العمل والتواصل — صفحة مستقلة بدل بطاقة طويلة في الرئيسية */
export default function OfficeScreen() {
  const c = useColors();
  const settings = useStoreSettings();
  const s = settings.data;

  if (settings.isLoading)
    return (
      <Screen back title="المكتب وساعات العمل">
        <Loading />
      </Screen>
    );
  if (settings.error || !s)
    return (
      <Screen back title="المكتب وساعات العمل">
        <ErrorState error={settings.error} onRetry={settings.refetch} />
      </Screen>
    );

  const st = officeStatus(s.working_hours);
  const today = todayName();

  return (
    <Screen back title="المكتب وساعات العمل" subtitle={s.name} refreshing={settings.isRefetching} onRefresh={settings.refetch}>
      {/* الحالة الآن */}
      <View style={[styles.status, { backgroundColor: st.open ? c.successSoft : c.dangerSoft, borderColor: st.open ? c.success : c.danger }]}>
        <View style={[styles.dot, { backgroundColor: st.open ? c.success : c.danger }]} />
        <AppText variant="heading" color={st.open ? c.success : c.danger}>
          {st.label}
        </AppText>
        {st.detail ? (
          <AppText variant="body" tone="muted">
            {st.detail}
          </AppText>
        ) : null}
      </View>

      {/* العنوان */}
      {s.address || s.map_url ? (
        <Sheet style={{ gap: space.md }}>
          <View style={styles.row}>
            <Ionicons name="location-outline" size={22} color={c.primary} />
            <AppText variant="body" style={{ flex: 1 }}>
              {s.address ?? 'موقع المكتب على الخريطة'}
            </AppText>
          </View>
          {s.map_url ? (
            <Pressable
              accessibilityRole="link"
              onPress={() => Linking.openURL(s.map_url!).catch(() => undefined)}
              style={({ pressed }) => [styles.action, { borderColor: c.ruleStrong, backgroundColor: pressed ? c.raised : c.sheet }]}
            >
              <Ionicons name="map-outline" size={20} color={c.primary} />
              <AppText variant="label">افتح الموقع في الخرائط</AppText>
            </Pressable>
          ) : null}
        </Sheet>
      ) : null}

      {/* ساعات العمل: جدول كورقة مواعيد معلّقة على باب المكتب */}
      <SectionTitle title="ساعات العمل" />
      <Sheet padded={false}>
        {s.working_hours.map((d, i) => {
          const isToday = d.day === today;
          return (
            <View key={d.day}>
              {i > 0 ? <Divider /> : null}
              <View style={[styles.hour, isToday && { backgroundColor: c.accentSoft }]}>
                {isToday ? <View style={[styles.todayBar, { backgroundColor: c.accentFill }]} /> : null}
                <AppText variant={isToday ? 'bodyStrong' : 'body'} style={{ flex: 1 }}>
                  {isToday ? `${d.day} (اليوم)` : d.day}
                </AppText>
                {d.closed || !d.open || !d.close ? (
                  <AppText variant="body" tone="muted">
                    مغلق
                  </AppText>
                ) : (
                  <LtrText variant={isToday ? 'bodyStrong' : 'body'}>{`${d.open} – ${d.close}`}</LtrText>
                )}
              </View>
            </View>
          );
        })}
      </Sheet>

      {/* التواصل */}
      {s.whatsapp || s.phone ? (
        <>
          <SectionTitle title="تواصل معنا" />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {s.whatsapp ? (
              <Pressable
                style={({ pressed }) => [styles.contact, { borderColor: c.ruleStrong, backgroundColor: pressed ? c.raised : c.sheet }]}
                onPress={() => openWhatsApp(s.whatsapp!)}
                accessibilityRole="button"
              >
                <Ionicons name="logo-whatsapp" size={22} color={c.success} />
                <AppText variant="label">واتساب</AppText>
              </Pressable>
            ) : null}
            {s.phone ? (
              <Pressable
                style={({ pressed }) => [styles.contact, { borderColor: c.ruleStrong, backgroundColor: pressed ? c.raised : c.sheet }]}
                onPress={() => callPhone(s.phone!)}
                accessibilityRole="button"
              >
                <Ionicons name="call-outline" size={22} color={c.primary} />
                <AppText variant="label">اتصال</AppText>
              </Pressable>
            ) : null}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.sheet, borderWidth: 0, flexWrap: 'wrap' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  action: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', height: 46, borderWidth: 1, borderRadius: radius.control },
  hour: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: 12 },
  todayBar: { position: 'absolute', start: 0, top: 0, bottom: 0, width: 4 },
  contact: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', height: 52, borderWidth: 1.5, borderRadius: radius.control },
});
