import { OTP_DEFAULTS } from '@retaj/shared';

export const env = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabaseKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
  otpLength: Number(process.env.EXPO_PUBLIC_OTP_LENGTH ?? OTP_DEFAULTS.length) || OTP_DEFAULTS.length,
  otpResendSeconds:
    Number(process.env.EXPO_PUBLIC_OTP_RESEND_SECONDS ?? OTP_DEFAULTS.resendSeconds) || OTP_DEFAULTS.resendSeconds,
};

export const isConfigured =
  /^https:\/\/.+/.test(env.supabaseUrl) && env.supabaseKey.length > 20 && !env.supabaseUrl.includes('YOUR-PROJECT');
