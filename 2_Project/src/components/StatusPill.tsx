import type { LeadStatus } from '@/lib/types';
import { STATUS_LABEL } from '@/lib/format';

export default function StatusPill({ status }: { status: LeadStatus }) {
  return <span className={`pill pill-${status}`}>{STATUS_LABEL[status]}</span>;
}
