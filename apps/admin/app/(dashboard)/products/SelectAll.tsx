'use client';

/** يحدد كل خانات المنتجات في نفس النموذج أو يلغي تحديدها */
export function SelectAll() {
  return (
    <input
      type="checkbox"
      aria-label="تحديد الكل"
      className="size-4 align-middle"
      onChange={(e) => {
        const form = e.currentTarget.closest('form');
        form?.querySelectorAll<HTMLInputElement>('input[name="ids"]').forEach((c) => {
          c.checked = e.currentTarget.checked;
        });
      }}
    />
  );
}
