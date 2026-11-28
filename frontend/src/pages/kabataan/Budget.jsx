// src/pages/kabataan/Budget.jsx — budget transparency for kabataan.
// What the SK Chairperson asked members to see (meeting with the SK, 2026):
//   · the year's approved budget (always shown, no one can hide it), what has been spent and what remains (/finance/summary
//     never sends the recorded fund totals or balance);
//   · a copy of the signed Annual Budget, once it is uploaded and shown (/budget/kabataan);
//   · each program's spending broken down — e.g. a basketball league's honoraria for the referee,
//     supplies like balls, and prizes — from the object of expenditure on each approved expense.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText, ExternalLink, Info, ChevronDown, Wallet, Receipt, HandCoins } from 'lucide-react';
import api from '../../lib/api';
import StatementTable from '../../components/finance/StatementTable';
import { MemberQuestions } from '../../components/finance/BudgetQuestions';
import { peso, cn } from '../../lib/utils';
import { Card, CardContent, Spinner, EmptyState, PageHeader } from '../../components/ui';
import FundsPie from '../../components/finance/FundsPie';
import PublishedUtilization from '../../components/finance/PublishedUtilization';
import { BudgetSources, ProgramPlan, BudgetChanges } from '../../components/finance/MemberPlan';
import { pieMark, markText } from '../../lib/fundsPie';

const YEAR = new Date().getFullYear();
const FUND_KIND = { barangay_allocation: 'SK Fund (barangay)', donation: 'Donation', grant: 'Grant', other: 'Other' };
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

