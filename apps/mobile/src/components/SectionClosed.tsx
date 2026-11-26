import { SECTION_CLOSED_BODY } from '@/lib/nav';
import type { SectionClosed } from '@/lib/sections';
import { Notice } from './Misc';

/** تنبيه أعلى شاشة قسم أوقفه المكتب، برسالته من الإعدادات */
export function SectionClosedNotice({ closed }: { closed: SectionClosed | null }) {
  if (!closed) return null;
  return (
    <Notice tone="attention" icon="pause-circle-outline">
      {`${closed.name} غير متوفر حاليًا. ${closed.note?.trim() || SECTION_CLOSED_BODY}`}
    </Notice>
  );
}
