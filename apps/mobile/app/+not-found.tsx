import { router } from 'expo-router';
import { Screen } from '@/components/Screen';
import { EmptyState } from '@/components/States';

export default function NotFound() {
  return (
    <Screen back>
      <EmptyState icon="compass-outline" title="الصفحة غير موجودة" action="العودة للرئيسية" onAction={() => router.replace('/')} />
    </Screen>
  );
}
