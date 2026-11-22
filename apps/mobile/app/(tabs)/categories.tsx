import { View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '@/components/Screen';
import { CategoryRow, CategoryTile } from '@/components/CatalogCards';
import { CartButton } from '@/components/Misc';
import { ErrorState, Loading } from '@/components/States';
import { useCategories, useStoryPage } from '@/lib/api';
import { openCategory } from '@/lib/nav';
import { useColors } from '@/theme/theme';
import { space } from '@/theme/tokens';

export default function Categories() {
  const c = useColors();
  const { data, isLoading, error, refetch, isRefetching } = useCategories();
  const story = useStoryPage();
  // حكايتي يظهر كقسم فقط عندما يفتحه المكتب وفيه باكيج
  const storyPage = story.data?.settings.is_open && story.data.packages.length ? story.data : null;
  const refresh = () => {
    refetch();
    story.refetch();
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
            <CategoryTile key={cat.id} category={cat} wide onPress={() => openCategory(cat)} />
          ))}
          {storyPage ? (
            <CategoryRow
              label={storyPage.settings.title}
              description={storyPage.settings.tagline ?? 'قصة مطبوعة بطلها طفلك'}
              icon="book"
              tint={c.accentFill}
              onPress={() => router.push('/hikayati')}
            />
          ) : null}
        </View>
      )}
    </Screen>
  );
}
