// يجمع نسخة الويب المُصدَّرة من Expo وملف APK الموقّع ويتحقق من بصمتهما قبل النشر.
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const SOURCE = 'https://sb-779bf0wjd2da.vercel.run';
const WEB = { path: '/web.tgz', sha256: '0c30c448c714edf4161da8715150a5d41675b3379da053b623677b38500b1c5d' };
const APK = { path: '/retaj-1.4.1.apk', sha256: 'bc6cfea7a751a4d5ac33cbe67d3496342ea127203d7580f31110b74d884017ba' };

async function download({ path, sha256 }) {
  const res = await fetch(SOURCE + path);
  if (!res.ok) throw new Error(`download failed ${path}: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const got = createHash('sha256').update(buf).digest('hex');
  if (got !== sha256) throw new Error(`checksum mismatch ${path}: ${got}`);
  console.log(`ok ${path} ${buf.length} bytes`);
  return buf;
}

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/downloads', { recursive: true });
writeFileSync('/tmp/web.tgz', await download(WEB));
execFileSync('tar', ['-xzf', '/tmp/web.tgz', '-C', 'dist'], { stdio: 'inherit' });
writeFileSync('dist/downloads/retaj-latest.apk', await download(APK));
console.log('web build ready');
