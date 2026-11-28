import type { Metadata } from 'next';
import { LegalShell, LegalText } from '@/components/site';
import { SITE, getPublicSettings } from '@/lib/site';

export const revalidate = 300;
export const metadata: Metadata = { title: 'شروط الدفع الإلكتروني', alternates: { canonical: '/payment-terms' } };

export default async function PaymentTermsPage() {
  const s = await getPublicSettings();
  return (
    <LegalShell current="/payment-terms" title="شروط الدفع الإلكتروني" meta={`${s?.legal_name || SITE.legalName} — الدفع عبر بوابة SwiftPay IQ`}>
      <LegalText text={s?.payment_terms_text} />
    </LegalShell>
  );
}
