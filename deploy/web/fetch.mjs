// يجمع نسخة الويب المُصدَّرة من Expo وملف APK الموقّع ويتحقق من بصمتهما قبل النشر.
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const SOURCE = 'https://sb-779bf0wjd2da.vercel.run';
const WEB = { path: '/web.tgz', sha256: 'd55e2541e8ad8c92be6d14177476fc1a1bb4d74f62160f4a441cbb1dad3ad92f' };
const APK = { path: '/retaj-1.4.2.apk', sha256: '641f741fd036c8a9abc0a071a9c0cff63d7209fde38c2ab4bac8fe6d83a4a550' };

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
