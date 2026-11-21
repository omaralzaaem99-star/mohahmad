'use client';
import { useActionState } from 'react';
import { Input, Submit } from '@/components/forms';
import { login } from './actions';

export function LoginForm({ next }: { next?: string }) {
  const [state, action] = useActionState(login, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ''} />
      <Input label="البريد الإلكتروني" name="email" type="email" autoComplete="username" required ltr />
      <Input label="كلمة المرور" name="password" type="password" autoComplete="current-password" required minLength={8} ltr />
      {state.error ? (
        <p role="alert" className="text-[13px] text-danger">
          {state.error}
        </p>
      ) : null}
      <Submit className="w-full">دخول</Submit>
    </form>
  );
}
