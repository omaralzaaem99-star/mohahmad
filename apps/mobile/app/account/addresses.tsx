import { Alert, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { formatIQD, formatPhoneForDisplay, toArabicError } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText, LtrText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Sheet } from '@/components/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { qk, useAddresses, useZones } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { space } from '@/theme/tokens';

export default function Addresses() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const q = useAddresses();
  const zones = useZones();

  const remove = (id: string) =>
    Alert.alert('حذف العنوان', 'الطلبات السابقة تحتفظ بنسخة من العنوان ولن تتأثر.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('addresses').delete().eq('id', id);
          if (error) Alert.alert('تعذر الحذف', toArabicError(error));
          qc.invalidateQueries({ queryKey: qk.addresses(user?.id) });
        },
      },
    ]);

  return (
    <Screen back title="عناويني" footer={<Button title="إضافة عنوان" icon="add" onPress={() => router.push('/account/address-form')} />}>
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.refetch} />
      ) : !q.data?.length ? (
        <EmptyState icon="location-outline" title="لا توجد عناوين" body="العنوان مطلوب للتوصيل فقط. الاستلام من المكتب لا يحتاج عنوانًا." />
      ) : (
        q.data.map((a) => {
          const z = zones.data?.find((x) => x.id === a.zone_id);
          return (
            <Sheet key={a.id} style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <AppText variant="bodyStrong" style={{ flex: 1 }}>
                  {a.label ?? `${a.governorate}، ${a.area}`}
                  {a.is_default ? '  (الافتراضي)' : ''}
                </AppText>
                {z ? <AppText variant="label" tone="muted">{z.is_active ? formatIQD(z.fee_iqd) : 'المنطقة متوقفة'}</AppText> : null}
              </View>
              <AppText variant="body" tone="muted">{`${a.governorate}، ${a.area}، ${a.address_line}`}</AppText>
              <AppText variant="caption" tone="muted">{a.recipient_name}</AppText>
              <LtrText variant="caption" tone="muted">{formatPhoneForDisplay(a.recipient_phone)}</LtrText>
              <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
                <Button title="تعديل" variant="outline" size="sm" full={false} onPress={() => router.push({ pathname: '/account/address-form', params: { id: a.id } })} />
                <Button title="حذف" variant="ghost" size="sm" full={false} onPress={() => remove(a.id)} />
              </View>
            </Sheet>
          );
        })
      )}
    </Screen>
  );
}
