'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { markMessagesRead } from '../actions';

/** فتح المحادثة = قراءتها: تُعلَّم رسائل الزبون كمقروءة ويتحدّث عداد «الرسائل» فورًا. */
export function MarkMessagesRead({ orderId }: { orderId: string }) {
  const router = useRouter();
  useEffect(() => {
    let cancelled = false;
    markMessagesRead(orderId)
      .then((ok) => {
        if (ok && !cancelled) router.refresh();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [orderId, router]);
  return null;
}
