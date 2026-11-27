import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { router, useSegments } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { describeFreeDelivery, formatIQD, formatProDuration } from '@retaj/shared';
import { AppText } from './AppText';
import { Button } from './Button';
import { useMyPro, useProOffer } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useColors } from '@/theme/theme';
import { paperShadow, radius, space } from '@/theme/tokens';

const KEY = 'retaj.proPromo.shownOn.';
/** تنتظر النافذة حتى تختفي افتتاحية الشعار وتستقر الصفحة */
const DELAY_MS = 1600;

/** تاريخ اليوم بتوقيت الجهاز: النافذة تظهر مرة واحدة في اليوم لكل حساب */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function shownToday(uid: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEY + uid)) === today();
  } catch {
    return false;
  }
}

async function markShown(uid: string) {
  try {
    await AsyncStorage.setItem(KEY + uid, today());
  } catch {
    // التخزين غير متاح (وضع التصفح الخاص مثلًا): تظهر النافذة مرة أخرى فقط
  }
}

/**
 * نافذة عرض اشتراك Pro: تظهر للطالب المسجّل مرة في اليوم داخل صفحات التبويبات،
 * فقط إذا كان العرض مفتوحًا وليس عنده اشتراك فعّال ولا طلب بانتظار الدفع.
 */
export function ProPromo() {
  const c = useColors();
  const { user } = useAuth();
  const segments = useSegments();
  const offer = useProOffer();
  const mine = useMyPro();
  const [open, setOpen] = useState(false);

  const o = offer.data;
  const onTabs = segments[0] === '(tabs)';
  const eligible =
    !!user &&
    onTabs &&
    offer.isSuccess &&
    mine.isSuccess &&
    !!o?.accepting &&
    !!o.terms &&
    !mine.data?.pending &&
    mine.data?.subscription?.state !== 'active';

  useEffect(() => {
    if (!eligible || !user || open) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled || (await shownToday(user.id))) return;
      if (cancelled) return;
      await markShown(user.id);
      setOpen(true);
    }, DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [eligible, user, open]);

  if (!o?.terms) return null;
  const terms = o.terms;
  const benefit =
    terms.default_pct > 0 && terms.scope === 'all'
      ? `خصم ${terms.default_pct}% على طلباتك لطلاب الجهات الشريكة.`
      : 'أسعار مخفضة لطلاب المدارس والكليات والجامعات والمعاهد الشريكة.';
  const delivery = describeFreeDelivery(terms, o.free_delivery_zone_names ?? []);
  const close = () => setOpen(false);
  const subscribe = () => {
    setOpen(false);
    router.push('/pro');
  };

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="إغلاق" accessibilityRole="button" />
        <View style={[styles.card, paperShadow, { backgroundColor: c.sheet }]} accessibilityViewIsModal>
          <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel="إغلاق" style={styles.closeBtn}>
            <Ionicons name="close" size={22} color={c.muted} />
          </Pressable>

          <View style={[styles.icon, { backgroundColor: c.accentFill }]}>
            <Ionicons name="sparkles" size={26} color={c.onAccent} />
          </View>

          <AppText variant="title" align="center">
            {terms.title || 'اشتراك Pro'}
          </AppText>
          <AppText variant="body" tone="muted" align="center">
            {benefit}
          </AppText>
          {delivery ? (
            <AppText variant="body" tone="muted" align="center">
              {delivery}
            </AppText>
          ) : null}

          {o.price_iqd != null ? (
            <View style={[styles.price, { backgroundColor: c.accentSoft }]}>
              <AppText variant="bodyStrong" align="center">
                {`${formatIQD(o.price_iqd)} لمدة ${formatProDuration(o.duration_days ?? 365)}`}
              </AppText>
            </View>
          ) : null}

          <View style={styles.actions}>
            <Button title="اشترك الآن" variant="accent" icon="sparkles-outline" onPress={subscribe} />
            <Button title="لاحقًا" variant="ghost" size="md" onPress={close} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg, backgroundColor: 'rgba(10, 23, 22, 0.55)' },
  card: { width: '100%', maxWidth: 400, borderRadius: radius.sheet, padding: space.lg, paddingTop: space.xl, gap: space.sm, alignItems: 'stretch' },
  closeBtn: { position: 'absolute', top: space.md, end: space.md, zIndex: 1 },
  icon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: space.xs },
  price: { borderRadius: radius.control, paddingVertical: space.sm, paddingHorizontal: space.md, marginTop: space.xs },
  actions: { gap: space.xs, marginTop: space.sm },
});
