import { Platform } from 'react-native';

/**
 * نسخة الموقع: الصفحة بالعربية ومن اليمين لليسار، وعلى الشاشات العريضة تظهر الواجهة
 * بعرض الجوال في الوسط (نفس شكل التطبيق) بدل أن تتمدد على كامل الشاشة.
 */
export function setupWebShell() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const html = document.documentElement;
  html.lang = 'ar';
  html.dir = 'rtl';
  if (!document.title) document.title = 'منصة مكتب ريتاج';
  if (document.getElementById('retaj-shell')) return;
  const css = document.createElement('style');
  css.id = 'retaj-shell';
  css.textContent = `
    html, body { background: #0A1716; height: 100%; }
    body { margin: 0; overscroll-behavior-y: none; }
    #root { display: flex; flex-direction: column; min-height: 100%; }
    @media (min-width: 560px) {
      #root { max-width: 480px; margin: 0 auto; box-shadow: 0 0 0 1px rgba(255,255,255,.06), 0 24px 60px rgba(0,0,0,.45); }
    }
  `;
  document.head.appendChild(css);
}
