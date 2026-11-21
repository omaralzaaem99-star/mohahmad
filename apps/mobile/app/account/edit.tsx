import { useState } from 'react';
import { router } from 'expo-router';
import { firstError, fullNameSchema, toArabicError } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Notice } from '@/components/Misc';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export default function EditProfile() {
  const { user, profile, refreshProfile } = useAuth();
  const [name, setName] = useState(profile?.full_name ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const parsed = fullNameSchema.safeParse(name);
    if (!parsed.success) return setError(firstError(parsed.error));
    setSaving(true);
    // RLS + صلاحيات الأعمدة: الزبون يعدّل اسمه وتفضيلاته فقط
    const { error: err } = await supabase.from('profiles').update({ full_name: parsed.data }).eq('id', user!.id);
    setSaving(false);
    if (err) return setError(toArabicError(err));
    await refreshProfile();
    router.back();
  };

  return (
    <Screen back title="تعديل الاسم" footer={<Button title="حفظ" onPress={save} loading={saving} />}>
      <Field label="الاسم الكامل" value={name} onChangeText={setName} maxLength={80} autoFocus />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Notice>{user?.phone ? "لتغيير رقم الهاتف استخدم «تغيير رقم الهاتف» لأنه يحتاج تحققًا برسالة." : "رقم التواصل يتغير من «رقم التواصل» في حسابي."}</Notice>
    </Screen>
  );
}
