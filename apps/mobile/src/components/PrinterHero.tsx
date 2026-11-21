// بطاقة الطباعة في الرئيسية: أهم خدمة في المكتب، بلون التيل، مع ورقة صغيرة تخرج من أعلاها عند فتح الشاشة.
import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { useColors } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';

export function PrinterHero({ onPress, style }: { onPress: () => void; style?: ViewStyle }) {
  const c = useColors();
  const slide = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (!alive) return;
      if (reduced) slide.setValue(1);
      else Animated.timing(slide, { toValue: 1, duration: 700, delay: 250, useNativeDriver: true }).start();
    });
    return () => {
      alive = false;
    };
  }, [slide]);

  const translateY = slide.interpolate({ inputRange: [0, 1], outputRange: [34, 0] });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="اطبع ملفاتك، ارفع ملف"
      accessibilityHint="يفتح شاشة رفع الملفات وإعداد الطباعة"
      onPress={onPress}
      style={({ pressed }) => [styles.card, { backgroundColor: c.primary, transform: [{ scale: pressed ? 0.985 : 1 }] }, style]}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <AppText variant="title" color={c.onPrimary}>
          اطبع ملفاتك من البيت
        </AppText>
        <AppText variant="caption" color={c.onPrimary} style={{ opacity: 0.85 }}>
          PDF وWord والصور، واستلمها جاهزة أو نوصلها لك
        </AppText>
        <View style={[styles.cta, { backgroundColor: c.white }]}>
          <Ionicons name="cloud-upload-outline" size={18} color={c.primary} />
          <AppText variant="label" color={c.primary}>
            ارفع ملفًا
          </AppText>
        </View>
      </View>

      {/* طابعة صغيرة وورقة تخرج منها */}
      <View style={styles.art} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <View style={styles.paperClip}>
          <Animated.View style={[styles.paper, { transform: [{ translateY }] }]}>
            {[0.9, 0.7, 0.8, 0.5].map((w, i) => (
              <View key={i} style={[styles.line, { width: `${w * 100}%`, backgroundColor: i === 0 ? c.primary : '#D3DDDB' }]} />
            ))}
          </Animated.View>
        </View>
        <View style={[styles.printer, { backgroundColor: 'rgba(255,255,255,0.18)' }]}>
          <View style={[styles.led, { backgroundColor: c.accentFill }]} />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.sheet, padding: space.lg, overflow: 'hidden' },
  cta: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, marginTop: space.sm },
  art: { width: 92, height: 104, alignItems: 'center', justifyContent: 'flex-end' },
  paperClip: { position: 'absolute', top: 0, bottom: 34, width: 60, overflow: 'hidden', justifyContent: 'flex-end' },
  paper: { height: 66, backgroundColor: '#FFFFFF', borderTopStartRadius: 4, borderTopEndRadius: 4, padding: 9, gap: 6 },
  line: { height: 4, borderRadius: 2 },
  printer: { width: 88, height: 40, borderRadius: 12, alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: 12 },
  led: { width: 8, height: 8, borderRadius: 4 },
});
