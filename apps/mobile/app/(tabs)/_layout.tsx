import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProPromo } from '@/components/ProPromo';
import { useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

export default function TabsLayout() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  // التبويب النشط: الأيقونة داخل خلفية تيل خفيفة
  const icon =
    (name: keyof typeof Ionicons.glyphMap, active: keyof typeof Ionicons.glyphMap) =>
    ({ color, focused }: { color: ColorValue; focused: boolean }) => (
      <View style={{ width: 56, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: focused ? c.primarySoft : 'transparent' }}>
        <Ionicons name={focused ? active : name} size={22} color={color as string} />
      </View>
    );

  return (
    <>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: c.primary,
          tabBarInactiveTintColor: c.muted,
          // الارتفاع يشمل شريط أزرار النظام صراحةً حتى لا تختفي أسماء التبويبات خلفه
          tabBarStyle: {
            backgroundColor: c.sheet,
            borderTopColor: c.rule,
            borderTopWidth: 1,
            height: 74 + insets.bottom,
            paddingBottom: insets.bottom + 8,
            paddingTop: 8,
          },
          tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 11.5, lineHeight: 17, marginTop: 4 },
          tabBarIconStyle: { marginTop: 0 },
          sceneStyle: { backgroundColor: c.paper },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'الرئيسية', tabBarIcon: icon('home-outline', 'home') }} />
        <Tabs.Screen name="categories" options={{ title: 'الأقسام', tabBarIcon: icon('grid-outline', 'grid') }} />
        <Tabs.Screen name="orders" options={{ title: 'طلباتي', tabBarIcon: icon('receipt-outline', 'receipt') }} />
        <Tabs.Screen name="account" options={{ title: 'حسابي', tabBarIcon: icon('person-circle-outline', 'person-circle') }} />
      </Tabs>
      {/* نافذة عرض Pro: مرة في اليوم للطالب المسجّل غير المشترك */}
      <ProPromo />
    </>
  );
}
