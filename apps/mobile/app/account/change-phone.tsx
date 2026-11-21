import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { formatPhoneForDisplay, normalizePhone, retryAfterSeconds, toArabicError, type CountryCode } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText, LtrText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { CountryPicker } from '@/components/CountryPicker';
import { OtpInput } from '@/components/OtpInput';
import { Notice } from '@/components/Misc';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { env } from '@/lib/env';
import { space } from '@/theme/tokens';

/**
 * تغيير رقم الحساب عبر تدفق Supabase الرسمي:
 * updateUser({ phone }) يرسل رمزًا للرقم الجديد → verifyOtp(type: 'phone_change').
 * الرقم في profiles يتحدث بمشغّل على الخادم، ولا يُعدّل مباشرة.
 */
export default function ChangePhone() {
  const { profile, refreshProfile } = useAuth();
  const [country, setCountry] = useState<CountryCode>('IQ');
  const [raw, setRaw] = useState('');
  const [target, setTarget] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const attempt = useRef(0);

  useEffect(() => {
    if (remaining <= 0) return;
    const t = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(t);
  }, [remaining > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const request = async (phone: string) => {
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.updateUser({ phone });
    setBusy(false);
    const wait = err ? retryAfterSeconds(err) : null;
    if (err && wait == null) return setError(toArabicError(err));
    setTarget(phone);
    setRemaining(wait ?? env.otpResendSeconds);
  };

  const start = () => {
    const r = normalizePhone(raw, country);
    if (!r.ok) return setError('رقم الهاتف غير صحيح.');
    if (r.e164 === profile?.phone) return setError('هذا هو رقمك الحالي.');
    request(r.e164);
  };

  const verify = async (token: string) => {
    if (!target || token.length !== env.otpLength || busy) return;
    const my = ++attempt.current;
    setBusy(true);
    const { error: err } = await supabase.auth.verifyOtp({ phone: target, token, type: 'phone_change' });
    if (my !== attempt.current) return; // نتيجة قديمة بعد تعديل الرقم
    setBusy(false);
    if (err) {
      setCode('');
      return setError(toArabicError(err));
    }
    await supabase.auth.refreshSession();
    await refreshProfile();
    setDone(true);
  };

  useEffect(() => {
    if (code.length === env.otpLength) verify(code);
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  if (done) {
    return (
      <Screen back title="تغيير رقم الهاتف" footer={<Button title="تم" onPress={() => router.back()} />}>
        <Notice tone="info" icon="checkmark-circle-outline">تم تغيير رقم حسابك. سجّل الدخول بالرقم الجديد من الآن.</Notice>
      </Screen>
    );
  }

  return (
    <Screen back title="تغيير رقم الهاتف">
      <View style={{ gap: 4 }}>
        <AppText variant="body" tone="muted">
          رقمك الحالي
        </AppText>
        <LtrText variant="heading">{formatPhoneForDisplay(profile?.phone)}</LtrText>
      </View>
      {!target ? (
        <>
          <View style={{ flexDirection: 'row', gap: space.sm, direction: 'ltr' }}>
            <CountryPicker value={country} onChange={setCountry} />
            <View style={{ flex: 1 }}>
              <Field label="" accessibilityLabel="الرقم الجديد" value={raw} onChangeText={setRaw} keyboardType="phone-pad" ltr placeholder="0770 123 4567" autoFocus />
            </View>
          </View>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Button title="إرسال رمز للرقم الجديد" onPress={start} loading={busy} disabled={!raw.trim()} />
        </>
      ) : (
        <>
          <AppText variant="body" tone="muted">
            أدخل الرمز المرسل إلى
          </AppText>
          <LtrText variant="heading" tone="primary">
            {formatPhoneForDisplay(target)}
          </LtrText>
          <OtpInput length={env.otpLength} value={code} onChange={setCode} error={!!error} disabled={busy} />
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Button title="تأكيد الرمز" onPress={() => verify(code)} loading={busy} disabled={code.length !== env.otpLength} />
          <Button title={remaining > 0 ? `إعادة الإرسال بعد ${remaining} ث` : 'إعادة إرسال الرمز'} variant="outline" size="md" disabled={remaining > 0 || busy} onPress={() => request(target)} />
          <Button
            title="تعديل الرقم الجديد"
            variant="ghost"
            size="md"
            onPress={() => {
              attempt.current += 1;
              setTarget(null);
              setCode('');
              setError(null);
            }}
          />
        </>
      )}
    </Screen>
  );
}
