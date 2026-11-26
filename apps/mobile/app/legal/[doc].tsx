import { useLocalSearchParams } from 'expo-router';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Sheet } from '@/components/Sheet';
import { ErrorState, Loading } from '@/components/States';
import { useStoreSettings } from '@/lib/api';

export default function Legal() {
  const { doc } = useLocalSearchParams<{ doc: 'terms' | 'privacy' | 'refund' }>();
  const s = useStoreSettings();
  const title = doc === 'privacy' ? 'سياسة الخصوصية' : doc === 'refund' ? 'سياسة الاسترجاع' : 'الشروط والأحكام';
  const text = doc === 'privacy' ? s.data?.privacy_text : doc === 'refund' ? s.data?.refund_text : s.data?.terms_text;
  return (
    <Screen back title={title} subtitle={s.data && doc !== 'refund' ? `النسخة ${s.data.terms_version}` : undefined}>
      {s.isLoading ? (
        <Loading />
      ) : s.error ? (
        <ErrorState error={s.error} onRetry={s.refetch} />
      ) : (
        <Sheet>
          <AppText variant="body" selectable style={{ lineHeight: 28 }}>
            {text?.trim() || 'لم يُضف النص بعد.'}
          </AppText>
        </Sheet>
      )}
    </Screen>
  );
}
