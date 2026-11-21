import { View } from 'react-native';
import { Screen } from '@/components/Screen';
import { CategoryTile } from '@/components/CatalogCards';
import { CartButton } from '@/components/Misc';
import { ErrorState, Loading } from '@/components/States';
import { useCategories } from '@/lib/api';
import { openCategory } from '@/lib/nav';
import { space } from '@/theme/tokens';

export default function Categories() {
  const { data, isLoading, error, refetch, isRefetching } = useCategories();
  return (
    <Screen inTabs title="الأقسام" subtitle="اختر الخدمة التي تحتاجها" right={<CartButton />} refreshing={isRefetching} onRefresh={refetch}>
      {isLoading ? (
        <Loading />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <View style={{ gap: space.md }}>
          {data?.map((c) => (
            <CategoryTile key={c.id} category={c} wide onPress={() => openCategory(c)} />
          ))}
        </View>
      )}
    </Screen>
  );
}
