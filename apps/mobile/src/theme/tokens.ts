// =====================================================================
// نظام تصميم ريتاج: تطبيق هاتف فاتح ومرتب — خلفية رمادية هادئة، أسطح بيضاء
// بزوايا دائرية وظل ناعم، تيل الشعار للأفعال الأساسية، وذهب الشعار لـ Pro والتنبيه.
// الألوان الأساسية قابلة للاستبدال من لوحة الإدارة (primary_color / accent_color)
// =====================================================================

export const palette = {
  ink: '#0B7A6C', //       تيل الشعار (5.2:1 على الأبيض)
  inkDeep: '#075C52',
  inkText: '#15191C', //   النص الرئيسي
  gold: '#E8B923', //      ذهب الشعار — تعبئة فقط (أزرار، شارات)
  goldSoft: '#FCF3D6',
  paper: '#F4F6F7', //     خلفية الشاشة
  sheet: '#FFFFFF', //     الأسطح والبطاقات
  raised: '#F0F2F4', //    الحقول والعناصر المضغوطة
  rule: '#E7EAED', //      الفواصل
  ruleStrong: '#D3D8DC',
  muted: '#5E6A72', //     نص ثانوي (5.1:1)
  faint: '#646F77', //     تلميحات (4.6:1)
  success: '#16784A',
  successSoft: '#E4F4EB',
  danger: '#B4312B',
  dangerSoft: '#FCE9E7',
  info: '#2457B8',
  infoSoft: '#E8EFFB',
  white: '#FFFFFF',
  /** سطح داكن نادر (صور البانر وعارض الملفات) */
  press: '#14201E',
  pressRaised: '#1E2D2A',
  pressText: '#F2F5F3',
  pressMuted: '#A3B3AF',
  print: '#FFFFFF',
  printInk: '#15191C',
  cyan: '#0096C7',
  magenta: '#C8156B',
  yellow: '#F2C200',
} as const;

// Tajawal: خط عربي هندسي واضح بأوزان متعددة — نفس الخط في التطبيق ولوحة التحكم
export const fonts = {
  display: 'Tajawal_800ExtraBold',
  displayMedium: 'Tajawal_700Bold',
  regular: 'Tajawal_400Regular',
  medium: 'Tajawal_500Medium',
  semibold: 'Tajawal_700Bold',
  bold: 'Tajawal_800ExtraBold',
} as const;

// سلّم الخط: نسبة 1.25 تقريبًا، وارتفاع سطر سخي لأن Tajawal طويل الصواعد
export const type = {
  hero: { fontFamily: fonts.display, fontSize: 28, lineHeight: 40 },
  display: { fontFamily: fonts.display, fontSize: 22, lineHeight: 32 },
  title: { fontFamily: fonts.bold, fontSize: 19, lineHeight: 28 },
  heading: { fontFamily: fonts.semibold, fontSize: 16.5, lineHeight: 26 },
  body: { fontFamily: fonts.regular, fontSize: 15.5, lineHeight: 25 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 15.5, lineHeight: 25 },
  caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 20 },
  label: { fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 21 },
  number: { fontFamily: fonts.displayMedium, fontSize: 16.5, lineHeight: 25 },
} as const;
export type TypeVariant = keyof typeof type;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

// زوايا التطبيق: البطاقات 16، الأزرار والحقول 14، الشارات دائرية
export const radius = { sheet: 16, control: 14, pill: 999, tile: 16 } as const;

/** ظل ناعم للأسطح البيضاء فوق الخلفية الرمادية */
export const paperShadow = {
  shadowColor: '#0F1A1F',
  shadowOpacity: 0.06,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 3 },
  elevation: 2,
} as const;

export const hairline = 1;

export type ThemeColors = {
  primary: string;
  primaryDeep: string;
  primarySoft: string;
  onPrimary: string;
  /** لون الذهب للنص والأيقونات والحدود — داكن بما يكفي ليقرأ على الورق */
  accent: string;
  /** ذهب التعبئة الزاهي (أزرار، شارات، تظليل) */
  accentFill: string;
  accentSoft: string;
  /** لون النص فوق accentFill */
  onAccent: string;
  attention: string;
} & typeof palette;

export function buildColors(primary?: string | null, accent?: string | null): ThemeColors {
  // الألوان المخزنة قد تكون من النسخة الداكنة القديمة (فاتحة): نغمّقها حتى تقرأ على الورق
  const p = legibleOnLight(isHex(primary) ? primary! : palette.ink);
  const fill = isHex(accent) ? accent! : palette.gold;
  const a = legibleOnLight(fill);
  return {
    ...palette,
    primary: p,
    primaryDeep: shade(p, -0.25),
    primarySoft: mix(p, '#FFFFFF', 0.9),
    onPrimary: readableOn(p),
    accent: a,
    accentFill: fill,
    accentSoft: mix(fill, '#FFFFFF', 0.8),
    onAccent: readableOn(fill),
    attention: a,
  };
}

function isHex(v?: string | null) {
  return !!v && /^#[0-9A-Fa-f]{6}$/.test(v);
}

function toRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
}
function toHex(r: number, g: number, b: number) {
  return '#' + [r, g, b].map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
}
export function mix(a: string, b: string, t: number) {
  const [r1, g1, b1] = toRgb(a);
  const [r2, g2, b2] = toRgb(b);
  return toHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}
export function shade(hex: string, amount: number) {
  return amount < 0 ? mix(hex, '#000000', -amount) : mix(hex, '#FFFFFF', amount);
}

function luminance(hex: string) {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = toRgb(hex);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** نص داكن أو فاتح فوق لون معيّن — أيهما أوضح */
export function readableOn(bg: string) {
  return contrast(bg, '#04211D') >= contrast(bg, '#FFFFFF') ? '#04211D' : '#FFFFFF';
}

/** يحافظ على درجة اللون (Hue) ويضبط التشبع والإضاءة — لتوحيد ألوان الأقسام مهما كانت مخزنة */
export function vividOnDark(hex: string, saturation = 0.58, lightness = 0.64) {
  const [r, g, b] = toRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  h = (h * 60 + 360) % 360;
  const c = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lightness - c / 2;
  const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return toHex((r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255);
}

/** لون أيقونة القسم على الخلفية الفاتحة: نفس درجة لون القسم بإضاءة أقل */
export function inkOnPaper(hex: string) {
  return legibleOnLight(vividOnDark(hex, 0.6, 0.36));
}

/** يغمّق اللون تدريجيًا حتى يصل تباينه مع خلفية الشاشة إلى 4.5:1 على الأقل */
export function legibleOnLight(hex: string) {
  let out = hex;
  for (let i = 1; i <= 12 && contrast(out, palette.paper) < 4.5; i++) out = mix(hex, '#000000', i * 0.07);
  return out;
}
