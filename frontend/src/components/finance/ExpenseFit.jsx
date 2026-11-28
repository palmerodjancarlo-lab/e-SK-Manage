// Shown in the expense form under the PPA: what is left of the chosen PPA's appropriation for this
// expense's class, and the cash on hand — so an expense that can't be approved is caught before saving.
// The server runs the same check when the expense is recorded and again when it is approved.
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { CLASS_NAME } from '../../lib/useExpenseFit';
import { cn } from '../../lib/utils';

const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function ExpenseFit({ fit }) {
  const { p, cls, appropriated, spent, left, cash, amt, problem, note, loading } = fit;
  if (loading) return <div className="h-16 animate-pulse rounded-xl bg-surface2" />;
  const ready = p && cls;
  const tone = problem ? 'warn' : ready ? 'ok' : 'info';
  const Icon = tone === 'warn' ? AlertTriangle : tone === 'ok' ? CheckCircle2 : Info;
  return (
    <div role="status" aria-live="polite"
      className={cn('rounded-xl border p-3 text-sm',
        tone === 'warn' ? 'border-warning/40 bg-warning/10' : tone === 'ok' ? 'border-success/30 bg-success/5' : 'border-border bg-surface2/60')}>
      {ready && (
        <dl className="mb-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
          <div><dt className="text-muted">{CLASS_NAME[cls]} budget</dt><dd className="font-semibold tabular-nums text-fg">{peso(appropriated)}</dd></div>
          <div><dt className="text-muted">Already spent</dt><dd className="font-semibold tabular-nums text-fg">{peso(spent)}</dd></div>
          <div><dt className="text-muted">Left before this</dt><dd className="font-semibold tabular-nums text-fg">{peso(left)}</dd></div>
          <div><dt className="text-muted">Left after this</dt><dd className={cn('font-semibold tabular-nums', left - amt < 0 ? 'text-danger' : 'text-fg')}>{peso(left - amt)}</dd></div>
        </dl>
      )}
      <p className="flex items-start gap-2 text-fg">
        <Icon aria-hidden="true" className={cn('mt-0.5 h-4 w-4 shrink-0', tone === 'warn' ? 'text-warning' : tone === 'ok' ? 'text-success' : 'text-muted')} />
        <span>
          {problem || note
            || (ready ? `Fits the program’s budget.${p.pending ? ` ${peso(p.pending)} for this program is still waiting for approval.` : ''}${cash != null ? ` Cash on hand: ${peso(cash)}.` : ''}`
              : 'Choose what was bought to see how much of this program’s budget is left.')}
        </span>
      </p>
    </div>
  );
}
