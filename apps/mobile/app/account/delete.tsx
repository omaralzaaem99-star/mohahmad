import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { toArabicError } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Sheet } from '@/components/Sheet';
import { Notice } from '@/components/Misc';
import { supabase } from '@/lib/supabase';
import { useCart } from '@/lib/cart';
import { unregisterPushToken } from '@/lib/push';
import { space } from '@/theme/tokens';

const CONFIRM_WORD = 'حذف';

export default function DeleteAccount() {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    await unregisterPushToken().catch(() => undefined);
    // الحذف إجراء خادمي: يتحقق من الطلبات الجارية ويطبق سياسة الاحتفاظ
    const { data, error: err } = await supabase.functions.invoke<{ ok: boolean; code?: string }>('delete-account', { body: { confirm: true } });
    setBusy(false);
    if (err || !data?.ok) {
      let code = data?.code;
      // الأخطاء غير 2xx تصل في err.context كاستجابة HTTP
      const ctx = (err as { context?: { json?: () => Promise<unknown> } } | null)?.context;
      if (!code && ctx?.json) code = ((await ctx.json().catch(() => ({}))) as { code?: string }).code;
      return setError(
        code === 'ACTIVE_ORDERS' ? 'لديك طلبات جارية. انتظر اكتمالها أو ألغها أولًا ثم احذف الحساب.' : toArabicError(err, 'تعذر حذف الحساب. حاول لاحقًا أو راسل المكتب.'),
      );
    }
    await supabase.auth.signOut({ scope: 'local' });
    useCart.getState().clear();
    qc.clear();
    router.replace('/');
  };

  return (
    <Screen back title="حذف الحساب">
      <Sheet style={{ gap: space.md }}>
        <AppText variant="heading">ماذا يحدث عند الحذف؟</AppText>
        <View style={{ gap: 6 }}>
          <AppText variant="body">• نحذف اسمك وعناوينك ورموز إشعارات أجهزتك.</AppText>
          <AppText variant="body">• نحذف كل ملفاتك المرفوعة ورسائلك مع المكتب فورًا.</AppText>
          <AppText variant="body">• نحتفظ بسجل الطلبات المكتملة بدون بياناتك الشخصية لأغراض محاسبية.</AppText>
          <AppText variant="body">• لا يمكن التراجع، ويمكنك إنشاء حساب جديد بنفس الرقم لاحقًا.</AppText>
        </View>
      </Sheet>
      <Notice tone="attention">إذا كان لديك طلب جارٍ، يجب أن يكتمل أو يُلغى أولًا.</Notice>
      <Field label={`اكتب «${CONFIRM_WORD}» للتأكيد`} value={confirm} onChangeText={setConfirm} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button title="حذف حسابي نهائيًا" variant="danger" onPress={run} loading={busy} disabled={confirm.trim() !== CONFIRM_WORD} />
    </Screen>
  );
}
