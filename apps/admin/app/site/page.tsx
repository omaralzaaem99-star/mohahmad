import type { Metadata } from 'next';
import { Icon, StoreButton } from '@/components/site';
import { SITE, getPublicSettings, groupHours, telHref, waHref } from '@/lib/site';

export const revalidate = 300;
export const metadata: Metadata = { alternates: { canonical: '/' } };

const SERVICES = [
  { icon: 'print', title: 'طباعة الملفات', body: 'PDF وWord والصور، ملوّنة أو أبيض وأسود، مع التجليد.' },
  { icon: 'book', title: 'الملازم والكتب', body: 'ملازم المدرّسين والكتب المنهجية، تطلبها وتستلمها جاهزة.' },
  { icon: 'doc', title: 'تقارير وبحوث', body: 'طباعة التقارير والبحوث وتنسيقها، بعد مراجعة المكتب وتحديد السعر.' },
  { icon: 'id', title: 'صور المعاملات والهويات', body: 'صور شخصية ونسخ مستمسكات للمعاملات الرسمية.' },
  { icon: 'pencil', title: 'قرطاسية الطالب', body: 'دفاتر وأقلام وأدوات تصلك مع طلبك.' },
  { icon: 'gift', title: 'الهدايا', body: 'هدايا جاهزة، وهدايا مخصصة باسم أو صورة بعرض سعر قبل التنفيذ.' },
];

const STEPS = [
  { title: 'ارفع ملفك أو اختر منتجك', body: 'من التطبيق، بدون ما تطلع من البيت.' },
  { title: 'حدّد الخيارات', body: 'نوع الطباعة والتجليد والكمية، والسعر يظهر قبل التأكيد.' },
  { title: 'ادفع إلكترونيًا', body: 'عبر بوابة SwiftPay، ويبدأ التجهيز بعد تأكيد الدفع.' },
  { title: 'استلم أو يوصلك', body: 'وتتابع حالة طلبك بالإشعارات خطوة بخطوة.' },
];

