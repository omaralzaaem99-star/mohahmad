import { Alert, Platform, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { formatDate, formatPhoneForDisplay } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText, LtrText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Divider, SectionTitle, Sheet } from '@/components/Sheet';
import { ListRow, Logo } from '@/components/Misc';
import { useAuth } from '@/lib/auth';
import { useMyPro, useProOffer, useStoreSettings } from '@/lib/api';
import { callPhone, openWhatsApp } from '@/lib/nav';
import { useColors } from '@/theme/theme';
import { space } from '@/theme/tokens';

export default function Account() {
  const c = useColors();
  const { session, user, profile, signOut } = useAuth();
  const emailAccount = !!user && !user.phone;
  const settings = useStoreSettings();
  const proOffer = useProOffer();
  const myPro = useMyPro();
  const proSub = myPro.data?.subscription;
  const proPending = myPro.data?.pending;
  const showPro = !!proOffer.data?.accepting || !!proSub || !!proPending || !!myPro.data?.history.length;
  const proSubtitle = proPending
    ? `طلب ${proPending.ref_number} بانتظار الدفع${settings.data?.online_payment_active ? ' — ادفع من التطبيق' : ' في المحل'}`
    : proSub?.state === 'active'
      ? proSub.renewal_open
        ? `ينتهي ${formatDate(proSub.expires_at)} — تقدر تجدّد هسه`
        : `فعّال حتى ${formatDate(proSub.expires_at)}`
      : proSub?.state === 'expired'
        ? 'منتهٍ — جدّد لتستعيد الأسعار'
        : proSub?.state === 'cancelled'
          ? 'ملغى'
          : 'أسعار مخفضة لطلاب الجهات الشريكة';

  const contact = (
    <>
    <SectionTitle title="تواصل ومعلومات" />
    <Sheet padded={false}>
      <ListRow icon="storefront-outline" title="المكتب وساعات العمل" subtitle="العنوان والمواعيد" onPress={() => router.push('/office')} />
      {settings.data?.whatsapp ? (
        <>
          <Divider inset />
          <ListRow icon="logo-whatsapp" title="راسلنا على واتساب" onPress={() => openWhatsApp(settings.data!.whatsapp!)} />
        </>
      ) : null}
      {settings.data?.phone ? (
        <>
          <Divider inset />
          <ListRow icon="call-outline" title="اتصل بالمكتب" onPress={() => callPhone(settings.data!.phone!)} />
        </>
      ) : null}
      <Divider inset />
      <ListRow icon="document-text-outline" title="الشروط والأحكام" onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'terms' } })} />
      <Divider inset />
      <ListRow icon="shield-checkmark-outline" title="سياسة الخصوصية" onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'privacy' } })} />
      <Divider inset />
      <ListRow icon="return-down-back-outline" title="سياسة الاسترجاع" onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'refund' } })} />
      {Platform.OS === 'web' ? (
        <>
          <Divider inset />
          <ListRow icon="logo-android" title="تحميل التطبيق لأندرويد" subtitle="ملف APK — يُثبَّت على الجوال" onPress={() => globalThis.open?.('/downloads/retaj-latest.apk', '_blank')} />
        </>
      ) : null}
    </Sheet>
    </>
  );
  const version = (
    <AppText variant="caption" tone="faint" align="center">
      {`منصة مكتب ريتاج — الإصدار ${Constants.expoConfig?.version ?? ''}`}
    </AppText>
  );

  if (!session) {
    return (
      <Screen inTabs title="حسابي">
        <Sheet style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xxl }}>
          <Logo path={settings.data?.logo_path} size={64} />
          <AppText variant="title" align="center">
            أهلًا بك في {settings.data?.name ?? 'مكتب ريتاج'}
          </AppText>
          <AppText variant="body" tone="muted" align="center">
            تقدر تتصفح بدون حساب. نطلب رقم هاتفك فقط عند تأكيد الطلب أو رفع ملف.
          </AppText>
          <Button title="تسجيل الدخول / إنشاء حساب" onPress={() => router.push({ pathname: '/auth/phone', params: { redirect: '/account' } })} />
        </Sheet>
        {contact}
        {version}
      </Screen>
    );
  }

  return (
    <Screen inTabs title="حسابي">
      <Sheet style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: c.primarySoft, borderWidth: 1, borderColor: c.ruleStrong, alignItems: 'center', justifyContent: 'center' }}>
          <AppText variant="display" color={c.primary} align="center">
            {profile?.full_name?.trim()[0] ?? '؟'}
          </AppText>
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="heading">{profile?.full_name ?? 'أكمل اسمك'}</AppText>
          {emailAccount && user?.email ? (
            <LtrText variant="body" tone="muted" numberOfLines={1}>
              {user.email}
            </LtrText>
          ) : null}
          {profile?.phone ? (
            <LtrText variant={emailAccount ? 'caption' : 'body'} tone="muted">
              {formatPhoneForDisplay(profile.phone)}
            </LtrText>
          ) : null}
        </View>
      </Sheet>

      <SectionTitle title="الحساب" />
      <Sheet padded={false}>
        {showPro ? (
          <>
            <ListRow icon="sparkles-outline" title="اشتراك Pro" subtitle={proSubtitle} onPress={() => router.push('/pro')} />
            <Divider inset />
          </>
        ) : null}
        <ListRow icon="receipt-outline" title="طلباتي" onPress={() => router.push('/orders')} />
        <Divider inset />
        <ListRow icon="location-outline" title="عناويني" subtitle="للتوصيل" onPress={() => router.push('/account/addresses')} />
        <Divider inset />
        <ListRow icon="create-outline" title="تعديل الاسم" onPress={() => router.push('/account/edit')} />
        <Divider inset />
        {emailAccount ? (
          <ListRow icon="call-outline" title="رقم التواصل" subtitle="نتصل بك عليه بخصوص طلباتك" onPress={() => router.push('/account/contact-phone')} />
        ) : (
          <ListRow icon="phone-portrait-outline" title="تغيير رقم الهاتف" subtitle="يتطلب تحقق برسالة إلى الرقم الجديد" onPress={() => router.push('/account/change-phone')} />
        )}
        <Divider inset />
        <ListRow icon="notifications-outline" title="إعدادات الإشعارات" onPress={() => router.push('/account/notification-settings')} />
      </Sheet>

      {contact}

      <Sheet padded={false}>
        <ListRow
          icon="log-out-outline"
          title="تسجيل الخروج"
          onPress={() =>
            Alert.alert('تسجيل الخروج', 'ستحتاج رمز تحقق جديد للدخول مرة أخرى.', [
              { text: 'إلغاء', style: 'cancel' },
              { text: 'تسجيل الخروج', style: 'destructive', onPress: () => signOut() },
            ])
          }
        />
        <Divider inset />
        <ListRow icon="trash-outline" title="حذف الحساب" danger onPress={() => router.push('/account/delete')} />
      </Sheet>
      {version}
    </Screen>
  );
}
