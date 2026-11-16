// src/pages/kabataan/Budget.jsx — budget transparency for kabataan.
// What the SK Chairperson asked members to see (meeting with the SK, 2026):
//   · the budget figure he publishes, what has been spent and what remains (/finance/summary
//     never sends the recorded fund totals or balance);
//   · a copy of the signed Annual Budget, once it is uploaded and shown (/budget/kabataan);
//   · each program's spending broken down — e.g. a basketball league's honoraria for the referee,
//     supplies like balls, and prizes — from the object of expenditure on each approved expense.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText, ExternalLink, Info, ChevronDown, Wallet } from 'lucide-react';
import api from '../../lib/api';
import { peso, cn } from '../../lib/utils';
import { Card, CardContent, Spinner, EmptyState, PageHeader } from '../../components/ui';

const YEAR = new Date().getFullYear();
const fmtDay = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' }) : '');
// Plain words beside the official account titles, so members know what each line means
const PLAIN = {
  Honoraria: 'payment for people who served, e.g. referees, speakers, facilitators',
  'Other Supplies and Materials Expenses': 'supplies and materials, e.g. balls, kits, seedlings',
  'Office Supplies Expenses': 'paper, pens and other office supplies',
  'Welfare Goods Expenses': 'goods given to participants, e.g. school supplies, relief packs',
  'Training Expenses': 'trainings and seminars',
  'Travelling Expenses - Local': 'travel within the province',
  'Prizes': 'prizes and awards',
  'Not yet itemised': 'the SK Treasurer has not yet recorded what this spending was for',
};

