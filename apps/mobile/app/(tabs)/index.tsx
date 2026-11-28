import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { formatIQD } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText, LtrText } from '@/components/AppText';
import { IconButton } from '@/components/Button';
import { PrinterHero } from '@/components/PrinterHero';
import { ProductCard, ServiceShortcut, ShortcutTile } from '@/components/CatalogCards';
import { CartButton, Logo } from '@/components/Misc';
import { SectionTitle } from '@/components/Sheet';
import { StatusStamp } from '@/components/Ticket';
import { ErrorState, Loading } from '@/components/States';
import { useBanners, useCategories, useFeaturedProducts, useMyOrders, useNotifications, useProPricing, useStoreSettings, useStoryPage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useStyliStatus } from '@/lib/styli';
import { officeStatus } from '@/lib/hours';
import { openBanner, openSection, showSectionClosed } from '@/lib/nav';
import { publicImageUrl } from '@/lib/supabase';
import { useColors } from '@/theme/theme';
import { paperShadow, radius, space } from '@/theme/tokens';

function greeting() {
  const h = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Baghdad' }).format(new Date()));
  return h < 12 ? 'صباح الخير' : 'مساء الخير';
}

const FINISHED = ['completed', 'cancelled', 'rejected'];

export default function Home() {
  const c = useColors();
  const { width } = useWindowDimensions();
  const { profile, user } = useAuth();
  const settings = useStoreSettings();
  const categories = useCategories();
  const banners = useBanners();
  const featured = useFeaturedProducts();
  const orders = useMyOrders();
  const notifications = useNotifications();
  const pro = useProPricing();
  const story = useStoryPage();
  const styli = useStyliStatus();
  // حكايتي: أيقونة في «الخدمات» حين يُظهرها المكتب وفيها باكيج (باهتة إن أوقف الطلبات)،
  // والبطاقة الكبيرة تحت الطباعة فقط حين تستقبل طلبات
  const ss = story.data?.settings;
  const storyPage = ss && (ss.show_in_app ?? ss.is_open) && story.data!.packages.length ? story.data! : null;
  const storyClosed = storyPage ? !storyPage.settings.is_open : false;
  const openStory = () => (storyClosed ? showSectionClosed(storyPage!.settings.title, storyPage!.settings.unavailable_note) : router.push('/hikayati'));
  const [slide, setSlide] = useState(0);
  const unread = notifications.data?.filter((n) => !n.read_at).length ?? 0;
  const activeOrder = orders.data?.find((o) => !FINISHED.includes(o.status));
  const firstName = profile?.full_name?.split(' ')[0];
  const bannerWidth = width - space.lg * 2;

  const refreshing = settings.isRefetching || categories.isRefetching || featured.isRefetching;
  const onRefresh = () => {
    settings.refetch();
    categories.refetch();
    banners.refetch();
    featured.refetch();
    orders.refetch();
    story.refetch();
  };

  return (
    <Screen inTabs refreshing={refreshing} onRefresh={onRefresh}>
      {/* الرأس */}
      <View style={styles.header}>
        <Logo path={settings.data?.logo_path} size={44} />
        <View style={{ flex: 1 }}>
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {firstName ? `${greeting()}، ${firstName}` : greeting()}
          </AppText>
          <AppText variant="heading" numberOfLines={1} style={{ fontSize: 17.5 }}>
            {settings.data?.name ?? 'مكتب ريتاج'}
          </AppText>
        </View>
        {user ? <IconButton icon="notifications-outline" label="الإشعارات" badge={unread} onPress={() => router.push('/notifications')} /> : null}
        <CartButton />
      </View>

      {/* البحث */}
      <Pressable
        accessibilityRole="search"
        accessibilityLabel="ابحث عن ملزمة أو منتج أو خدمة"
        onPress={() => router.push('/search')}
        style={({ pressed }) => [styles.search, paperShadow, { backgroundColor: pressed ? c.raised : c.sheet }]}
      >
        <Ionicons name="search" size={20} color={c.muted} />
        <AppText variant="body" tone="faint" style={{ flex: 1 }}>
          ابحث عن ملزمة، قرطاسية، أو خدمة
        </AppText>
      </Pressable>

      {/* الخدمات */}
      <View style={[styles.panel, paperShadow, { backgroundColor: c.sheet }]}>
        <View style={styles.panelHead}>
          <AppText variant="heading" style={{ flex: 1 }}>
            الخدمات
          </AppText>
          <Pressable onPress={() => router.push('/categories')} hitSlop={10} accessibilityRole="link">
            <AppText variant="label" tone="primary">
              الكل
            </AppText>
          </Pressable>
        </View>
        {categories.isLoading ? (
          <Loading />
        ) : categories.error ? (
          <ErrorState error={categories.error} onRetry={categories.refetch} />
        ) : (
          <View style={styles.grid}>
            {categories.data?.slice(0, storyPage ? 7 : 8).map((cat) => (
              <ServiceShortcut key={cat.id} category={cat} onPress={() => openSection(cat)} />
            ))}
            {storyPage ? (
              <ShortcutTile label={storyPage.settings.title} icon="book" tint={c.accentFill} unavailable={storyClosed} onPress={openStory} />
            ) : null}
          </View>
        )}
      </View>

      {/* الطباعة */}
      <PrinterHero onPress={() => router.push('/print')} />

      {/* حكايتي: البطاقة الكبيرة فقط حين يستقبل القسم طلبات */}
      {storyPage && !storyClosed ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={storyPage.settings.title}
          onPress={() => router.push('/hikayati')}
          style={({ pressed }) => [styles.story, { backgroundColor: c.primaryDeep, opacity: pressed ? 0.92 : 1 }]}
        >
          <View style={[styles.storyIcon, { backgroundColor: c.accentFill }]}>
            <Ionicons name="book" size={22} color={c.onAccent} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="heading" tone="inverse">{storyPage.settings.title}</AppText>
            <AppText variant="caption" color="rgba(255,255,255,0.86)" numberOfLines={2}>
              {storyPage.settings.tagline ?? 'قصة مطبوعة بطلها طفلك'}
            </AppText>
          </View>
          <AppText variant="label" color={c.accentFill}>
            {formatIQD(Math.min(...storyPage.packages.map((p) => p.price_iqd)))}
          </AppText>
          <Ionicons name="chevron-back" size={18} color="rgba(255,255,255,0.7)" />
        </Pressable>
      ) : null}

      {/* ستايلي: يظهر فقط لمن القسم مفتوح له (المختبرون أو الجميع حسب لوحة التحكم) */}
      {styli.data?.access === 'OK' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="ستايلي"
          onPress={() => router.push('/styli')}
          style={({ pressed }) => [styles.order, paperShadow, { backgroundColor: pressed ? c.raised : c.sheet }]}
        >
          <View style={[styles.orderIcon, { backgroundColor: c.accentSoft }]}>
            <Ionicons name="shirt-outline" size={22} color={c.inkText} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="bodyStrong">{styli.data.today ? 'تنسيقة اليوم جاهزة' : 'ستايلي'}</AppText>
            <AppText variant="caption" tone="muted" numberOfLines={2}>
              {styli.data.today
                ? styli.data.today.title
                : !styli.data.profile
                  ? 'شنو ألبس اليوم؟ ستايلي ينسّق لك من ملابسك'
                  : styli.data.ready
                    ? 'اطلب تنسيقة لأي مناسبة'
                    : `خزانتك ${styli.data.counts?.ready ?? 0} من ${styli.data.min_items} قطعة`}
            </AppText>
          </View>
          <Ionicons name="chevron-back" size={18} color={c.muted} />
        </Pressable>
      ) : null}

      {/* الطلب الجاري */}
      {activeOrder ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`طلبك الحالي ${activeOrder.order_number}`}
          onPress={() => router.push({ pathname: '/order/[id]', params: { id: activeOrder.id } })}
          style={({ pressed }) => [styles.order, paperShadow, { backgroundColor: pressed ? c.raised : c.sheet }]}
        >
          <View style={[styles.orderIcon, { backgroundColor: c.primarySoft }]}>
            <Ionicons name="receipt-outline" size={22} color={c.primary} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <AppText variant="bodyStrong">طلبك الحالي</AppText>
              <LtrText variant="caption" tone="muted">
                {activeOrder.order_number}
              </LtrText>
            </View>
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              {activeOrder.order_items.map((i) => i.name_snapshot).join('، ')}
            </AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 4 }}>
              <StatusStamp status={activeOrder.status} size="sm" />
              <View style={{ flex: 1 }} />
              <AppText variant="label">{activeOrder.total_is_final ? formatIQD(activeOrder.total_iqd) : 'بانتظار التسعير'}</AppText>
            </View>
          </View>
          <Ionicons name="chevron-back" size={18} color={c.faint} />
        </Pressable>
      ) : null}

      {/* العروض */}
      {banners.data?.length ? (
        <View style={{ gap: space.sm }}>
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            snapToInterval={bannerWidth + space.md}
            decelerationRate="fast"
            contentContainerStyle={{ gap: space.md }}
            onMomentumScrollEnd={(e) => setSlide(Math.round(e.nativeEvent.contentOffset.x / (bannerWidth + space.md)))}
          >
            {banners.data.map((b) => {
              const img = publicImageUrl(b.image_path);
              return (
                <Pressable
                  key={b.id}
                  accessibilityRole="button"
                  accessibilityLabel={b.title}
                  onPress={() => openBanner(b, categories.data)}
                  style={[styles.banner, { width: bannerWidth, backgroundColor: c.primaryDeep }]}
                >
                  {img ? <Image source={{ uri: img }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <BannerArt />}
                  <View style={[styles.bannerText, img ? { backgroundColor: 'rgba(10,20,18,0.55)' } : null]}>
                    <AppText variant="title" tone="inverse" numberOfLines={2}>
                      {b.title}
                    </AppText>
                    {b.subtitle ? (
                      <AppText variant="caption" color="rgba(255,255,255,0.86)" numberOfLines={2}>
                        {b.subtitle}
                      </AppText>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
          {banners.data.length > 1 ? (
            <View style={styles.dots}>
              {banners.data.map((b, i) => (
                <View key={b.id} style={[styles.dot, { width: i === slide ? 18 : 6, backgroundColor: i === slide ? c.primary : c.ruleStrong }]} />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* طلب Pro بانتظار الدفع؛ عرض الاشتراك نفسه صار نافذة تظهر مرة في اليوم (ProPromo) */}
      {pro.mode === 'offer' && pro.terms && pro.pending ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="اشتراك Pro"
          onPress={() => router.push('/pro')}
          style={({ pressed }) => [styles.pro, { backgroundColor: pressed ? c.goldSoft : c.accentSoft }]}
        >
          <View style={[styles.proIcon, { backgroundColor: c.accentFill }]}>
            <Ionicons name="sparkles" size={20} color={c.onAccent} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">طلب Pro بانتظار الدفع</AppText>
            <AppText variant="caption" tone="muted" numberOfLines={2}>
              {settings.data?.online_payment_active ? 'ادفع بالبطاقة من صفحة Pro ليتفعّل اشتراكك فورًا.' : 'ادفع في محل ريتاج واذكر رقم الطلب ليتفعّل اشتراكك.'}
            </AppText>
          </View>
          <Ionicons name="chevron-back" size={18} color={c.muted} />
        </Pressable>
      ) : null}

      {/* المميز */}
      {featured.data?.length ? (
        <>
          <SectionTitle title="ملازم ومنتجات مميزة" />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginHorizontal: -space.lg }}
            contentContainerStyle={{ gap: space.md, paddingHorizontal: space.lg, paddingBottom: 6 }}
          >
            {featured.data.map((p) => (
              <ProductCard key={p.id} product={p} compact onPress={() => router.push({ pathname: '/product/[id]', params: { id: p.id } })} />
            ))}
          </ScrollView>
        </>
      ) : null}

      {/* المكتب: سطر مختصر يفتح صفحة المكتب وساعات العمل */}
      {settings.data ? <OfficeEntry hours={settings.data.working_hours} address={settings.data.address} /> : null}
    </Screen>
  );
}

/** خلفية البانر بلا صورة: أوراق متراكبة خفيفة */
function BannerArt() {
  return (
    <View style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={[styles.sheetArt, { top: 18, end: -20, transform: [{ rotate: '-10deg' }] }]} />
      <View style={[styles.sheetArt, { top: 34, end: 22, transform: [{ rotate: '6deg' }], opacity: 0.12 }]} />
    </View>
  );
}

function OfficeEntry({ hours, address }: { hours: Parameters<typeof officeStatus>[0]; address: string | null }) {
  const c = useColors();
  const st = officeStatus(hours);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`المكتب وساعات العمل، ${st.label}`}
      onPress={() => router.push('/office')}
      style={({ pressed }) => [styles.order, paperShadow, { backgroundColor: pressed ? c.raised : c.sheet }]}
    >
      <View style={[styles.orderIcon, { backgroundColor: c.primarySoft }]}>
        <Ionicons name="storefront-outline" size={22} color={c.primary} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={[styles.statusDot, { backgroundColor: st.open ? c.success : c.danger }]} />
          <AppText variant="bodyStrong" color={st.open ? c.success : c.danger}>
            {st.label}
          </AppText>
          {st.detail ? (
            <AppText variant="caption" tone="muted">
              {st.detail}
            </AppText>
          ) : null}
        </View>
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          {address ?? 'المكتب وساعات العمل والتواصل'}
        </AppText>
      </View>
      <Ionicons name="chevron-back" size={18} color={c.faint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, paddingHorizontal: 16, borderRadius: radius.control },
  panel: { borderRadius: radius.sheet, paddingTop: space.md, paddingHorizontal: space.sm },
  panelHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, marginBottom: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  order: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.sheet },
  orderIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  banner: { height: 132, borderRadius: radius.sheet, overflow: 'hidden', justifyContent: 'flex-end' },
  bannerText: { padding: space.lg, gap: 2 },
  sheetArt: { position: 'absolute', width: 110, height: 140, borderRadius: 10, backgroundColor: '#FFFFFF', opacity: 0.08 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 5 },
  dot: { height: 6, borderRadius: 3 },
  pro: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.sheet },
  story: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.sheet },
  storyIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  proIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
