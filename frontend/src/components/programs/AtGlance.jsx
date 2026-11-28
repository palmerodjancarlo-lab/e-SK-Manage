// A program at a glance (docs/UI_VISUALIZATION_PLAN.md §3.4): its money (allocated → obligated →
// paid, from GET /budget/flow), its physical progress (verified milestones, never from money) and
// its schedule (start, target end, the date it was marked Completed). Two measures, kept apart.
import { cn } from '../../lib/utils';
import { stageOf } from '../../lib/programs';
import { useMoneyFlow } from '../../lib/moneyFlow';
import { peso } from '../dashboard/format';

const day = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');

export default function AtGlance({ program: p }) {
  const q = useMoneyFlow(p.fiscalYear);
  const m = (q.data?.programs || []).find((x) => String(x._id) === String(p._id));
  const ms = p.milestones || [];
  const progress = ms.length ? ms.reduce((s, x) => s + (x.verifiedAt ? x.weight : 0), 0) : null;
  const done = [...(p.statusHistory || [])].reverse().find((h) => ['implemented', 'completed'].includes(h.to));
  const finished = ['implemented', 'liquidated'].includes(stageOf(p.status));
  const late = p.endDate && !finished && new Date(p.endDate) < new Date();
  const w = (v) => (m?.allocated > 0 ? `${Math.min(100, (v / Math.max(m.allocated, m.obligated)) * 100)}%` : '0%');

  return (
    <section aria-label="At a glance" className="grid gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="bg-surface p-3.5">
        <p className="text-xs font-semibold text-muted">Money, FY {p.fiscalYear}</p>
        {q.isLoading ? <div className="mt-2 h-14 animate-pulse rounded-lg bg-surface2" />
          : !m ? <p className="mt-2 text-sm text-muted">{q.isError ? 'Could not load the figures.' : 'No budget figures for this program.'}</p> : (
            <>
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-5">
                {[['Allocated', m.allocated], ['Obligated', m.obligated, m.over && 'text-danger'], ['Paid out', m.disbursed], ['Unpaid', m.unpaid, m.unpaid > 0 && 'text-warning'], ['Not obligated', m.uncommitted, m.uncommitted < 0 && 'text-danger']].map(([k, v, tone]) => (
                  <div key={k} className="min-w-0"><dt className="text-xs leading-tight text-muted">{k}</dt><dd className={cn('font-semibold tabular-nums text-fg', tone)}>{peso(v)}</dd></div>
                ))}
              </dl>
              <div className="relative mt-3 h-2 overflow-hidden rounded-full bg-surface2" role="img" aria-label={`${peso(m.obligated)} obligated and ${peso(m.disbursed)} paid of ${peso(m.allocated)} allocated`}>
                <span className={cn('absolute inset-y-0 left-0', m.over ? 'bg-danger/50' : 'bg-[rgb(var(--chart-1)/0.45)]')} style={{ width: w(m.obligated) }} />
                <span className={cn('absolute inset-y-0 left-0', m.over ? 'bg-danger' : 'bg-[rgb(var(--chart-1))]')} style={{ width: w(m.disbursed) }} />
              </div>
              <p className="mt-1.5 text-[11px] text-subtle">{m.obligatedPct?.value == null ? 'Nothing allocated.' : `${m.obligatedPct.value}% of the allocation obligated`}{m.disbursedPct?.value != null ? ` · ${m.disbursedPct.value}% of that paid` : ''}{m.over ? ` · over by ${peso(m.obligated - m.allocated)}` : ''}</p>
            </>
          )}
      </div>
      <div className="grid gap-px bg-border">
        <div className="bg-surface p-3.5">
          <p className="text-xs font-semibold text-muted">Work done</p>
          {progress == null ? <p className="mt-1 text-sm text-muted">No milestones yet. Plan them in Progress.</p> : (
            <>
              <p className="mt-1 font-display text-lg font-bold tabular-nums text-fg">{progress}%</p>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label={`${progress}% of the work verified done`}>
                <div className="h-full rounded-full bg-success" style={{ width: `${progress}%` }} />
              </div>
              <p className="mt-1 text-[11px] text-subtle">Verified milestones, by weight. Not measured by money.</p>
            </>
          )}
        </div>
        <dl className="grid grid-cols-3 gap-2 bg-surface p-3.5 text-sm">
          <div><dt className="text-xs text-muted">Start</dt><dd className="font-semibold text-fg">{day(p.startDate)}</dd></div>
          <div><dt className="text-xs text-muted">Target end</dt><dd className={cn('font-semibold', late ? 'text-warning' : 'text-fg')}>{day(p.endDate)}</dd></div>
          <div><dt className="text-xs text-muted">Completed</dt><dd className="font-semibold text-fg">{finished && done ? day(done.at) : '—'}</dd></div>
          {late && <p className="col-span-3 text-[11px] text-warning">Past its target end and not yet marked Completed.</p>}
        </dl>
      </div>
    </section>
  );
}
