import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { normalizePhone, retryAfterSeconds, toArabicError, formatPhoneForDisplay, type CountryCode } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText, LtrText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { CountryPicker } from '@/components/CountryPicker';
import { CheckRow, Segmented } from '@/components/Chip';
import { Sheet } from '@/components/Sheet';
import { Notice } from '@/components/Misc';
import { Loading } from '@/components/States';
import { supabase } from '@/lib/supabase';
import { useStoreSettings } from '@/lib/api';
import { finishAuth, MIN_PASSWORD, safeRedirect } from '@/lib/authFlow';
import { useColors } from '@/theme/theme';
import { space } from '@/theme/tokens';

type Method = 'phone' | 'email';
type EmailMode = 'signin' | 'signup';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * الدخول وإنشاء الحساب: برمز SMS على الهاتف، أو بالبريد الإلكتروني وكلمة المرور.
 * الطرق المتاحة يحددها المكتب من لوحة الإدارة (الإعدادات > طرق دخول الزبائن).
 */
export default function LoginScreen() {
  const params = useLocalSearchParams<{ redirect?: string }>();
  const redirect = safeRedirect(params.redirect);
  const settings = useStoreSettings();
  const phoneOn = settings.data?.phone_login_enabled ?? true;
  const emailOn = settings.data?.email_login_enabled ?? false;
  const [method, setMethod] = useState<Method>('phone');

  // إذا أوقف المكتب طريقة، ننتقل للمتاحة تلقائيًا
  useEffect(() => {
    if (method === 'phone' && !phoneOn && emailOn) setMethod('email');
    if (method === 'email' && !emailOn && phoneOn) setMethod('phone');
  }, [phoneOn, emailOn, method]);

  if (settings.isLoading) {
    return (
      <Screen back title="تسجيل الدخول / إنشاء حساب">
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen back title="تسجيل الدخول / إنشاء حساب">
      {phoneOn && emailOn ? (
        <Segmented<Method>
          value={method}
          onChange={setMethod}
          options={[
            { value: 'phone', label: 'رقم الهاتف' },
            { value: 'email', label: 'البريد الإلكتروني' },
          ]}
        />
      ) : null}
      {method === 'email' ? <EmailForm key="email" redirect={redirect} /> : <PhoneForm key="phone" redirect={redirect} />}
    </Screen>
  );
}

/** بعد الدخول: إكمال الاسم أولًا إن لزم، وإلا الرجوع حيث بدأ الزبون */
async function afterSignIn(userId: string, redirect: string | undefined, acceptedTerms: boolean) {
  const { data: profile } = await supabase.from('profiles').select('is_complete').eq('id', userId).maybeSingle();
  if (!profile?.is_complete) {
    router.push({
      pathname: '/auth/complete-profile',
      params: { depth: '2', ...(acceptedTerms ? { accepted: '1' } : {}), ...(redirect ? { redirect } : {}) },
    });
  } else {
    finishAuth(1, redirect);
  }
}

function TermsLinks() {
  return (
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
  );
}

function EmailForm({ redirect }: { redirect?: string }) {
  const [mode, setMode] = useState<EmailMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [show, setShow] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isSignup = mode === 'signup';

  const switchMode = (m: EmailMode) => {
    setMode(m);
    setError(null);
    setPassword('');
    setPassword2('');
  };

  const clean = () => email.trim().toLowerCase();

  const validate = (): string | null => {
    const v = clean();
    if (!v) return 'اكتب بريدك الإلكتروني.';
    if (!EMAIL_RE.test(v)) return 'البريد الإلكتروني غير صحيح. مثال: name@gmail.com';
    if (!password) return 'اكتب كلمة المرور.';
    if (isSignup) {
      if (password.length < MIN_PASSWORD) return `كلمة المرور ${MIN_PASSWORD} أحرف على الأقل.`;
      if (!/[0-9]/.test(password) || !/[^0-9\s]/.test(password)) return 'اجعل كلمة المرور تجمع حروفًا وأرقامًا.';
      if (password !== password2) return 'كلمتا المرور غير متطابقتين.';
      if (!accepted) return 'وافق على الشروط وسياسة الخصوصية لإنشاء الحساب.';
    }
    return null;
  };

  const goVerify = (v: string, wait?: number | null) =>
    router.push({
      pathname: '/auth/verify',
      params: { email: v, mode: 'signup', sentAt: String(Date.now()), accepted: '1', ...(wait ? { wait: String(wait) } : {}), ...(redirect ? { redirect } : {}) },
    });

  const submit = async () => {
    if (busy) return;
    const problem = validate();
    if (problem) return setError(problem);
    const v = clean();
    setBusy(true);
    setError(null);

    if (!isSignup) {
      const { data, error: err } = await supabase.auth.signInWithPassword({ email: v, password });
      if (err) {
        setBusy(false);
        if (err.code === 'email_not_confirmed' || /email not confirmed/i.test(err.message)) {
          // حساب أُنشئ ولم يُؤكَّد: نرسل رمز التأكيد من جديد وننتقل لإدخاله
          const { error: rErr } = await supabase.auth.resend({ type: 'signup', email: v });
          goVerify(v, rErr ? retryAfterSeconds(rErr) : null);
          return;
        }
        setError(toArabicError(err, 'تعذر تسجيل الدخول. حاول بعد قليل.'));
        return;
      }
      await afterSignIn(data.user.id, redirect, false);
      setBusy(false);
      return;
    }

    const { data, error: err } = await supabase.auth.signUp({ email: v, password });
    if (err) {
      setBusy(false);
      setError(toArabicError(err, 'تعذر إنشاء الحساب. حاول بعد قليل.'));
      return;
    }
    // عند تفعيل تأكيد البريد يعيد Supabase مستخدمًا بلا هويات إذا كان البريد مسجلًا مسبقًا
    if (data.user && (data.user.identities?.length ?? 0) === 0) {
      setBusy(false);
      setError('هذا البريد مسجّل مسبقًا. سجّل الدخول بكلمة المرور.');
      setMode('signin');
      setPassword('');
      setPassword2('');
      return;
    }
    if (data.session) {
      await afterSignIn(data.session.user.id, redirect, true);
      setBusy(false);
      return;
    }
    // تأكيد البريد مفعّل في Supabase: ننتظر رمز التأكيد
    setBusy(false);
    goVerify(v);
  };

  return (
    <>
      <Segmented<EmailMode>
        value={mode}
        onChange={switchMode}
        options={[
          { value: 'signin', label: 'لدي حساب' },
          { value: 'signup', label: 'حساب جديد' },
        ]}
      />

      <View style={{ gap: space.sm }}>
        <AppText variant="display">{isSignup ? 'أنشئ حسابك' : 'سجّل دخولك'}</AppText>
        <AppText variant="body" tone="muted">
          {isSignup ? 'بريدك الإلكتروني وكلمة مرور تختارها.' : 'ادخل ببريدك الإلكتروني وكلمة المرور.'}
        </AppText>
      </View>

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
        returnKeyType="next"
        style={{ fontSize: 17 }}
      />

      <Field
        label="كلمة المرور"
        hint={isSignup ? `${MIN_PASSWORD} أحرف على الأقل، حروف وأرقام.` : undefined}
        value={password}
        onChangeText={(t) => {
          setPassword(t);
          if (error) setError(null);
        }}
        secureTextEntry={!show}
        textContentType={isSignup ? 'newPassword' : 'password'}
        autoComplete={isSignup ? 'new-password' : 'current-password'}
        autoCapitalize="none"
        autoCorrect={false}
        ltr
        returnKeyType={isSignup ? 'next' : 'done'}
        onSubmitEditing={isSignup ? undefined : submit}
        style={{ fontSize: 17 }}
      />

      {isSignup ? (
        <Field
          label="تأكيد كلمة المرور"
          value={password2}
          onChangeText={(t) => {
            setPassword2(t);
            if (error) setError(null);
          }}
          secureTextEntry={!show}
          textContentType="newPassword"
          autoComplete="new-password"
          autoCapitalize="none"
          autoCorrect={false}
          ltr
          style={{ fontSize: 17 }}
        />
      ) : null}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Pressable onPress={() => setShow((s) => !s)} hitSlop={8} accessibilityRole="button">
          <AppText variant="label" tone="muted">
            {show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
          </AppText>
        </Pressable>
        {!isSignup ? (
          <Pressable
            onPress={() => router.push({ pathname: '/auth/reset', params: { ...(clean() ? { email: clean() } : {}), ...(redirect ? { redirect } : {}) } })}
            hitSlop={8}
            accessibilityRole="link"
          >
            <AppText variant="label" tone="primary">
              نسيت كلمة المرور؟
            </AppText>
          </Pressable>
        ) : null}
      </View>

      {isSignup ? (
        <View>
          <CheckRow label="أوافق على الشروط والأحكام وسياسة الخصوصية" checked={accepted} onToggle={() => setAccepted((v) => !v)} />
          <TermsLinks />
        </View>
      ) : null}

      {error ? <Notice tone="danger" icon="alert-circle-outline">{error}</Notice> : null}

      <Button
        title={isSignup ? 'إنشاء الحساب' : 'تسجيل الدخول'}
        onPress={submit}
        loading={busy}
        disabled={!email.trim() || !password || (isSignup && (!password2 || !accepted))}
        icon={isSignup ? 'person-add-outline' : 'log-in-outline'}
      />
    </>
  );
}

function PhoneForm({ redirect }: { redirect?: string }) {
  const c = useColors();
  const [country, setCountry] = useState<CountryCode>('IQ');
  const [raw, setRaw] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null); // الرقم بصيغة E.164 بانتظار التأكيد
  const [sending, setSending] = useState(false);

  const review = () => {
    const r = normalizePhone(raw, country);
    if (!r.ok) {
      setError(
        r.error === 'EMPTY'
          ? 'اكتب رقم هاتفك.'
          : r.error === 'NOT_MOBILE'
            ? 'هذا ليس رقم موبايل. اكتب رقمًا يستقبل الرسائل.'
            : 'رقم الهاتف غير صحيح. مثال: 0770 123 4567',
      );
      return;
    }
    setError(null);
    setPending(r.e164);
  };

  const send = async () => {
    if (!pending || sending) return;
    setSending(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithOtp({ phone: pending, options: { channel: 'sms', shouldCreateUser: true } });
    setSending(false);
    const wait = err ? retryAfterSeconds(err) : null;
    if (err && wait == null) {
      setError(toArabicError(err, 'تعذر إرسال الرمز. حاول بعد قليل.'));
      return;
    }
    // إذا طُلب رمز قبل قليل ننتقل لشاشة الرمز مع الانتظار المتبقي
    router.push({
      pathname: '/auth/verify',
      params: { phone: pending, sentAt: String(Date.now()), ...(wait ? { wait: String(wait) } : {}), ...(redirect ? { redirect } : {}) },
    });
  };

  return (
    <>
      <View style={{ gap: space.sm }}>
        <AppText variant="display">رقم هاتفك</AppText>
        <AppText variant="body" tone="muted">
          نرسل لك رمز تحقق برسالة SMS. لا تحتاج كلمة سر.
        </AppText>
      </View>

      {!pending ? (
        <>
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', direction: 'ltr' }}>
            <CountryPicker value={country} onChange={setCountry} />
            <View style={{ flex: 1 }}>
              <Field
                label=""
                accessibilityLabel="رقم الهاتف"
                value={raw}
                onChangeText={(t) => {
                  setRaw(t);
                  if (error) setError(null);
                }}
                placeholder={country === 'IQ' ? '0770 123 4567' : ''}
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
                autoComplete="tel"
                ltr
                autoFocus
                returnKeyType="next"
                onSubmitEditing={review}
                error={error}
                style={{ fontSize: 18, letterSpacing: 0.5 }}
              />
            </View>
          </View>
          <Button title="متابعة" onPress={review} disabled={!raw.trim()} />
        </>
      ) : (
        <Sheet style={{ gap: space.md }}>
          <AppText variant="body" tone="muted">
            سنرسل رمز التحقق إلى:
          </AppText>
          <LtrText variant="display" color={c.primary}>
            {formatPhoneForDisplay(pending)}
          </LtrText>
          <AppText variant="caption" tone="muted">
            تأكد أن الرقم صحيح ويستقبل الرسائل.
          </AppText>
          {error ? <Notice tone="danger" icon="alert-circle-outline">{error}</Notice> : null}
          <Button title="إرسال رمز التحقق" onPress={send} loading={sending} icon="chatbox-ellipses-outline" />
          <Button title="تعديل الرقم" variant="ghost" size="md" onPress={() => setPending(null)} disabled={sending} />
        </Sheet>
      )}
    </>
  );
}
