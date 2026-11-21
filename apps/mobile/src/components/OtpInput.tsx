import { forwardRef, useImperativeHandle, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { toAsciiDigits } from '@retaj/shared';
import { AppText } from './AppText';
import { useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

export interface OtpInputHandle {
  focus: () => void;
  clear: () => void;
}

/**
 * حقل واحد مخفي يدعم اللصق والتعبئة التلقائية من الرسالة:
 * iOS: textContentType="oneTimeCode" — Android: autoComplete="sms-otp".
 * المربعات للعرض فقط، والترتيب LTR لأن الرمز أرقام.
 */
export const OtpInput = forwardRef<OtpInputHandle, { length: number; value: string; onChange: (v: string) => void; error?: boolean; disabled?: boolean }>(
  function OtpInput({ length, value, onChange, error, disabled }, ref) {
    const c = useColors();
    const input = useRef<ComponentRef<typeof TextInput>>(null);
    const [focused, setFocused] = useState(false);
    useImperativeHandle(ref, () => ({ focus: () => input.current?.focus(), clear: () => onChange('') }));

    return (
      <Pressable onPress={() => input.current?.focus()} accessibilityLabel="رمز التحقق" style={{ direction: 'ltr' }}>
        <View style={styles.row}>
          {Array.from({ length }).map((_, i) => {
            const ch = value[i] ?? '';
            const active = focused && i === Math.min(value.length, length - 1);
            return (
              <View
                key={i}
                style={[
                  styles.box,
                  {
                    borderColor: error ? c.danger : active ? c.primary : ch ? c.ruleStrong : c.rule,
                    backgroundColor: c.raised,
                    borderWidth: active ? 2 : 1.5,
                  },
                ]}
              >
                <AppText align="center" style={{ fontFamily: fonts.displayMedium, fontSize: 24, lineHeight: 32, writingDirection: 'ltr' }}>
                  {ch}
                </AppText>
              </View>
            );
          })}
        </View>
        <TextInput
          ref={input}
          value={value}
          editable={!disabled}
          onChangeText={(t) => onChange(toAsciiDigits(t).replace(/\D/g, '').slice(0, length))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          importantForAutofill="yes"
          maxLength={length}
          autoFocus
          caretHidden
          accessibilityLabel={`رمز التحقق من ${length} أرقام`}
          style={styles.hidden}
        />
      </Pressable>
    );
  },
);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  box: { width: 48, height: 58, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  hidden: { position: 'absolute', opacity: 0.011, width: '100%', height: '100%', color: 'transparent' },
});
