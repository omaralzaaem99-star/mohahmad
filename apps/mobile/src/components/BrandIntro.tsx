import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet } from 'react-native';

/** لون خلفية أيقونة التطبيق وشاشة البداية الأصلية — نفس اللون حتى لا يظهر وميض بين الشاشتين */
export const BRAND_BG = '#0A1716';
const logo = require('../../assets/brand-logo.png');
const native = Platform.OS !== 'web';

/**
 * افتتاحية داخل التطبيق: شاشة البداية الأصلية تعرض الرمز فقط (حتى لا تقصه دائرة Android 12+)،
 * وهذه تعرض الشعار كاملًا باسم المكتب لحظة ثم تتلاشى عن الواجهة الجاهزة خلفها.
 */
export function BrandIntro({ onDone }: { onDone: () => void }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.94)).current;

  useEffect(() => {
    let stop = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (stop) return;
        const t = (ms: number) => (reduce ? 0 : ms);
        Animated.sequence([
          Animated.parallel([
            Animated.timing(opacity, { toValue: 1, duration: t(220), easing: Easing.out(Easing.quad), useNativeDriver: native }),
            Animated.timing(scale, { toValue: 1, duration: t(700), easing: Easing.out(Easing.cubic), useNativeDriver: native }),
          ]),
          Animated.delay(reduce ? 250 : 450),
          Animated.timing(opacity, { toValue: 0, duration: t(320), easing: Easing.in(Easing.quad), useNativeDriver: native }),
        ]).start(() => !stop && onDone());
      });
    return () => {
      stop = true;
    };
  }, [onDone, opacity, scale]);

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.wrap]}
    >
      <Animated.Image source={logo} resizeMode="contain" style={[styles.logo, { opacity, transform: [{ scale }] }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: BRAND_BG, alignItems: 'center', justifyContent: 'center', zIndex: 1000 },
  logo: { width: '64%', maxWidth: 320, aspectRatio: 600 / 655 },
});

