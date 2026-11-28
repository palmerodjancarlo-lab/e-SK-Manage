import { cn } from '../../lib/utils';

// A labelled figure. Shown as it is (no count-up) and without a decorative icon.
export default function StatCard({ label, value, hint, className }) {
  // Long values (e.g. ₱1,250,000.00) get a smaller size so they fit a half-width card on a phone
  const long = String(value ?? '').length > 8;
  return (
    <div className={cn('card min-w-0 p-5 sm:p-6', className)}>
      <p className="text-sm font-medium text-muted">{label}</p>
      <p className={cn('mt-2 break-words font-display font-bold tabular-nums text-fg', long ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl')}>{value}</p>
      {hint && <p className="mt-1 text-xs text-subtle">{hint}</p>}
    </div>
  );
}
