import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { formatIQD } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Field } from '@/components/Field';
import { ProductCard } from '@/components/CatalogCards';
import { Sheet } from '@/components/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { useSearch } from '@/lib/api';
import { space } from '@/theme/tokens';
import { ProPriceTag } from '@/components/ProPrice';

export default function Search() {
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTerm(text), 300);
    return () => clearTimeout(t);
  }, [text]);
  const q = useSearch(term);
  const products = q.data?.products ?? [];
  const pairs: (typeof products)[] = [];
  for (let i = 0; i < products.length; i += 2) pairs.push(products.slice(i, i + 2));

  return (
    <Screen back title="بحث">
      <Field label="ابحث" value={text} onChangeText={setText} placeholder="مثال: ملزمة رياضيات، دفتر، صور شخصية" autoFocus returnKeyType="search" />
      {term.trim().length < 2 ? (
        <AppText variant="caption" tone="muted">
          اكتب حرفين أو أكثر.
        </AppText>
      ) : q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.refetch} />
      ) : !products.length && !q.data?.services.length ? (
        <EmptyState icon="search-outline" title="لا توجد نتائج" body="جرّب كلمة أخرى أو راسل المكتب." />
      ) : (
        <>
          {q.data?.services.map((s) => (
            <Sheet key={s.id} onPress={() => router.push({ pathname: '/service/[id]', params: { id: s.id } })} style={{ flexDirection: 'row', alignItems: 'center' }}>
              <AppText variant="bodyStrong" style={{ flex: 1 }}>
                {s.name}
              </AppText>
              <View style={{ alignItems: 'flex-end' }}>
                <AppText variant="label" tone="primary">
                  {s.pricing_mode === 'fixed' && s.base_price_iqd != null ? formatIQD(s.base_price_iqd) : 'عرض سعر'}
                </AppText>
                <ProPriceTag item={{ kind: 'service', serviceId: s.id, categoryId: s.category_id }} unit={s.pricing_mode === 'fixed' ? s.base_price_iqd : null} />
              </View>
            </Sheet>
          ))}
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
        </>
      )}
    </Screen>
  );
}
