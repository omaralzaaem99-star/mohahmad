import { useEffect, useRef, type ReactNode } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type HostInstance,
  type ScrollViewInstance,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { OfflineBanner } from './OfflineBanner';
import { useColors } from '@/theme/theme';
import { space } from '@/theme/tokens';

interface Props {
  title?: string;
  subtitle?: string;
  back?: boolean;
  right?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: ViewStyle;
  /** الشاشات داخل التبويبات لا تحتاج هامشًا سفليًا للمنطقة الآمنة */
  inTabs?: boolean;
}

/** المسافة بين الحقل وحافة لوحة المفاتيح بعد التمرير إليه */
const KEYBOARD_GAP = 24;

/**
 * هيكل كل شاشة: شريط علوي فاتح بزر رجوع وعنوان، ثم المحتوى.
 * الشاشات الرئيسية في التبويبات (بدون زر رجوع) تعرض العنوان كبيرًا كما في تطبيقات الهاتف.
 * لوحة المفاتيح: الشاشة ترتفع بقدر لوحة المفاتيح على أندرويد وiOS، ثم تمرّر إلى الحقل المكتوب فيه
 * (أندرويد الحديث يرسم التطبيق تحت لوحة المفاتيح ولا يصغّر النافذة من تلقاء نفسه).
 */
export function Screen({ title, subtitle, back, right, children, scroll = true, footer, refreshing, onRefresh, contentStyle, inTabs }: Props) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollY = useRef(0);
  const keyboardUp = useRef(false);

  useEffect(() => {
    if (!scroll) return;
    // يمرّر الحقل المركّز إلى منطقة مرئية فوق لوحة المفاتيح (وفوق الشريط السفلي إن وُجد)
    const reveal = () => {
      const input: HostInstance | undefined = TextInput.State.currentlyFocusedInput?.();
      const sv = scrollRef.current as unknown as HostInstance | null;
      if (!input || !sv || typeof input.measureInWindow !== 'function' || typeof sv.measureInWindow !== 'function') return;
      sv.measureInWindow((_sx: number, sy: number, _sw: number, sh: number) => {
        input.measureInWindow((_x: number, y: number, _w: number, h: number) => {
          if (!sh || !h) return;
          const visibleTop = sy + KEYBOARD_GAP;
          const visibleBottom = sy + sh - KEYBOARD_GAP;
          let delta = 0;
          if (y + h > visibleBottom) delta = y + h - visibleBottom;
          else if (y < visibleTop) delta = y - visibleTop;
          if (Math.abs(delta) > 2) scrollRef.current?.scrollTo({ y: Math.max(0, scrollY.current + delta), animated: true });
        });
      });
    };
    // ننتظر قليلًا حتى تنتهي الشاشة من الارتفاع بقدر لوحة المفاتيح
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => {
      keyboardUp.current = true;
      setTimeout(reveal, Platform.OS === 'ios' ? 320 : 120);
    });
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      keyboardUp.current = false;
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [scroll]);

  const body = scroll ? (
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={[styles.content, { paddingBottom: footer ? space.lg : insets.bottom + space.xl }, contentStyle]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      scrollEventThrottle={32}
      onScroll={(e) => {
        scrollY.current = e.nativeEvent.contentOffset.y;
      }}
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.primary} colors={[c.primary]} /> : undefined}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1 }, contentStyle]}>{children}</View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.paper }} behavior="padding">
      {/* الشريط العلوي */}
      <View style={{ paddingTop: insets.top, backgroundColor: back ? c.sheet : c.paper, borderBottomWidth: back ? 1 : 0, borderBottomColor: c.rule }}>
        <OfflineBanner />
        {title || back || right ? (
          back ? (
            <View style={styles.bar}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="رجوع"
                hitSlop={8}
                onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
                style={({ pressed }) => [styles.back, { backgroundColor: pressed ? c.rule : c.raised }]}
              >
                <Ionicons name="chevron-forward" size={22} color={c.inkText} />
              </Pressable>
              <View style={{ flex: 1 }}>
                {title ? (
                  <AppText variant="heading" numberOfLines={1} style={{ fontSize: 17.5 }}>
                    {title}
                  </AppText>
                ) : null}
                {subtitle ? (
                  <AppText variant="caption" tone="muted" numberOfLines={1} style={{ marginTop: -2 }}>
                    {subtitle}
                  </AppText>
                ) : null}
              </View>
              {right}
            </View>
          ) : (
            <View style={styles.large}>
              <View style={{ flex: 1 }}>
                {title ? (
                  <AppText variant="hero" numberOfLines={1}>
                    {title}
                  </AppText>
                ) : null}
                {subtitle ? (
                  <AppText variant="body" tone="muted" numberOfLines={1}>
                    {subtitle}
                  </AppText>
                ) : null}
              </View>
              {right}
            </View>
          )
        ) : null}
      </View>
      {body}
      {footer ? (
        <View
          style={[
            styles.footer,
            { paddingBottom: (inTabs ? 0 : insets.bottom) + space.md, backgroundColor: c.sheet, borderTopColor: c.rule },
          ]}
        >
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, minHeight: 60 },
  large: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xs },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  content: { padding: space.lg, gap: space.lg },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, borderTopWidth: 1, gap: space.sm },
});
