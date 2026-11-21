import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { completeProfileSchema, firstError, normalizePhone, toArabicError } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { CheckRow } from '@/components/Chip';
import { Notice } from '@/components/Misc';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useStoreSettings } from '@/lib/api';
import { finishAuth, safeRedirect } from '@/lib/authFlow';
import { space } from '@/theme/tokens';

export default function CompleteProfile() {
  const params = useLocalSearchParams<{ depth?: string; redirect?: string; accepted?: string }>();
  const depth = Number(params.depth ?? 1) || 1;
  const redirect = safeRedirect(params.redirect);
  const { profile, user, refreshProfile, signOut } = useAuth();
  // حساب بالبريد (بدون هاتف موثّق): نحتاج رقمًا للتواصل بخصوص الطلبات والتوصيل
  const needsContact = !user?.phone;
  const [contact, setContact] = useState(profile?.phone && !profile.phone_verified ? profile.phone.replace(/^\+964/, '0') : '');
  const settings = useStoreSettings();
  const [name, setName] = useState(profile?.full_name ?? '');
  // وافق الزبون على الشروط في شاشة إنشاء الحساب للتو؛ تبقى الخانة ظاهرة ويمكنه إلغاؤها
  const [accepted, setAccepted] = useState(params.accepted === '1');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const termsChanged = !!profile?.full_name && profile.terms_version !== settings.data?.terms_version;

  const save = async () => {
    const parsed = completeProfileSchema.safeParse({ full_name: name, accept_terms: accepted });
    if (!parsed.success) {
      setError(firstError(parsed.error));
      return;
    }
    if (!settings.data) return;
    let contactE164: string | undefined;
    if (needsContact && !termsChanged) {
      const r = normalizePhone(contact, 'IQ');
      if (!r.ok) {
        setError(r.error === 'EMPTY' ? 'اكتب رقم هاتف نتواصل معك عليه.' : 'رقم الهاتف غير صحيح. مثال: 0770 123 4567');
        return;
      }
      contactE164 = r.e164;
    }
    setSaving(true);
    setError(null);
    // upsert على الخادم مربوط بمعرّف المستخدم؛ لا يمسح بيانات سابقة
    const { error: err } = await supabase.rpc('complete_profile', {
      p_full_name: parsed.data.full_name,
      p_terms_version: settings.data.terms_version,
      ...(contactE164 ? { p_contact_phone: contactE164 } : {}),
    });
    if (err) {
      setSaving(false);
      setError(toArabicError(err));
      if (err.message?.startsWith('TERMS_VERSION_MISMATCH')) settings.refetch();
      return;
    }
    await refreshProfile();
    setSaving(false);
    finishAuth(depth, redirect);
  };

  return (
    <Screen title={termsChanged ? 'تحديث الشروط' : 'خطوة أخيرة'}>
      <View style={{ gap: space.sm }}>
        <AppText variant="display">{termsChanged ? 'حدّثنا الشروط' : 'شنو اسمك؟'}</AppText>
        <AppText variant="body" tone="muted">
          {termsChanged ? 'راجع الشروط الجديدة ووافق عليها للمتابعة.' : 'نكتب اسمك على طلباتك حتى نسلّمها لك بدون لبس.'}
        </AppText>
      </View>

      <Field
        label="الاسم الكامل"
        value={name}
        onChangeText={setName}
        placeholder="مثال: زهراء علي حسين"
        autoComplete="name"
        textContentType="name"
        autoFocus={!termsChanged}
        maxLength={80}
      />

      {needsContact && !termsChanged ? (
        <Field
          label="رقم هاتف للتواصل"
          hint="نتصل بك عليه بخصوص طلبك أو التوصيل. لا نرسل عليه رسائل دعائية."
          value={contact}
          onChangeText={setContact}
          placeholder="0770 123 4567"
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          ltr
        />
      ) : null}

      <View>
        <CheckRow label="أوافق على الشروط والأحكام وسياسة الخصوصية" checked={accepted} onToggle={() => setAccepted((v) => !v)} />
        <View style={{ flexDirection: 'row', gap: space.lg, paddingStart: 36 }}>
          <Pressable onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'terms' } })} hitSlop={8} accessibilityRole="link">
            <AppText variant="label" tone="primary">
              قراءة الشروط
            </AppText>
          </Pressable>
          <Pressable onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'privacy' } })} hitSlop={8} accessibilityRole="link">
            <AppText variant="label" tone="primary">
              قراءة سياسة الخصوصية
            </AppText>
          </Pressable>
        </View>
      </View>

      {error ? <Notice tone="danger" icon="alert-circle-outline">{error}</Notice> : null}

      <Button title="حفظ والمتابعة" onPress={save} loading={saving} disabled={!settings.data} />
      <Button title="الخروج من الحساب" variant="ghost" size="md" onPress={signOut} disabled={saving} />
    </Screen>
  );
}