function ProgramBreakdown({ p, open, onToggle, mark }) {
  const top = Math.max(...p.breakdown.map((x) => x.amount), 1);
  return (
    <li id={`program-${p._id}`} className="scroll-mt-24 rounded-2xl border border-border bg-surface">
      <button type="button" onClick={onToggle} aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left sm:px-5">
        {mark && <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold" style={{ background: mark.color, color: markText(mark.color) }}>{mark.n}</span>}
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
  // From the pie: open that program below and bring it into view
  const pickProgram = (id) => {
    setOpenId(id);
    requestAnimationFrame(() => document.getElementById(`program-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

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
                      <div><dt className="text-muted">Committed</dt><dd className="font-bold tabular-nums text-fg">{peso(utilized)}</dd></div>
                      <div><dt className="text-muted">Remaining</dt><dd className="font-bold tabular-nums text-success">{peso(pub.remaining)}</dd></div>
                    </dl>
                  </div>
                  <p className="mt-1 text-xs text-subtle">{usedPct}% of the {peso(pub.amount)} budget committed (approved to spend) · from the approved Annual Budget{pub.updatedAt ? ` (approved ${fmtDay(pub.updatedAt)})` : ''}</p>
                  <BudgetSources budget={k.overview?.budget} />
                  <div className="mt-5 border-t border-border pt-5"><FundsPie programs={programs} notCharged={k.notCharged || 0} budget={pub.amount} onPick={pickProgram} /></div>
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold text-muted">Committed so far</p>
                  <p className="mt-1 font-display text-3xl font-bold tracking-[-0.03em] tabular-nums text-fg">{peso(utilized)}</p>
                  <p className="mt-2 text-xs text-subtle">This year’s budget figure shows here as soon as the SK approves its Annual Budget.</p>
                  {utilized > 0 && <div className="mt-5 border-t border-border pt-5"><FundsPie programs={programs} notCharged={k.notCharged || 0} onPick={pickProgram} /></div>}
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

          <ProgramPlan overview={k.overview} />
          <BudgetChanges overview={k.overview} />

          {/* program by program, with what the money was spent on */}
          <section className="border-t border-border pt-5">
            <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-fg">What the money is for</h2>
            <p className="mt-1 text-sm text-muted">Each program’s committed spending, broken down by what it pays for. Open a program to see its breakdown.</p>
            {programs.length === 0 ? (
              <div className="mt-4"><EmptyState icon={Wallet} title="No committed program spending yet" description="Spending appears here once the SK Chairperson approves an expense charged to a program." /></div>
            ) : (
              <ul className="mt-4 space-y-3">
                {programs.map((p, i) => (
                  <ProgramBreakdown key={p._id} p={p} mark={pieMark(i)} open={firstOpen === p._id} onToggle={() => setOpenId(firstOpen === p._id ? '' : p._id)} />
                ))}
              </ul>
            )}
            {k.notCharged > 0 && (
              <p className="mt-3 text-sm text-muted"><b className="tabular-nums text-fg">{peso(k.notCharged)}</b> of committed spending this year is not yet charged to a program.</p>
            )}
          </section>

          {/* every fund received this year, when the Chairperson shows it (transparency of all funds) */}
          {k.showFundsReceived && (
            <section>
              <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-fg">Money received</h2>
              <p className="mt-1 text-sm text-muted">Every fund the SK received this year, where it came from and why.</p>
              {!(k.received || []).length ? (
                <div className="mt-4"><EmptyState icon={HandCoins} title="No funds recorded yet" description="Money the SK receives appears here." /></div>
              ) : (
                <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                  {k.received.map((f) => (
                    <li key={f._id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-fg">{f.source}</p>
                        <p className="text-xs text-muted">{[fmtDay(f.date), FUND_KIND[f.sourceType], f.program && `For ${f.program}`, f.purpose].filter(Boolean).join(' · ')}</p>
                      </div>
                      <span className="font-bold tabular-nums text-success">+{peso(f.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {/* every approved expense with its receipt (the ISO evaluators: receipts posted for transparency) */}
          {k.showReceipts && (
            <section>
              <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-fg">Receipts</h2>
              <p className="mt-1 text-sm text-muted">Every expense the SK approved this year, with its official receipt.</p>
              {!(k.expenses || []).length ? (
                <div className="mt-4"><EmptyState icon={Receipt} title="No approved expenses yet" description="Approved expenses and their receipts appear here." /></div>
              ) : (
                <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                  {k.expenses.map((e) => (
                    <li key={e._id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                        <p className="font-semibold text-fg">{e.title}</p>
                        <p className="text-xs text-muted">{[fmtDay(e.date), e.program, e.vendor, e.receiptNumber && `OR ${e.receiptNumber}`].filter(Boolean).join(' · ')}</p>
                      </div>
                      <span className="font-bold tabular-nums text-fg max-sm:mr-auto">{peso(e.amount)}</span>
                      {e.receipt
                        ? <a href={e.receipt} target="_blank" rel="noreferrer" className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-semibold text-primary hover:bg-surface2"><Receipt aria-hidden="true" className="h-4 w-4" /> View receipt</a>
                        : <span className="text-xs text-subtle">Receipt not uploaded</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <PublishedUtilization />
          <PublishedStatements year={k.year || YEAR} />
          <MemberQuestions year={k.year || YEAR} />

          <div className="flex items-start gap-3 rounded-2xl border border-info/25 bg-info/10 px-5 py-3.5">
            <Info aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-info" />
            <p className="text-sm text-fg">Only expenses the SK Chairperson has approved are counted. For the full financial records, coordinate with the SK Treasurer or Chairperson.</p>
          </div>
        </>
      )}
    </div>
  );
}

// Quarterly statements the SK published (audit F-27; JMC No. 1 s. 2025 §4.3.6.2): certified figures,
// with who prepared, reviewed and certified them, and where they were posted
function PublishedStatements({ year }) {
  const q = useQuery({ queryKey: ['publications', 'members', year], queryFn: async () => (await api.get('/publications', { params: { year } })).data.publications || [] });
  const [open, setOpen] = useState(null);
  const list = q.data || [];
  return (
    <section>
      <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-fg">Quarterly statements</h2>
      <p className="mt-1 text-sm text-muted">The SK’s certified Statement of Actual Receipts and Expenditures for each quarter, as posted in the barangay.</p>
      {!list.length ? <p className="mt-3 text-sm text-muted">No statement for {year} has been published yet.</p> : (
        <ul className="mt-3 space-y-3">
          {list.map((p) => (
            <li key={p._id} className="rounded-2xl border border-border bg-surface p-4">
              <button type="button" className="flex w-full flex-wrap items-baseline justify-between gap-2 text-left" aria-expanded={open === p._id} onClick={() => setOpen(open === p._id ? null : p._id)}>
                <span className="font-bold text-fg">Quarter ending {fmtDay(p.statement.quarterEnding)}{p.correctionReason ? ' (corrected)' : ''}</span>
                <span className="text-sm text-muted">Balance {peso(p.statement.endingBalance)}</span>
              </button>
              <p className="mt-1 text-xs text-subtle">Prepared by {p.prepared.name} · reviewed by {p.reviewed.name} · certified by {p.certified.name} · published {fmtDay(p.published.at)}{p.published.places ? ` · posted at ${p.published.places}` : ''}</p>
              {p.correctionReason && <p className="mt-1 text-xs text-muted">Correction: {p.correctionReason}</p>}
              {open === p._id && <div className="mt-3"><StatementTable s={p.statement} /></div>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
