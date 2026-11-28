// One PPA whose next stage is due: what the system noticed, and a one-click confirm for the
// SK Chairperson. `compact` is the To Do row on the dashboard; otherwise a banner in the PPA's details.
import { Link } from 'react-router-dom';
import { CalendarCheck, AlertTriangle } from 'lucide-react';
import { Button } from '../ui';
import { cn } from '../../lib/utils';
import { confirmLabel, useConfirmStage } from '../../lib/stageSuggestions';

export default function StageSuggestion({ s, compact = false, openTo }) {
  const m = useConfirmStage();
  const Icon = s.to ? CalendarCheck : AlertTriangle;
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-2',
      compact ? 'rounded-lg px-2 py-2' : cn('rounded-xl border px-4 py-3', s.to ? 'border-primary/30 bg-primary/5' : 'border-warning/40 bg-warning/10'))}>
      <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', s.to ? 'bg-primary/10 text-primary' : 'bg-warning/15 text-warning')}>
        <Icon aria-hidden="true" className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1 basis-48">
        {compact && <span className="block truncate text-sm font-semibold text-fg">{s.title}</span>}
        {!compact && <span className="block text-sm font-semibold text-fg">{s.to ? `Ready for ${s.toLabel}` : 'Needs attention'}</span>}
        <span className="block text-xs text-muted">{s.reason}</span>
      </span>
      <span className="flex shrink-0 gap-2">
        {compact && openTo && <Link to={openTo} className="inline-flex h-9 items-center rounded-lg px-2.5 text-xs font-semibold text-primary hover:bg-primary/10">Open</Link>}
        {s.to && <Button size="sm" loading={m.isPending} onClick={() => m.mutate(s)}>{confirmLabel(s)}</Button>}
      </span>
    </div>
  );
}
