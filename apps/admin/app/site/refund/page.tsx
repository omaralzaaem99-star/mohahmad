import type { Metadata } from 'next';
import { LegalShell, LegalText } from '@/components/site';
import { SITE, getPublicSettings } from '@/lib/site';

export const revalidate = 300;
export const metadata: Metadata = { title: 'سياسة الاسترجاع', alternates: { canonical: '/refund' } };

export default async function RefundPage() {
  const s = await getPublicSettings();
  return (
    <LegalShell current="/refund" title="سياسة الإلغاء والاسترجاع" meta={s?.legal_name || SITE.legalName}>
      <LegalText text={s?.refund_text} />
    </LegalShell>
  );
}
