// علامات المطبعة: علامات القص في زوايا الورقة، وشريط ألوان البروفة.
import { View } from 'react-native';
import { useColors } from '@/theme/theme';

/** علامات قص صغيرة في الزوايا الأربع — للبطاقات التي تمثل ورقة مطبوعة */
export function CropMarks({ color, inset = 8, size = 10 }: { color?: string; inset?: number; size?: number }) {
  const c = useColors();
  const col = color ?? c.ruleStrong;
  const mark = (pos: object, h: boolean) => (
    <View pointerEvents="none" style={[{ position: 'absolute', backgroundColor: col }, h ? { width: size, height: 1 } : { width: 1, height: size }, pos]} />
  );
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {mark({ top: inset, start: inset }, true)}
      {mark({ top: inset, start: inset }, false)}
      {mark({ top: inset, end: inset }, true)}
      {mark({ top: inset, end: inset }, false)}
      {mark({ bottom: inset, start: inset }, true)}
      {mark({ bottom: inset, start: inset }, false)}
      {mark({ bottom: inset, end: inset }, true)}
      {mark({ bottom: inset, end: inset }, false)}
    </View>
  );
}

/** شريط ألوان البروفة (سماوي، أرجواني، أصفر، أسود) كما يُطبع على حافة الورق */
export function ColorBar({ size = 7, gap = 3 }: { size?: number; gap?: number }) {
  const c = useColors();
  const swatches = [c.cyan, c.magenta, c.yellow, c.inkText];
  return (
    <View style={{ flexDirection: 'row', gap }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {swatches.map((s) => (
        <View key={s} style={{ width: size, height: size, backgroundColor: s, borderWidth: s === c.inkText ? 1 : 0, borderColor: c.pressMuted }} />
      ))}
    </View>
  );
}
