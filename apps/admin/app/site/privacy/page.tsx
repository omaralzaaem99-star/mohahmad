import type { Metadata } from 'next';
import { LegalShell, LegalText } from '@/components/site';
import { SITE, getPublicSettings } from '@/lib/site';

export const revalidate = 300;
export const metadata: Metadata = { title: 'سياسة الخصوصية', alternates: { canonical: '/privacy' } };

export default async function PrivacyPage() {
  const s = await getPublicSettings();
  return (
    <LegalShell current="/privacy" title="سياسة الخصوصية" meta={s ? `${s.legal_name || SITE.legalName} — النسخة ${s.terms_version}` : undefined}>
      <LegalText text={s?.privacy_text} />
    </LegalShell>
  );
}
