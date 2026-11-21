'use client';
import { useActionState, useEffect, useRef } from 'react';
import { useFormStatus } from 'react-dom';

export type ActionState = { ok?: boolean; error?: string; message?: string; at?: number };
type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

/** نموذج مربوط بإجراء خادم: يعرض حالة الحفظ والخطأ بالعربية */
export function ActionForm({
  action,
  children,
  className = '',
  resetOnSuccess,
  confirm,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  confirm?: string;
}) {
  const [state, formAction] = useActionState(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok && resetOnSuccess) ref.current?.reset();
  }, [state.at, state.ok, resetOnSuccess]);
  return (
    <form
      ref={ref}
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
      <FormMessage state={state} />
    </form>
  );
}

export function FormMessage({ state }: { state: ActionState }) {
  if (!state.error && !state.message) return null;
  return (
    <p role={state.error ? 'alert' : 'status'} className={`mt-3 text-[13px] ${state.error ? 'text-danger' : 'text-success'}`}>
      {state.error ?? state.message}
    </p>
  );
}

export function Submit({ children, variant = 'primary', className = '' }: { children: React.ReactNode; variant?: 'primary' | 'accent' | 'outline' | 'danger' | 'ghost'; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className={`btn-${variant} ${className}`}>
      {pending ? 'جارٍ الحفظ…' : children}
    </button>
  );
}

export function Input({ label, name, hint, ltr, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; name: string; hint?: string; ltr?: boolean }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input name={name} {...rest} dir={ltr ? 'ltr' : undefined} className={`field ${rest.className ?? ''}`} />
      {hint ? <span className="mt-1 block text-[12px] text-muted">{hint}</span> : null}
    </label>
  );
}

export function Textarea({ label, name, ...rest }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; name: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <textarea name={name} rows={3} {...rest} className="field" />
    </label>
  );
}

export function Select({ label, name, options, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; name: string; options: { value: string; label: string }[] }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <select name={name} {...rest} className="field">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Check({ label, name, defaultChecked, value }: { label: string; name: string; defaultChecked?: boolean; value?: string }) {
  return (
    <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-[14px]">
      <input type="checkbox" name={name} value={value ?? 'on'} defaultChecked={defaultChecked} className="size-4 accent-[var(--color-ink)]" />
      {label}
    </label>
  );
}
