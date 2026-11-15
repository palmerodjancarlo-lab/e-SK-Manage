// "Created by … · Last updated by …" for a record (the panel asked for created/updated by and
// date/time on every table). Names show for changes made since this was added; older records
// show the dates only.
import { cn } from '../../lib/utils';

const nameOf = (u) => (u?.firstName ? `${u.firstName} ${u.lastName}` : '');
const when = (d) => (d ? new Date(d).toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

export default function RecordStamp({ record, className }) {
  if (!record?.createdAt) return null;
  const created = `Created${nameOf(record.createdBy) ? ` by ${nameOf(record.createdBy)}` : ''} · ${when(record.createdAt)}`;
  const changed = record.updatedAt && new Date(record.updatedAt) - new Date(record.createdAt) > 1000
    ? `Last updated${nameOf(record.updatedBy) ? ` by ${nameOf(record.updatedBy)}` : ''} · ${when(record.updatedAt)}`
    : '';
  return (
    <p className={cn('text-xs text-subtle', className)}>
      {created}{changed && <><span aria-hidden="true"> — </span>{changed}</>}
    </p>
  );
}
