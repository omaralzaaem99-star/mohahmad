import { Platform, Text, type TextProps, type TextStyle } from 'react-native';
import { type, type TypeVariant } from '@/theme/tokens';
import { useColors } from '@/theme/theme';

export interface AppTextProps extends TextProps {
  variant?: TypeVariant;
  color?: string;
  align?: 'start' | 'center' | 'end';
  tone?: 'default' | 'muted' | 'faint' | 'primary' | 'accent' | 'danger' | 'success' | 'inverse';
}

/**
 * كل نص يمر من هنا: textAlign 'left' يعمل كبداية السطر في RTL حسب توثيق Expo،
 * والقيمة الافتراضية غير المضبوطة تحاذي لليسار فعليًا حتى في العربية.
 */
export function AppText({ variant = 'body', color, align = 'start', tone = 'default', style, ...rest }: AppTextProps) {
  const c = useColors();
  const toneColor = {
    default: c.inkText,
    muted: c.muted,
    faint: c.faint,
    primary: c.primary,
    accent: c.accent,
    danger: c.danger,
    success: c.success,
    inverse: c.white,
  }[tone];
  // على الهاتف يقلب RTL «left» إلى بداية السطر (اليمين)؛ في معاينة الويب نكتب الاتجاه صراحة
  const start = Platform.OS === 'web' ? 'right' : 'left';
  const end = Platform.OS === 'web' ? 'left' : 'right';
  const textAlign: TextStyle['textAlign'] = align === 'center' ? 'center' : align === 'end' ? end : start;
  return (
    <Text
      maxFontSizeMultiplier={1.4}
      {...rest}
      style={[type[variant], { color: color ?? toneColor, textAlign, writingDirection: 'rtl' }, style]}
    />
  );
}

/** رقم هاتف أو رقم طلب: يبقى LTR داخل الواجهة العربية */
export function LtrText({ children, style, ...rest }: AppTextProps & { children: string }) {
  return (
    <AppText {...rest} style={[{ writingDirection: 'ltr' }, style]}>
      {`⁦${children}⁩`}
    </AppText>
  );
}
