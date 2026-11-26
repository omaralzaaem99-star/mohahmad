import { useEffect } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { formatIQD } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { ProductCard } from '@/components/CatalogCards';
import { Sheet } from '@/components/Sheet';
import { CartButton } from '@/components/Misc';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { useCategories, useProducts, useServices } from '@/lib/api';
import { useColors } from '@/theme/theme';
import { space } from '@/theme/tokens';
import { ProPriceTag } from '@/components/ProPrice';
import { SectionClosedNotice } from '@/components/SectionClosed';
import { useSectionClosed } from '@/lib/sections';

export default function CategoryScreen() {
  const c = useColors();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const cats = useCategories();
  const cat = cats.data?.find((x) => x.slug === slug);
  const closed = useSectionClosed({ categoryId: cat?.id });
  const isServices = cat?.kind === 'reports' || cat?.kind === 'photos';
  const products = useProducts(!isServices ? cat?.id : undefined);
  const services = useServices(cat?.id);

  useEffect(() => {
    if (cat?.kind === 'print') router.replace('/print');
    if (cat?.kind === 'booklets') router.replace('/booklets');
  }, [cat?.kind]);

  if (cats.isLoading) return <Screen back><Loading /></Screen>;
  if (!cat) return <Screen back title="القسم"><EmptyState icon="pause-circle-outline" title="القسم غير متوفر حاليًا" body="تابعنا، سيعود قريبًا." /></Screen>;

  const list = products.data ?? [];
  const pairs: (typeof list)[] = [];
  for (let i = 0; i < list.length; i += 2) pairs.push(list.slice(i, i + 2));
  const svc = services.data ?? [];

  return (
    <Screen back title={cat.name} subtitle={cat.description ?? undefined} right={<CartButton />} refreshing={products.isRefetching || services.isRefetching} onRefresh={() => { products.refetch(); services.refetch(); }}>
      <SectionClosedNotice closed={closed} />
      {/* الخدمات (تقارير، صور معاملات) */}
      {services.isLoading ? <Loading /> : services.error ? <ErrorState error={services.error} onRetry={services.refetch} /> : null}
      {svc.map((s) => (
        <Sheet key={s.id} onPress={() => router.push({ pathname: '/service/[id]', params: { id: s.id } })} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <AppText variant="heading" style={{ flex: 1 }}>
              {s.name}
            </AppText>
            <View style={{ alignItems: 'flex-end' }}>
              <AppText variant="number" tone="primary">
                {s.pricing_mode === 'fixed' && s.base_price_iqd != null ? formatIQD(s.base_price_iqd) : 'عرض سعر'}
              </AppText>
              <ProPriceTag
                item={{ kind: 'service', serviceId: s.id, categoryId: s.category_id }}
                unit={s.pricing_mode === 'fixed' ? s.base_price_iqd : null}
              />
            </View>
          </View>
          {s.description ? (
            <AppText variant="body" tone="muted">
              {s.description}
            </AppText>
          ) : null}
          {s.requires_visit ? (
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <Ionicons name="walk-outline" size={16} color={c.accent} />
              <AppText variant="caption" tone="muted">
                {s.visit_note ?? 'تحتاج حضورك للمكتب'}
              </AppText>
            </View>
          ) : null}
        </Sheet>
      ))}

      {/* المنتجات (قرطاسية، هدايا) */}
      {!isServices ? (
        products.isLoading ? (
          <Loading />
        ) : products.error ? (
          <ErrorState error={products.error} onRetry={products.refetch} />
        ) : list.length === 0 && svc.length === 0 ? (
          <EmptyState icon="file-tray-outline" title="لا توجد منتجات حاليًا" body="نضيف منتجات جديدة باستمرار." />
        ) : (
          <View style={{ gap: space.md }}>
            {pairs.map((row, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: space.md }}>
                {row.map((p) => (
                  <ProductCard key={p.id} product={p} onPress={() => router.push({ pathname: '/product/[id]', params: { id: p.id } })} />
                ))}
                {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
              </View>
            ))}
          </View>
        )
      ) : svc.length === 0 && !services.isLoading ? (
        <EmptyState icon="file-tray-outline" title="لا توجد خدمات حاليًا" />
      ) : null}
    </Screen>
  );
}
