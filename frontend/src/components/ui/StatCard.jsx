import { cn } from '../../lib/utils';
import AnimatedNumber from './AnimatedNumber';

// the icon carries the tone; the number stays ink
const TONES = {
  primary: 'text-primary',
  accent: 'text-accent',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  info: 'text-info',
};

export default function StatCard({ label, value, icon: Icon, tone = 'primary', hint, className }) {
  return (
    <div className={cn('card p-5 sm:p-6', className)}>
      <p className="flex items-center gap-2 text-sm font-semibold text-muted">
        {Icon && <Icon aria-hidden="true" className={cn('h-4 w-4 shrink-0', TONES[tone])} />}{label}
      </p>
      <p className="mt-3 font-display text-3xl font-bold tracking-[-0.035em] tabular-nums text-fg"><AnimatedNumber value={value} /></p>
      {hint && <p className="mt-1 text-xs text-subtle">{hint}</p>}
    </div>
  );
}
