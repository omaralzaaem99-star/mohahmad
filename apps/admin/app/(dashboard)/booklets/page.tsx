import Link from 'next/link';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ActionForm, Input, Select, Submit } from '@/components/forms';
import { PageHeader, Section } from '@/components/ui';
import { deleteEdu, saveEdu } from '../catalog-actions';

export default async function BookletsMeta() {
  await requirePermPage('catalog');
  const supabase = await createClient();
  const [{ data: stages }, { data: grades }, { data: subjects }, { data: cat }] = await Promise.all([
    supabase.from('education_stages').select('*').order('sort'),
    supabase.from('grades').select('*').order('sort'),
    supabase.from('subjects').select('*').order('sort'),
    supabase.from('categories').select('id').eq('kind', 'booklets').maybeSingle(),
  ]);

  const Del = ({ kind, id, name }: { kind: string; id: string; name: string }) => (
    <ActionForm action={deleteEdu} confirm={`حذف «${name}»؟`}>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <button className="text-[13px] text-danger">حذف</button>
    </ActionForm>
  );

  return (
    <>
      <PageHeader
        title="المراحل والصفوف والمواد"
        subtitle="تصنيف الملازم كما يراه الطالب في التطبيق"
        actions={cat ? <Link href={`/products?cat=${cat.id}`} className="btn-outline">عرض الملازم</Link> : null}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Section title="المراحل">
          <ul className="mb-4 divide-y divide-rule">
            {stages?.map((s) => (
              <li key={s.id} className="flex items-center justify-between py-2"><span>{s.name}</span><Del kind="stage" id={s.id} name={s.name} /></li>
            ))}
          </ul>
          <ActionForm action={saveEdu} resetOnSuccess className="space-y-2">
            <input type="hidden" name="kind" value="stage" />
            <Input label="مرحلة جديدة" name="name" required />
            <Input label="الترتيب" name="sort" type="number" defaultValue={(stages?.length ?? 0) + 1} ltr />
            <Submit variant="outline">إضافة</Submit>
          </ActionForm>
        </Section>
        <Section title="الصفوف">
          {stages?.map((s) => (
            <div key={s.id} className="mb-3">
              <p className="text-[13px] font-medium text-muted">{s.name}</p>
              <ul className="divide-y divide-rule">
                {grades?.filter((g) => g.stage_id === s.id).map((g) => (
                  <li key={g.id} className="flex items-center justify-between py-1.5"><span>{g.name}</span><Del kind="grade" id={g.id} name={g.name} /></li>
                ))}
              </ul>
            </div>
          ))}
          <ActionForm action={saveEdu} resetOnSuccess className="space-y-2 border-t border-rule pt-3">
            <input type="hidden" name="kind" value="grade" />
            <Select label="المرحلة" name="stage_id" options={(stages ?? []).map((s) => ({ value: s.id, label: s.name }))} />
            <Input label="صف جديد" name="name" required />
            <Input label="الترتيب" name="sort" type="number" defaultValue={0} ltr />
            <Submit variant="outline">إضافة</Submit>
          </ActionForm>
        </Section>
        <Section title="المواد">
          <ul className="mb-4 divide-y divide-rule">
            {subjects?.map((s) => (
              <li key={s.id} className="flex items-center justify-between py-2"><span>{s.name}</span><Del kind="subject" id={s.id} name={s.name} /></li>
            ))}
          </ul>
          <ActionForm action={saveEdu} resetOnSuccess className="space-y-2">
            <input type="hidden" name="kind" value="subject" />
            <Input label="مادة جديدة" name="name" required />
            <Input label="الترتيب" name="sort" type="number" defaultValue={(subjects?.length ?? 0) + 1} ltr />
            <Submit variant="outline">إضافة</Submit>
          </ActionForm>
        </Section>
      </div>
    </>
  );
}
