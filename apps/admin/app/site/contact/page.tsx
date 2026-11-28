import type { Metadata } from 'next';
import { Icon, LegalShell } from '@/components/site';
import { SITE, getPublicSettings, groupHours, telHref, waHref } from '@/lib/site';

export const revalidate = 300;
export const metadata: Metadata = { title: 'اتصل بنا', alternates: { canonical: '/contact' } };

export default async function ContactPage() {
  const s = await getPublicSettings();
  const phone = s?.phone || '07760981010';
  const whatsapp = s?.whatsapp || phone;
  const hours = groupHours(s?.working_hours);
  return (
    <LegalShell current="/contact" title="اتصل بنا" meta={s?.legal_name || SITE.legalName}>
      <p className="rs-muted" style={{ marginTop: 0, maxWidth: '56ch' }}>
        للاستفسار عن طلب، اذكر رقم الطلب حتى نخدمك أسرع. نرد على الهاتف وواتساب خلال ساعات الدوام.
      </p>
      <ul className="rs-contact">
        <li>
          <span className="ic">
            <Icon name="phone" />
          </span>
          <span>
            <b>الهاتف</b>
            <a href={telHref(phone)} className="rs-ltr">
              {phone}
            </a>
          </span>
        </li>
        <li>
          <span className="ic">
            <Icon name="chat" />
          </span>
          <span>
            <b>واتساب</b>
            <a href={waHref(whatsapp)} className="rs-ltr" target="_blank" rel="noopener noreferrer">
              {whatsapp}
            </a>
          </span>
        </li>
        <li>
          <span className="ic">
            <Icon name="pin" />
          </span>
          <span>
            <b>العنوان</b>
            {s?.address || 'كركوك - حي النصر الثانية، شارع الوسط، مجمع البرهان الطبي'}
            {s?.map_url ? (
              <>
                <br />
                <a href={s.map_url} target="_blank" rel="noopener noreferrer">
                  افتح الموقع على الخريطة
                </a>
              </>
            ) : null}
          </span>
        </li>
        {hours.length ? (
          <li>
            <span className="ic">
              <Icon name="clock" />
            </span>
            <span>
              <b>ساعات الدوام</b>
              {hours.map((h) => (
                <span key={h.label} style={{ display: 'block' }}>
                  {h.label}: <span className="rs-ltr">{h.value}</span>
                </span>
              ))}
            </span>
          </li>
        ) : null}
      </ul>
    </LegalShell>
  );
}
