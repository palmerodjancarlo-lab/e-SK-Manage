// A program at a glance (docs/UI_VISUALIZATION_PLAN.md §3.4): its money (budget, spent, left, from
// GET /budget/flow), its physical progress (from completed activities, worked out by the server;
// verified milestones only for a program with no projects; never from money) and
// its schedule (start, target end, the date it was marked Completed). Two measures, kept apart.
import { cn } from '../../lib/utils';
import { stageOf } from '../../lib/programs';
import { useMoneyFlow } from '../../lib/moneyFlow';
import { peso } from '../dashboard/format';

const day = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');

export default function AtGlance({ program: p }) {
  const q = useMoneyFlow(p.fiscalYear);
  const m = (q.data?.programs || []).find((x) => String(x._id) === String(p._id));
  const progress = m?.progress ?? null;
  const basis = m?.progressBasis;
  const done = [...(p.statusHistory || [])].reverse().find((h) => ['implemented', 'completed'].includes(h.to));
  const finished = ['implemented', 'liquidated'].includes(stageOf(p.status));
  const late = p.endDate && !finished && new Date(p.endDate) < new Date();
  const w = (v) => (m?.allocated > 0 ? `${Math.min(100, (v / Math.max(m.allocated, m.obligated)) * 100)}%` : '0%');

  return (
    <section aria-label="At a glance" className="grid gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="bg-surface p-3.5">
        <p className="text-xs font-semibold text-muted">Budget, FY {p.fiscalYear}</p>
        {q.isLoading ? <div className="mt-2 h-14 animate-pulse rounded-lg bg-surface2" />
          : !m ? <p className="mt-2 text-sm text-muted">{q.isError ? 'Could not load the figures.' : 'No budget figures for this program.'}</p> : (
            <>
              <dl className="mt-2 grid grid-cols-3 gap-x-4 gap-y-2 text-sm">
                {[['Budget', m.allocated], ['Spent', m.obligated, m.over && 'text-danger'], ['Left', m.uncommitted, m.uncommitted < 0 && 'text-danger']].map((row) => { const [k, v, tone] = row; return (
                  <div key={k} className="min-w-0"><dt className="text-xs leading-tight text-muted">{k}</dt><dd className={cn('font-semibold tabular-nums text-fg', tone)}>{peso(v)}</dd></div>
                ); })}
              </dl>
              <div className="relative mt-3 h-2 overflow-hidden rounded-full bg-surface2" role="img" aria-label={`${peso(m.obligated)} spent of the ${peso(m.allocated)} budget`}>
                <span className={cn('absolute inset-y-0 left-0', m.over ? 'bg-danger' : 'bg-[rgb(var(--chart-1))]')} style={{ width: w(m.obligated) }} />
              </div>
              <p className="mt-1.5 text-[11px] text-subtle">{m.obligatedPct?.value == null ? 'No budget yet.' : `${m.obligatedPct.value}% of the budget spent`}{m.over ? ` · over by ${peso(m.obligated - m.allocated)}` : ''} · spent means approved expenses</p>
            </>
          )}
      </div>
      <div className="grid gap-px bg-border">
        <div className="bg-surface p-3.5">
          <p className="text-xs font-semibold text-muted">Work done</p>
          {progress == null ? <p className="mt-1 text-sm text-muted">{q.isLoading ? 'Loading…' : 'Nothing to measure yet. Add projects and their activities.'}</p> : (
            <>
              <p className="mt-1 font-display text-lg font-bold tabular-nums text-fg">{progress}%</p>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label={`${progress}% of the work done`}>
                <div className="h-full rounded-full bg-success" style={{ width: `${progress}%` }} />
              </div>
              <p className="mt-1 text-[11px] text-subtle">{basis === 'milestones' ? 'Verified milestones, by weight.' : 'Completed activities; projects count by their budget.'} Not measured by money.</p>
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
