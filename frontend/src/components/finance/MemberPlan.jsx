// What members see of the year's plan (docs/UI_VISUALIZATION_PLAN.md §3.5), from the `overview`
// of GET /budget/kabataan: approved and published records only. Written for members who don't
// know government finance words: "committed" = approved to be spent, "paid out" = actually paid.
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { peso, cn } from '../../lib/utils';
import { statusLabel } from '../../lib/programs';

const day = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' }) : '');
const Swatch = ({ cls }) => <span aria-hidden="true" className={cn('mr-1.5 inline-block h-2.5 w-2.5 rounded-sm align-[-1px]', cls)} />;

function Heading({ title, text }) {
  return (
    <div className="mb-3">
      <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-fg">{title}</h2>
      {text && <p className="mt-0.5 text-sm text-muted">{text}</p>}
    </div>
  );
}

// Where this year's budget comes from
export function BudgetSources({ budget: b }) {
  if (!b) return null;
  const parts = [['Left over from last year', b.beginningBalance], ['The SK’s 10% share of the barangay budget', b.tenPercentShare], ['Other income', b.otherReceipts], ['Added later (supplemental budgets)', b.supplements]].filter(([, v]) => v > 0);
  return (
    <div className="mt-4 border-t border-border pt-4">
      <p className="text-sm font-semibold text-fg">Where it comes from</p>
      <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-surface2" aria-hidden="true">
        {parts.map(([k, v], i) => <span key={k} className={cn('h-full', ['bg-primary', 'bg-[rgb(var(--chart-1)/0.55)]', 'bg-accent', 'bg-success'][i % 4])} style={{ width: `${(v / b.total) * 100}%` }} />)}
      </div>
      <ul className="mt-2 space-y-1 text-sm">
        {parts.map(([k, v], i) => (
          <li key={k} className="flex items-baseline justify-between gap-3">
            <span className="text-muted"><Swatch cls={['bg-primary', 'bg-[rgb(var(--chart-1)/0.55)]', 'bg-accent', 'bg-success'][i % 4]} />{k}</span>
            <span className="font-semibold tabular-nums text-fg">{peso(v)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Each program: its budget, what is committed and paid out, the work done, and its projects
export function ProgramPlan({ overview: o }) {
  const [open, setOpen] = useState(null);
  const list = o?.programs || [];
  if (!o?.approved) return null;
  const top = Math.max(1, ...list.map((p) => Math.max(p.allocated || 0, p.obligated)));
  return (
    <section className="border-t border-border pt-5">
      <Heading title="How the budget is divided"
        text={o.showBudgets ? 'Each program’s budget. “Committed” is money the SK approved to spend; “paid out” is what was actually paid.' : 'What each program has committed and paid out. “Committed” is money the SK approved to spend; “paid out” is what was actually paid.'} />
      {!list.length ? <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted">Programs appear here once the SK starts them.</p> : (
        <>
          <ul className="divide-y divide-border">
            {list.map((p) => {
              const isOpen = open === p._id;
              const base = p.allocated || top;
              return (
                <li key={p._id} className="py-3.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <p className="min-w-0 font-semibold text-fg">{p.title} <span className="text-xs font-normal text-subtle">· {statusLabel(p.stage)}</span></p>
                    {p.allocated != null && <p className="text-sm tabular-nums text-fg">Budget <b>{peso(p.allocated)}</b></p>}
                  </div>
                  <div className="relative mt-2 h-2.5 overflow-hidden rounded-full bg-surface2" role="img" aria-label={`${p.title}: ${peso(p.obligated)} committed, ${peso(p.disbursed)} paid out${p.allocated != null ? ` of ${peso(p.allocated)}` : ''}`}>
                    <span className="absolute inset-y-0 left-0 rounded-full bg-[rgb(var(--chart-1)/0.45)]" style={{ width: `${Math.min(100, (p.obligated / base) * 100)}%` }} />
                    <span className="absolute inset-y-0 left-0 rounded-full bg-[rgb(var(--chart-1))]" style={{ width: `${Math.min(100, (p.disbursed / base) * 100)}%` }} />
                  </div>
                  <p className="mt-1 text-xs tabular-nums text-muted">{peso(p.obligated)} committed · {peso(p.disbursed)} paid out{p.allocated != null ? ` · ${peso(Math.max(0, p.allocated - p.obligated))} not yet committed` : ''}</p>
                  {p.progress != null && (
                    <div className="mt-2 flex items-center gap-3 text-xs">
                      <span className="w-24 shrink-0 text-muted">Work done</span>
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={p.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.title}: ${p.progress}% of the work done`}><span className="block h-full rounded-full bg-success" style={{ width: `${p.progress}%` }} /></span>
                      <span className="w-9 text-right font-semibold tabular-nums text-fg">{p.progress}%</span>
                    </div>
                  )}
                  {p.projects?.length > 0 && (
                    <>
                      <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : p._id)} className="mt-2 inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-primary">
                        {isOpen ? 'Hide' : 'Show'} its {p.projects.length} project{p.projects.length === 1 ? '' : 's'} <ChevronDown aria-hidden="true" className={cn('h-3.5 w-3.5 transition-transform', isOpen && 'rotate-180')} />
                      </button>
                      {isOpen && (
                        <ul className="mt-1 space-y-1 rounded-lg bg-surface2/60 px-3 py-2 text-sm">
                          {p.projects.map((x) => <li key={x._id} className="flex justify-between gap-3"><span className="min-w-0 truncate text-fg">{x.title} <span className="text-xs text-subtle">· {statusLabel(x.status)}</span></span><span className="shrink-0 tabular-nums text-fg">{peso(x.allocated)}</span></li>)}
                        </ul>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-1 flex flex-wrap gap-x-4 text-xs text-subtle"><span><Swatch cls="bg-[rgb(var(--chart-1))]" />Paid out</span><span><Swatch cls="bg-[rgb(var(--chart-1)/0.45)]" />Committed</span><span><Swatch cls="bg-success" />Work done (checked by the SK Chairperson)</span></p>
        </>
      )}
    </section>
  );
}

// Budget changes the SK approved and applied this year
export function BudgetChanges({ overview: o }) {
  if (!o?.approved) return null;
  const list = o.adjustments || [];
  return (
    <section className="border-t border-border pt-5">
      <Heading title="Approved budget changes" text="When the SK moves money between programs, or adds money to the budget, it is approved by an SK Resolution and listed here." />
      {!list.length ? <p className="text-sm text-muted">No changes to the {new Date().getFullYear()} budget so far.</p> : (
        <ul className="divide-y divide-border">
          {list.map((a) => (
            <li key={a._id} className="py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="font-semibold text-fg">{a.type === 'supplemental' ? 'Money added to the budget' : 'Money moved between programs'}</p>
                <p className="font-semibold tabular-nums text-fg">{peso(a.total)}</p>
              </div>
              <ul className="mt-1 text-sm text-muted">
                {a.lines.map((l, i) => <li key={i}>{l.from ? `${l.from} → ${l.to}` : `To ${l.to}`}: <span className="tabular-nums">{peso(l.amount)}</span></li>)}
              </ul>
              <p className="mt-1 text-xs text-subtle">{[a.resolution && `SK Resolution No. ${a.resolution}${a.resolutionDate ? ` (${day(a.resolutionDate)})` : ''}`, a.date && `applied ${day(a.date)}`].filter(Boolean).join(' · ')}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
