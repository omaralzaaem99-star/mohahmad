import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { retryAfterSeconds, toArabicError } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText, LtrText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Notice } from '@/components/Misc';
import { supabase } from '@/lib/supabase';
import { env } from '@/lib/env';
import { finishAuth, MIN_PASSWORD, safeRedirect } from '@/lib/authFlow';
import { useColors } from '@/theme/theme';
import { space } from '@/theme/tokens';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const toLatinDigits = (t: string) =>
  t
    .replace(/[^0-9٠-٩]/g, '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .slice(0, 10);

/**
 * نسيت كلمة المرور: رمز يصل على البريد (قالب Reset Password في Supabase يحوي {{ .Token }})،
 * ثم كلمة مرور جديدة. التحقق من الرمز وإصدار الجلسة يتمان في Supabase Auth.
 */
export default function ResetPasswordScreen() {
  const c = useColors();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ email?: string; redirect?: string }>();
  const redirect = safeRedirect(params.redirect);

  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(params.email ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    if (remaining <= 0) return;
    const t = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(t);
  }, [remaining > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const target = email.trim().toLowerCase();

  const sendCode = async () => {
    if (busy || remaining > 0) return;
    if (!EMAIL_RE.test(target)) return setError('البريد الإلكتروني غير صحيح. مثال: name@gmail.com');
    setBusy(true);
    setError(null);
    setInfo(null);
    const { error: err } = await supabase.auth.resetPasswordForEmail(target);
    setBusy(false);
    const wait = err ? retryAfterSeconds(err) : null;
    if (err && wait == null) {
      setError(toArabicError(err, 'تعذر إرسال الرمز. حاول بعد قليل.'));
      return;
    }
    setRemaining(wait ?? env.otpResendSeconds);
    setStep('code');
    setInfo(wait ? `انتظر ${wait} ثانية قبل طلب رمز جديد.` : 'إذا كان البريد مسجّلًا لدينا سيصلك رمز خلال دقيقة. شوف أيضًا مجلد «الرسائل غير المرغوبة».');
  };

  const save = async () => {
    if (busy) return;
    if (code.length < 6) return setError('اكتب الرمز الذي وصلك على البريد.');
    if (password.length < MIN_PASSWORD) return setError(`كلمة المرور ${MIN_PASSWORD} أحرف على الأقل.`);
    if (!/[0-9]/.test(password) || !/[^0-9\s]/.test(password)) return setError('اجعل كلمة المرور تجمع حروفًا وأرقامًا.');
    if (password !== password2) return setError('كلمتا المرور غير متطابقتين.');
    setBusy(true);
    setError(null);
    setInfo(null);
    const { data, error: err } = await supabase.auth.verifyOtp({ email: target, token: code, type: 'recovery' });
    if (err || !data.session) {
      setBusy(false);
      setCode('');
      setError(toArabicError(err, 'الرمز غير صحيح.'));
      return;
    }
    const { error: upErr } = await supabase.auth.updateUser({ password });
    if (upErr) {
      setBusy(false);
      setError(toArabicError(upErr, 'تعذر حفظ كلمة المرور. حاول مرة أخرى.'));
      return;
    }
    const { data: profile } = await supabase.from('profiles').select('is_complete').eq('id', data.session.user.id).maybeSingle();
    await qc.invalidateQueries({ queryKey: ['profile'] });
    setBusy(false);
    if (!profile?.is_complete) {
      router.replace({ pathname: '/auth/complete-profile', params: { depth: '2', ...(redirect ? { redirect } : {}) } });
    } else {
      finishAuth(2, redirect);
    }
  };

  const mm = String(Math.floor(remaining / 60));
  const ss = String(remaining % 60).padStart(2, '0');

  return (
    <Screen back title="نسيت كلمة المرور">
      <View style={{ gap: space.sm }}>
        <AppText variant="display">{step === 'email' ? 'استرجاع الحساب' : 'كلمة مرور جديدة'}</AppText>
        <AppText variant="body" tone="muted">
          {step === 'email' ? 'اكتب بريد حسابك ونرسل لك رمزًا لتعيين كلمة مرور جديدة.' : 'اكتب الرمز الذي وصلك على:'}
        </AppText>
        {step === 'code' ? (
          <LtrText variant="heading" color={c.primary}>
            {target}
          </LtrText>
        ) : null}
      </View>

      {step === 'email' ? (
        <Field
          label="البريد الإلكتروني"
          value={email}
          onChangeText={(t) => {
            setEmail(t);
            if (error) setError(null);
          }}
          placeholder="name@gmail.com"
          keyboardType="email-address"
          textContentType="emailAddress"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect={false}
          ltr
          autoFocus
          onSubmitEditing={sendCode}
          style={{ fontSize: 17 }}
        />
      ) : (
        <>
          <Field
            label="رمز التحقق"
            value={code}
            onChangeText={(t) => {
              setCode(toLatinDigits(t));
              if (error) setError(null);
            }}
            placeholder="••••••"
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            maxLength={10}
            ltr
            autoFocus
            style={{ fontSize: 24, letterSpacing: 8, textAlign: 'center' }}
          />
          <Field
            label="كلمة المرور الجديدة"
            hint={`${MIN_PASSWORD} أحرف على الأقل، حروف وأرقام.`}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!show}
            textContentType="newPassword"
            autoComplete="new-password"
            autoCapitalize="none"
            autoCorrect={false}
            ltr
          />
          <Field
            label="تأكيد كلمة المرور"
            value={password2}
            onChangeText={setPassword2}
            secureTextEntry={!show}
            textContentType="newPassword"
            autoComplete="new-password"
            autoCapitalize="none"
            autoCorrect={false}
            ltr
          />
          <Pressable onPress={() => setShow((s) => !s)} hitSlop={8} accessibilityRole="button">
            <AppText variant="label" tone="muted">
              {show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
            </AppText>
          </Pressable>
        </>
      )}

      {error ? <Notice tone="danger" icon="alert-circle-outline">{error}</Notice> : null}
      {info ? <Notice tone="info">{info}</Notice> : null}

      {step === 'email' ? (
        <Button title="إرسال الرمز" onPress={sendCode} loading={busy} disabled={!email.trim()} icon="mail-outline" />
      ) : (
        <>
          <Button title="حفظ كلمة المرور والدخول" onPress={save} loading={busy} disabled={code.length < 6 || !password || !password2} />
          <Button
            title={remaining > 0 ? `إعادة إرسال الرمز بعد ${mm}:${ss}` : 'إعادة إرسال الرمز'}
            variant="outline"
            size="md"
            onPress={sendCode}
            disabled={remaining > 0 || busy}
          />
          <Button
            title="تغيير البريد"
            variant="ghost"
            size="md"
            onPress={() => {
              setStep('email');
              setCode('');
              setError(null);
              setInfo(null);
            }}
            disabled={busy}
          />
        </>
      )}
    </Screen>
  );
}
