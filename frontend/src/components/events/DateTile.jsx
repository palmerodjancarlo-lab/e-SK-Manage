// Calendar-style date tile used on every meetings/events list.
import { cn } from '../../lib/utils';

const SIZES = {
  md: { box: 'w-16', month: 'py-0.5 text-xs', day: 'pt-1 text-2xl', week: 'pb-1.5 text-xs' },
  sm: { box: 'w-14', month: 'py-px text-xs', day: 'pt-0.5 text-lg', week: 'pb-1 text-xs' }, // 12px floor
};

export default function DateTile({ date, past, size = 'md', className }) {
  const d = new Date(date);
  const z = SIZES[size] || SIZES.md;
  return (
    <div
      className={cn('flex shrink-0 flex-col items-center self-start overflow-hidden rounded-2xl border text-center',
        z.box, past ? 'border-border bg-surface2/60' : 'border-border bg-surface shadow-card', className)}
    >
      <span className={cn('w-full font-bold uppercase tracking-wider', z.month, past ? 'bg-surface2 text-muted' : 'bg-flag-red text-white')}>
        {d.toLocaleDateString('en-PH', { month: 'short' })}
      </span>
      <span className={cn('font-display font-bold leading-none tracking-[-0.03em] tabular-nums', z.day, past ? 'text-muted' : 'text-fg')}>{d.getDate()}</span>
      <span className={cn('font-medium uppercase text-subtle', z.week)}>{d.toLocaleDateString('en-PH', { weekday: 'short' })}</span>
    </div>
  );
}
