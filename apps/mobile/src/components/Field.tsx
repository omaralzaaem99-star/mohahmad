import { forwardRef, useState, type ComponentRef } from 'react';
import { Platform, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { AppText } from './AppText';
import { useColors } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

interface Props extends TextInputProps {
  label: string;
  hint?: string;
  error?: string | null;
  ltr?: boolean;
  optional?: boolean;
}

export const Field = forwardRef<ComponentRef<typeof TextInput>, Props>(function Field({ label, hint, error, ltr, optional, style, multiline, onFocus, onBlur, ...rest }, ref) {
  const c = useColors();
  const [focused, setFocused] = useState(false);
  const web = Platform.OS === 'web';
  return (
    <View style={{ gap: 6 }}>
      <AppText variant="label">
        {label}
        {optional ? <AppText variant="caption" tone="faint">{'  (اختياري)'}</AppText> : null}
      </AppText>
      <TextInput
        ref={ref}
        placeholderTextColor={c.faint}
        accessibilityLabel={label}
        multiline={multiline}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        {...rest}
        style={[
          styles.input,
          {
            borderColor: error ? c.danger : focused ? c.primary : c.rule,
            backgroundColor: focused ? c.sheet : c.raised,
            color: c.inkText,
            // في RTL يتبادل left/right (doLeftAndRightSwapInRTL): left = بداية السطر العربي؛ الويب يحتاج الاتجاه صراحة
            textAlign: ltr ? (web ? 'left' : 'right') : web ? 'right' : 'left',
            writingDirection: ltr ? 'ltr' : 'rtl',
            minHeight: multiline ? 96 : 52,
            textAlignVertical: multiline ? 'top' : 'center',
          },
          style,
        ]}
      />
      {error ? (
        <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="muted">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  input: {
    borderWidth: 1.5,
    borderRadius: radius.control,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: fonts.regular,
    fontSize: 16,
  },
});
