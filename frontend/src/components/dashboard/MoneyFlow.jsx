// Where the year's money stands (Phase 8): allocated → obligated → disbursed, what is still unpaid
// and not yet committed, per program; and a warning when saved totals no longer match the records.
// Every percentage says what it is a percentage of.
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import api from '../../lib/api';
import { pesoFixed as peso, cn } from '../../lib/utils';
import { Panel } from './kit';

const pctText = (p) => (p?.value == null ? `nothing ${p?.of === 'obligated' ? 'obligated' : 'allocated'} yet` : `${p.value}% of the ${peso(p.base)} ${p.of}`);

function useMoneyFlow(year) {
  return useQuery({ queryKey: ['money-flow', year], retry: false, queryFn: async () => (await api.get('/budget/flow', { params: { year } })).data });
}

export default function MoneyFlow({ year, base = '/admin' }) {
  const q = useMoneyFlow(year);
  const f = q.data;
  const t = f?.total;
  const w = (part) => (t?.allocated > 0 ? `${Math.min(100, (part / t.allocated) * 100)}%` : '0%');
  return (
    <Panel title={`${year} money flow`} to={`${base}/budget`} linkLabel="Annual Budget">
      {q.isLoading || !t ? <div className="h-32 animate-pulse rounded-2xl bg-surface2" /> : (
        <div className="space-y-4">
          {f.mismatches > 0 && (
            <Link to={`${base}/finance`} className="flex items-start gap-2 rounded-xl border border-warning/50 bg-warning/10 px-3 py-2 text-sm text-fg hover:bg-warning/15">
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              {f.mismatches} saved total{f.mismatches === 1 ? '' : 's'} don’t match the records. Open Funds &amp; Expenses to check.
            </Link>
          )}
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div><dt className="text-muted">Allocated</dt><dd className="font-bold tabular-nums text-fg">{peso(t.allocated)}</dd></div>
            <div><dt className="text-muted">Obligated</dt><dd className="font-bold tabular-nums text-fg">{peso(t.obligated)}</dd><dd className="text-xs text-subtle">{pctText(t.obligatedPct)}</dd></div>
            <div><dt className="text-muted">Disbursed</dt><dd className="font-bold tabular-nums text-fg">{peso(t.disbursed)}</dd><dd className="text-xs text-subtle">{pctText(t.disbursedPct)}</dd></div>
            <div><dt className="text-muted">Unpaid obligations</dt><dd className={cn('font-bold tabular-nums', t.unpaid > 0 ? 'text-warning' : 'text-fg')}>{peso(t.unpaid)}</dd><dd className="text-xs text-subtle">Not yet committed: {peso(t.uncommitted)}</dd></div>
          </dl>
          <div className="relative h-3 overflow-hidden rounded-full bg-surface2" role="img" aria-label={`Of ${peso(t.allocated)} allocated: ${peso(t.obligated)} obligated, ${peso(t.disbursed)} disbursed`}>
            <span className="absolute inset-y-0 left-0 bg-primary/35" style={{ width: w(t.obligated) }} />
            <span className="absolute inset-y-0 left-0 bg-primary" style={{ width: w(t.disbursed) }} />
          </div>
          <p className="flex flex-wrap gap-x-4 text-xs text-subtle"><span><span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-full bg-primary" />Disbursed</span><span><span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-full bg-primary/35" />Obligated, not yet paid</span><span>Bar = share of the {peso(t.allocated)} allocated</span></p>
          {f.programs.length > 0 && (
            <ul className="divide-y divide-border text-sm">
              {f.programs.slice(0, 5).map((p) => (
                <li key={p._id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
                  <span className="min-w-0 truncate font-semibold text-fg">{p.title}</span>
                  <span className="text-xs tabular-nums text-muted">{peso(p.obligated)} of {peso(p.allocated)} obligated · {peso(p.disbursed)} paid{p.unpaid > 0 ? ` · ${peso(p.unpaid)} unpaid` : ''}{p.over ? ' · over its budget' : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Panel>
  );
}
