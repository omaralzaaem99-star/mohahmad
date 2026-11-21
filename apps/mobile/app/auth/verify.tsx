import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { formatPhoneForDisplay, retryAfterSeconds, toArabicError } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText, LtrText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { OtpInput } from '@/components/OtpInput';
import { Field } from '@/components/Field';
import { Notice } from '@/components/Misc';
import { supabase } from '@/lib/supabase';
import { env } from '@/lib/env';
import { finishAuth, safeRedirect } from '@/lib/authFlow';
import { useColors } from '@/theme/theme';
import { space } from '@/theme/tokens';

export default function VerifyScreen() {
  const c = useColors();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ phone?: string; email?: string; mode?: string; accepted?: string; redirect?: string; sentAt?: string; wait?: string }>();
  const phone = params.phone;
  const email = params.email;
  const isEmail = !!email && !phone;
  // رمز تأكيد حساب بريد جديد (بكلمة مرور) بدل رمز الدخول
  const isSignup = isEmail && params.mode === 'signup';
  const accepted = params.accepted === '1';
  const redirect = safeRedirect(params.redirect);
  // رمز SMS بطول ثابت؛ رمز البريد طوله حسب إعداد Supabase (6–10) فنقبل المدى كله
  const length = env.otpLength;
  const codeReady = (t: string) => (isEmail ? t.length >= 6 && t.length <= 10 : t.length === length);

  const initialWait = () => {
    if (params.wait) return Number(params.wait);
    const elapsed = params.sentAt ? Math.floor((Date.now() - Number(params.sentAt)) / 1000) : 0;
    return Math.max(0, env.otpResendSeconds - elapsed);
  };

  const [code, setCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(initialWait);

  // كل محاولة تحقق لها رقم؛ تغيير الرقم أو مغادرة الشاشة يبطل النتائج القديمة
  const attempt = useRef(0);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
      attempt.current += 1;
    },
    [],
  );

  useEffect(() => {
    if (remaining <= 0) return;
    const t = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(t);
  }, [remaining > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const verify = useCallback(
    async (token: string) => {
      if (verifying || !codeReady(token) || (!phone && !email)) return;
      const my = ++attempt.current;
      setVerifying(true);
      setError(null);
      setInfo(null);
      const { data, error: err } = isEmail
        ? await supabase.auth.verifyOtp({ email: email!, token, type: 'email' })
        : await supabase.auth.verifyOtp({ phone: phone!, token, type: 'sms' });

      if (my !== attempt.current || !alive.current) {
        // نتيجة متأخرة لرقم تم تغييره: لا نسمح لها بإكمال الدخول
        if (data?.session) await supabase.auth.signOut({ scope: 'local' });
        return;
      }
      if (err || !data.session) {
        setVerifying(false);
        setCode('');
        setError(toArabicError(err, 'الرمز غير صحيح.'));
        return;
      }
      const { data: profile } = await supabase.from('profiles').select('is_complete').eq('id', data.session.user.id).maybeSingle();
      await qc.invalidateQueries({ queryKey: ['profile'] });
      setVerifying(false);
      if (!profile?.is_complete) {
        router.replace({ pathname: '/auth/complete-profile', params: { depth: '2', ...(accepted ? { accepted: '1' } : {}), ...(redirect ? { redirect } : {}) } });
      } else {
        finishAuth(2, redirect);
      }
    },
    [verifying, length, phone, email, isEmail, accepted, qc, redirect], // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    if (!isEmail && code.length === length) verify(code);
  }, [code, length]); // eslint-disable-line react-hooks/exhaustive-deps

  const resend = async () => {
    if (remaining > 0 || resending || (!phone && !email)) return;
    setResending(true);
    setError(null);
    const { error: err } = isSignup
      ? await supabase.auth.resend({ type: 'signup', email: email! })
      : isEmail
        ? await supabase.auth.signInWithOtp({ email: email!, options: { shouldCreateUser: true } })
        : await supabase.auth.signInWithOtp({ phone: phone!, options: { channel: 'sms', shouldCreateUser: true } });
    setResending(false);
    const wait = err ? retryAfterSeconds(err) : null;
    if (err && wait == null) {
      setError(toArabicError(err, 'تعذر إعادة الإرسال.'));
      return;
    }
    setRemaining(wait ?? env.otpResendSeconds);
    setCode('');
    setInfo(wait ? `انتظر ${wait} ثانية قبل طلب رمز جديد.` : 'أرسلنا رمزًا جديدًا.');
  };

  const changeNumber = () => {
    attempt.current += 1;
    router.back();
  };

  const mm = String(Math.floor(remaining / 60));
  const ss = String(remaining % 60).padStart(2, '0');

  return (
    <Screen back title={isSignup ? 'تأكيد البريد' : 'رمز التحقق'}>
      <View style={{ gap: space.sm }}>
        <AppText variant="display">أدخل الرمز</AppText>
        <AppText variant="body" tone="muted">
          {isSignup ? 'أرسلنا رمز تأكيد الحساب إلى بريدك:' : isEmail ? 'أرسلنا رمز التحقق إلى بريدك:' : `أرسلنا رمزًا من ${length} أرقام إلى`}
        </AppText>
        <LtrText variant="heading" color={c.primary}>
          {isEmail ? email! : formatPhoneForDisplay(phone!)}
        </LtrText>
      </View>

      {isEmail ? (
        <Field
          label="رمز التحقق"
          value={code}
          onChangeText={(t) => {
            setCode(t.replace(/[^0-9٠-٩]/g, '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).slice(0, 10));
            if (error) setError(null);
          }}
          placeholder="••••••"
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={10}
          ltr
          autoFocus
          editable={!verifying}
          onSubmitEditing={() => verify(code)}
          style={{ fontSize: 26, letterSpacing: 8, textAlign: 'center' }}
        />
      ) : (
        <OtpInput length={length} value={code} onChange={setCode} error={!!error} disabled={verifying} />
      )}

      {error ? <Notice tone="danger" icon="alert-circle-outline">{error}</Notice> : null}
      {info ? <Notice tone="info">{info}</Notice> : null}

      <Button title="تأكيد الرمز" onPress={() => verify(code)} loading={verifying} disabled={!codeReady(code)} />

      <View style={{ gap: space.sm }}>
        <Button
          title={remaining > 0 ? `إعادة إرسال الرمز بعد ${mm}:${ss}` : 'إعادة إرسال الرمز'}
          variant="outline"
          size="md"
          onPress={resend}
          loading={resending}
          disabled={remaining > 0 || verifying}
        />
        <Button title={isEmail ? 'تغيير البريد' : 'تغيير رقم الهاتف'} variant="ghost" size="md" onPress={changeNumber} disabled={verifying} />
      </View>

      <AppText variant="caption" tone="faint" align="center">
        لا تشارك الرمز مع أي شخص، حتى لو قال إنه من المكتب.
      </AppText>
    </Screen>
  );
}