export default async function HomePage() {
  const s = await getPublicSettings();
  const phone = s?.phone || '07760981010';
  const whatsapp = s?.whatsapp || phone;
  const hours = groupHours(s?.working_hours);

  return (
    <>
      <section className="rs-wrap rs-hero" aria-labelledby="hero-title">
        <div>
          <h1 id="hero-title">اطبع ملفاتك من البيت، واستلمها جاهزة</h1>
          <p className="lede">
            ارفع ملفك من تطبيق مكتب ريتاج، اختر الطباعة والتجليد، وادفع إلكترونيًا. نجهّز طلبك في مكتبنا بكركوك، وتستلمه بنفسك أو يوصلك لباب البيت.
          </p>
          <div className="rs-cta" id="download">
            {s?.play_store_url ? (
              <StoreButton href={s.play_store_url} icon="play" store="Google Play" />
            ) : (
              <a href={SITE.apkUrl} className="rs-btn">
                <Icon name="android" size={20} />
                تنزيل التطبيق لأندرويد
              </a>
            )}
            {s?.app_store_url ? <StoreButton href={s.app_store_url} icon="mobile" store="App Store" /> : null}
            <a href={SITE.webAppUrl} className="rs-btn ghost">
              <Icon name="globe" size={20} />
              افتح التطبيق من المتصفح
            </a>
          </div>
          {s?.app_store_url ? null : <p className="note">نسخة آيفون قريبًا.</p>}
        </div>

        <div className="slip" role="img" aria-label="مثال على طلب طباعة: استلمنا الملف وطُبع وهو جاهز للاستلام">
          <div className="slip-top">
            <div className="slip-row">
              <span className="slip-no">طلب ٢٤٨١</span>
              <span className="slip-tag">طباعة</span>
            </div>
            <p className="slip-file">محاضرات الفصل الأول.pdf</p>
            <ul className="slip-chips">
              <li>٦٤ صفحة</li>
              <li>أبيض وأسود</li>
              <li>تجليد حلزوني</li>
            </ul>
          </div>
          <div className="slip-tear" />
          <ol className="slip-steps">
            <li className="done">استلمنا الملف</li>
            <li className="done">نطبع</li>
            <li className="now">جاهز للاستلام</li>
            <li>بالطريق إليك</li>
          </ol>
          <p className="slip-foot">استلام من المكتب، أو توصيل لباب البيت</p>
        </div>
      </section>

      <section id="services" className="rs-sec" aria-labelledby="services-title">
        <div className="rs-wrap">
          <h2 id="services-title" className="title">
            كل ما يحتاجه الطالب، من مكتب واحد
          </h2>
          <p className="sub">لطلاب الجامعات والمدارس في كركوك. تطلب من التطبيق، ونجهّز كل شي بالمكتب.</p>
          <ul className="rs-services">
            {SERVICES.map((x) => (
              <li key={x.title}>
                <span className="ic">
                  <Icon name={x.icon} />
                </span>
                <span>
                  <h3>{x.title}</h3>
                  <p>{x.body}</p>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="how" className="rs-sec" aria-labelledby="how-title">
        <div className="rs-wrap">
          <h2 id="how-title" className="title">
            شلون يمشي طلبك
          </h2>
          <p className="sub">أربع خطوات من التطبيق، والباقي علينا.</p>
          <ol className="rs-steps">
            {STEPS.map((x) => (
              <li key={x.title}>
                <h3>{x.title}</h3>
                <p>{x.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="rs-band" aria-labelledby="more-title">
        <div className="rs-wrap">
          <h2 id="more-title" className="title">
            أكثر من طباعة
          </h2>
          <div className="rs-band-grid">
            <div>
              <div className="ic">
                <Icon name="book" size={28} />
              </div>
              <h3>حكايتي</h3>
              <p className="tag">قصة مطبوعة بطلها طفلك</p>
              <p className="body">اسمه وصورته وعالَم يختاره، وتشوف المعاينة وتوافق عليها قبل الطباعة.</p>
            </div>
            <div>
              <div className="ic">
                <Icon name="shirt" size={28} />
              </div>
              <h3>ستايلي</h3>
              <p className="tag">شنو ألبس اليوم؟</p>
              <p className="body">صوّر ملابسك، وكل صبح يقترح عليك الذكاء الاصطناعي تنسيقة من خزانتك نفسها.</p>
            </div>
            <div>
              <div className="ic">
                <Icon name="star" size={28} />
              </div>
              <h3>اشتراك Pro</h3>
              <p className="tag">وفّر على كل طلب</p>
              <p className="body">خصومات على طلباتك وتوصيل مجاني حسب المنطقة، طول مدة الاشتراك.</p>
            </div>
          </div>
        </div>
      </section>

      <section id="visit" className="rs-sec" aria-labelledby="visit-title">
        <div className="rs-wrap rs-visit">
          <div>
            <h2 id="visit-title" className="title">
              زورنا في المكتب
            </h2>
            <p className="sub">أو اطلب من التطبيق وخلّي الطلب يجيك.</p>
            <ul className="rs-facts">
              <li>
                <span className="ic">
                  <Icon name="pin" />
                </span>
                <span>
                  <b>العنوان</b>
                  {s?.address || 'كركوك - حي النصر الثانية، شارع الوسط، مجمع البرهان الطبي'}
                </span>
              </li>
              <li>
                <span className="ic">
                  <Icon name="phone" />
                </span>
                <span>
                  <b>الهاتف وواتساب</b>
                  <span className="rs-ltr">{phone}</span>
                </span>
              </li>
            </ul>
            <div className="rs-cta">
              <a href={telHref(phone)} className="rs-btn">
                <Icon name="phone" size={20} />
                اتصل بنا
              </a>
              <a href={waHref(whatsapp)} className="rs-btn ghost" target="_blank" rel="noopener noreferrer">
                <Icon name="chat" size={20} />
                راسلنا على واتساب
              </a>
              {s?.map_url ? (
                <a href={s.map_url} className="rs-btn ghost" target="_blank" rel="noopener noreferrer">
                  <Icon name="pin" size={20} />
                  الموقع على الخريطة
                </a>
              ) : null}
            </div>
          </div>
          {hours.length ? (
            <table className="rs-hours">
              <caption>ساعات الدوام</caption>
              <tbody>
                {hours.map((h) => (
                  <tr key={h.label}>
                    <th scope="row">{h.label}</th>
                    <td>
                      <span className="rs-ltr">{h.value}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </div>
      </section>
    </>
  );
}