function ProgramBreakdown({ p, open, onToggle }) {
  const top = Math.max(...p.breakdown.map((x) => x.amount), 1);
  return (
    <li className="rounded-2xl border border-border bg-surface">
      <button type="button" onClick={onToggle} aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left sm:px-5">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold text-fg">{p.title}</span>
          <span className="block text-xs text-muted">{[p.area, `${p.breakdown.length} kind${p.breakdown.length === 1 ? '' : 's'} of spending`].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="shrink-0 font-bold tabular-nums text-fg">{peso(p.spent)}</span>
        <ChevronDown aria-hidden="true" className={cn('h-4 w-4 shrink-0 text-subtle transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul className="space-y-3.5 border-t border-border px-4 pb-4 pt-3.5 sm:px-5">
          {p.breakdown.map((x) => (
            <li key={x.label}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className={cn('min-w-0 font-semibold', x.label === 'Not yet itemised' ? 'text-muted' : 'text-fg')}>{x.label}</span>
                <span className="shrink-0 font-bold tabular-nums text-fg">{peso(x.amount)}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface2" aria-hidden="true">
                <div className={cn('h-full rounded-full', x.label === 'Not yet itemised' ? 'bg-subtle/50' : 'bg-primary')} style={{ width: `${Math.max(3, Math.round((x.amount / top) * 100))}%` }} />
              </div>
              <p className="mt-1 text-xs text-subtle">{[PLAIN[x.label], `${x.count} expense${x.count === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</p>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export default function KabBudget() {
  const sumQ = useQuery({ queryKey: ['fin-summary'], queryFn: async () => (await api.get('/finance/summary')).data });
  const kabQ = useQuery({ queryKey: ['kab-budget', YEAR], queryFn: async () => (await api.get('/budget/kabataan', { params: { year: YEAR } })).data });
  const [openId, setOpenId] = useState(null);

  const s = sumQ.data || {};
  const k = kabQ.data || {};
  const utilized = s.totalUtilized ?? s.totalExpenses ?? 0;
  const pub = s.published;
  const usedPct = pub?.amount > 0 ? Math.min(100, Math.round((utilized / pub.amount) * 100)) : 0;
  const programs = k.programs || [];
  const firstOpen = openId ?? programs[0]?._id;

  return (
    <div className="space-y-6">
      <PageHeader className="mb-0" title="Budget Transparency" description="How the SK of Barangay Tawiran uses the youth fund, program by program." />

      {sumQ.isLoading || kabQ.isLoading ? <div className="flex justify-center py-16" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div> : (
        <>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            {/* the published budget, what was used and what remains */}
            <Card><CardContent>
              {pub ? (
                <>
                  <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
                    <div>
                      <p className="text-sm font-semibold text-muted">{pub.label || 'SK budget'}</p>
                      <p className="mt-1 font-display text-3xl font-bold tracking-[-0.03em] tabular-nums text-fg">{peso(pub.amount)}</p>
                    </div>
                    <dl className="flex gap-6 text-sm">
                      <div><dt className="text-muted">Used</dt><dd className="font-bold tabular-nums text-fg">{peso(utilized)}</dd></div>
                      <div><dt className="text-muted">Remaining</dt><dd className="font-bold tabular-nums text-success">{peso(pub.remaining)}</dd></div>
                    </dl>
                  </div>
                  <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={usedPct} aria-valuemin={0} aria-valuemax={100} aria-label="Budget used">
                    <div className="h-full origin-left animate-grow-x rounded-full bg-primary" style={{ width: `${usedPct}%` }} />
                  </div>
                  <p className="mt-2 text-xs text-subtle">{usedPct}% used{pub.updatedAt ? ` · published by the SK Chairperson on ${fmtDay(pub.updatedAt)}` : ''}</p>
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold text-muted">Used so far</p>
                  <p className="mt-1 font-display text-3xl font-bold tracking-[-0.03em] tabular-nums text-fg">{peso(utilized)}</p>
                  <p className="mt-2 text-xs text-subtle">The SK Chairperson has not published this year’s budget figure yet.</p>
                </>
              )}
            </CardContent></Card>

            {/* the signed Annual Budget, as uploaded by the SK */}
            <Card><CardContent className="flex h-full flex-col">
              <p className="flex items-center gap-2 text-sm font-semibold text-muted"><FileText aria-hidden="true" className="h-4 w-4 text-primary" /> Official Annual Budget {k.year || YEAR}</p>
              {k.document ? (
                <>
                  <p className="mt-2 font-bold text-fg">{k.document.name}</p>
                  <p className="text-xs text-subtle">{k.document.approved ? 'Approved and signed by the SK' : 'Copy uploaded by the SK'}{k.document.uploadedAt ? ` · ${fmtDay(k.document.uploadedAt)}` : ''}</p>
                  <a href={k.document.url} target="_blank" rel="noreferrer"
                    className="mt-auto inline-flex h-11 items-center justify-center gap-2 self-start rounded-full bg-primary px-5 text-sm font-bold text-primary-fg hover:brightness-110">
                    View the signed copy <ExternalLink aria-hidden="true" className="h-4 w-4" />
                  </a>
                </>
              ) : (
                <p className="mt-2 text-sm text-muted">The SK has not uploaded the signed copy for {k.year || YEAR} yet. It appears here once they do.</p>
              )}
            </CardContent></Card>
          </div>

          {/* program by program, with what the money was spent on */}
          <section>
            <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-fg">Where the money went</h2>
            <p className="mt-1 text-sm text-muted">Each program’s approved spending, broken down by what it paid for. Open a program to see its breakdown.</p>
            {programs.length === 0 ? (
              <div className="mt-4"><EmptyState icon={Wallet} title="No approved program spending yet" description="Spending appears here once the SK Chairperson approves an expense charged to a program." /></div>
            ) : (
              <ul className="mt-4 space-y-3">
                {programs.map((p) => (
                  <ProgramBreakdown key={p._id} p={p} open={firstOpen === p._id} onToggle={() => setOpenId(firstOpen === p._id ? '' : p._id)} />
                ))}
              </ul>
            )}
            {k.notCharged > 0 && (
              <p className="mt-3 text-sm text-muted"><b className="tabular-nums text-fg">{peso(k.notCharged)}</b> of approved spending this year is not yet charged to a program.</p>
            )}
          </section>

          <div className="flex items-start gap-3 rounded-2xl border border-info/25 bg-info/10 px-5 py-3.5">
            <Info aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-info" />
            <p className="text-sm text-fg">Only expenses the SK Chairperson has approved are counted. For the full financial records, coordinate with the SK Treasurer or Chairperson.</p>
          </div>
        </>
      )}
    </div>
  );
}
