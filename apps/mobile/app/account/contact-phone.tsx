import { useState } from 'react';
import { router } from 'expo-router';
import { normalizePhone, toArabicError } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Notice } from '@/components/Misc';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

/** رقم التواصل لحسابات البريد — يُحفظ على الخادم كرقم غير موثّق */
export default function ContactPhone() {
  const { profile, refreshProfile } = useAuth();
  const [raw, setRaw] = useState(profile?.phone ? profile.phone.replace(/^\+964/, '0') : '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const r = normalizePhone(raw, 'IQ');
    if (!r.ok) return setError(r.error === 'EMPTY' ? 'اكتب رقم هاتفك.' : 'رقم الهاتف غير صحيح. مثال: 0770 123 4567');
    setSaving(true);
    setError(null);
    const { error: err } = await supabase.rpc('update_contact_phone', { p_phone: r.e164 });
    setSaving(false);
    if (err) return setError(toArabicError(err));
    await refreshProfile();
    router.back();
  };

  return (
    <Screen back title="رقم التواصل" footer={<Button title="حفظ" onPress={save} loading={saving} />}>
      <Field
        label="رقم الهاتف"
        value={raw}
        onChangeText={(t) => {
          setRaw(t);
          if (error) setError(null);
        }}
        placeholder="0770 123 4567"
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        autoComplete="tel"
        ltr
        autoFocus
        error={error}
      />
      <Notice>نستخدم هذا الرقم للاتصال بك بخصوص طلباتك والتوصيل فقط. دخولك للحساب يبقى ببريدك الإلكتروني.</Notice>
    </Screen>
  );
}
