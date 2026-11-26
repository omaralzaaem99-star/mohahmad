import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Chip, ChipRow } from '@/components/Chip';
import { Field } from '@/components/Field';
import { ProductCard } from '@/components/CatalogCards';
import { CartButton } from '@/components/Misc';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { SectionClosedNotice } from '@/components/SectionClosed';
import { useSectionClosed } from '@/lib/sections';
import { useCategories, useEducationMeta, useProducts } from '@/lib/api';
import { space } from '@/theme/tokens';

export default function Booklets() {
  const cats = useCategories();
  const cat = cats.data?.find((c) => c.kind === 'booklets');
  const meta = useEducationMeta();
  const closed = useSectionClosed({ kind: 'booklets' });
  const [stageId, setStage] = useState<string | null>(null);
  const [gradeId, setGrade] = useState<string | null>(null);
  const [subjectId, setSubject] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const products = useProducts(cat?.id, { stageId, gradeId, subjectId, search });
  const grades = meta.data?.grades.filter((g) => g.stage_id === stageId) ?? [];

  const list = products.data ?? [];
  const pairs: (typeof list)[] = [];
  for (let i = 0; i < list.length; i += 2) pairs.push(list.slice(i, i + 2));

  return (
    <Screen back title={cat?.name ?? 'ملازم وكتب'} subtitle="اختر المرحلة والصف والمادة" right={<CartButton />} refreshing={products.isRefetching} onRefresh={products.refetch}>
      <SectionClosedNotice closed={closed} />
      <Field label="بحث" value={search} onChangeText={setSearch} placeholder="اسم الملزمة أو المدرس" returnKeyType="search" />
      <View style={{ gap: space.sm }}>
        <AppText variant="label">المرحلة</AppText>
        <ChipRow scroll>
          <Chip label="الكل" selected={!stageId} onPress={() => { setStage(null); setGrade(null); }} />
          {meta.data?.stages.map((s) => (
            <Chip key={s.id} label={s.name} selected={stageId === s.id} onPress={() => { setStage(s.id); setGrade(null); }} />
          ))}
        </ChipRow>
        {stageId ? (
          <>
            <AppText variant="label">الصف</AppText>
            <ChipRow scroll>
              <Chip label="كل الصفوف" selected={!gradeId} onPress={() => setGrade(null)} />
              {grades.map((g) => (
                <Chip key={g.id} label={g.name} selected={gradeId === g.id} onPress={() => setGrade(g.id)} />
              ))}
            </ChipRow>
          </>
        ) : null}
        <AppText variant="label">المادة</AppText>
        <ChipRow scroll>
          <Chip label="كل المواد" selected={!subjectId} onPress={() => setSubject(null)} />
          {meta.data?.subjects.map((s) => (
            <Chip key={s.id} label={s.name} selected={subjectId === s.id} onPress={() => setSubject(s.id)} />
          ))}
        </ChipRow>
      </View>

      {products.isLoading || cats.isLoading ? (
        <Loading />
      ) : products.error ? (
        <ErrorState error={products.error} onRetry={products.refetch} />
      ) : list.length === 0 ? (
        <EmptyState icon="book-outline" title="لا توجد ملازم بهذه الفلاتر" body="غيّر المرحلة أو المادة، أو راسل المكتب لنوفرها لك." />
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
      )}
    </Screen>
  );
}
