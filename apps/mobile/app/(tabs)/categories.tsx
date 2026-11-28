import { View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '@/components/Screen';
import { CategoryRow, CategoryTile } from '@/components/CatalogCards';
import { CartButton } from '@/components/Misc';
import { ErrorState, Loading } from '@/components/States';
import { useCategories, useStoryPage } from '@/lib/api';
import { openSection, showSectionClosed } from '@/lib/nav';
import { STYLI_TINT, useStyliStatus } from '@/lib/styli';
import { useColors } from '@/theme/theme';
import { space } from '@/theme/tokens';

export default function Categories() {
  const c = useColors();
  const { data, isLoading, error, refetch, isRefetching } = useCategories();
  const story = useStoryPage();
  const styli = useStyliStatus();
  // حكايتي: يظهر حين يُظهره المكتب وفيه باكيج، وباهتًا برسالته إن أوقف الطلبات
  const ss = story.data?.settings;
  const storyPage = ss && (ss.show_in_app ?? ss.is_open) && story.data!.packages.length ? story.data! : null;
  const storyClosed = storyPage ? !storyPage.settings.is_open : false;
  const refresh = () => {
    refetch();
    story.refetch();
    styli.refetch();
  };
  return (
    <Screen inTabs title="الأقسام" subtitle="اختر الخدمة التي تحتاجها" right={<CartButton />} refreshing={isRefetching} onRefresh={refresh}>
      {isLoading ? (
        <Loading />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <View style={{ gap: space.md }}>
          {data?.map((cat) => (
            <CategoryTile key={cat.id} category={cat} wide onPress={() => openSection(cat)} />
          ))}
          {storyPage ? (
            <CategoryRow
              label={storyPage.settings.title}
              description={storyPage.settings.tagline ?? 'قصة مطبوعة بطلها طفلك'}
              icon="book"
              tint={c.accentFill}
              unavailable={storyClosed}
              onPress={() =>
                storyClosed ? showSectionClosed(storyPage.settings.title, storyPage.settings.unavailable_note) : router.push('/hikayati')
              }
            />
          ) : null}
          {styli.data?.access === 'OK' ? (
            <CategoryRow
              label="ستايلي"
              description="شنو ألبس اليوم؟ تنسيقات من ملابسك بالذكاء الاصطناعي"
              icon="shirt"
              tint={STYLI_TINT}
              onPress={() => router.push('/styli')}
            />
          ) : null}
        </View>
      )}
    </Screen>
  );
}
