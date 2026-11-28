import type { Metadata } from 'next';
import { LegalShell, LegalText } from '@/components/site';
import { SITE, getPublicSettings } from '@/lib/site';

export const revalidate = 300;
export const metadata: Metadata = { title: 'الشروط والأحكام', alternates: { canonical: '/terms' } };

export default async function TermsPage() {
  const s = await getPublicSettings();
  return (
    <LegalShell current="/terms" title="الشروط والأحكام" meta={s ? `${s.legal_name || SITE.legalName} — النسخة ${s.terms_version}` : undefined}>
      <LegalText text={s?.terms_text} />
    </LegalShell>
  );
}
