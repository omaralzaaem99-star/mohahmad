// يجمع نسخة الويب المُصدَّرة من Expo وملف APK الموقّع ويتحقق من بصمتهما قبل النشر.
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const SOURCE = 'https://sb-779bf0wjd2da.vercel.run';
const WEB = { path: '/web.tgz', sha256: '24f56ca3821d5296c8c6338c040d7d385a091e8781140f5de3a360c70fb7d002' };
const APK = { path: '/retaj-1.4.3.apk', sha256: '306cf964339d097afb58300abd5311dcdec06ffa2adc2e66be14f9b22d70ea0c' };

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
