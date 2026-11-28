// "How the money moves" — the four steps of SK finance in order, each marked done or still to do.
// The rules behind them are strict (an expense needs a PPA with budget for its class, and cash on
// hand), so this shows the order on the Funds & Expenses page instead of leaving people to guess it.
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, ArrowRight } from 'lucide-react';
import { useAnnualBudget } from '../../lib/budget';
import { cn, peso } from '../../lib/utils';

export default function MoneySteps({ base, ppas = [], funded = 0, spent = 0, pending = 0 }) {
  const year = new Date().getFullYear();
  const ab = useAnnualBudget(year).data;
  const yearPpas = ppas.filter((p) => !p.fiscalYear || p.fiscalYear === year);
  const withBudget = yearPpas.filter((p) => (p.totalBudget || 0) > 0);
  const appropriated = withBudget.reduce((s, p) => s + (p.totalBudget || 0), 0);

  const steps = [
    {
      title: 'Plan', what: `Annual Budget FY ${year}`,
      done: !!ab?.annualBudget && ab.available > 0,
      detail: ab?.annualBudget ? `${peso(ab.available)} available for the year` : 'Enter the funds available for the year',
      to: `${base}/budget`, cta: 'Annual Budget',
    },
    {
      title: 'Allocate', what: 'Give each PPA its budget, then approve it (Ongoing)',
      done: withBudget.length > 0,
      detail: withBudget.length ? `${withBudget.length} ${withBudget.length === 1 ? 'PPA' : 'PPAs'} · ${peso(appropriated)} allocated. Allocating does not spend money; a PPA can be spent from once it is Ongoing.` : 'No PPA has a budget yet',
      to: `${base}/programs`, cta: 'PPAs',
    },
    {
      title: 'Receive', what: 'Record the money received',
      done: funded > 0,
      detail: funded > 0 ? `${peso(funded)} received. This is the cash on hand before spending.` : 'Nothing received yet. The Chairperson records the SK Fund when it is released.',
    },
    {
      title: 'Spend', what: 'Record an expense, then the Chairperson approves it',
      done: spent > 0,
      detail: `${peso(spent)} approved${pending ? ` · ${pending} waiting for approval` : ''}. Only approved expenses lower the cash and the PPA’s balance.`,
    },
  ];
  const next = steps.findIndex((s) => !s.done);
  if (next === -1) return null; // everything is set up: no need to show the steps

  return (
    <section aria-label="How the money moves" className="rounded-2xl border border-border bg-surface p-5 shadow-card">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-bold text-fg">How the money moves</h2>
        <p className="text-xs text-muted">{next === -1 ? 'All four steps are in place.' : `Next: step ${next + 1}, ${steps[next].title.toLowerCase()}.`}</p>
      </div>
      <ol className="grid gap-3 md:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.title}
            className={cn('relative flex flex-col rounded-xl border p-3.5',
              i === next ? 'border-primary/50 bg-primary/[0.05]' : 'border-border bg-surface2/40')}>
            <div className="flex items-center gap-2">
              {s.done
                ? <CheckCircle2 aria-hidden="true" className="h-[18px] w-[18px] shrink-0 text-success" />
                : <Circle aria-hidden="true" className={cn('h-[18px] w-[18px] shrink-0', i === next ? 'text-primary' : 'text-subtle')} />}
              <span className="text-xs font-bold uppercase tracking-wide text-muted">{i + 1}. {s.title}</span>
              <span className="sr-only">{s.done ? '(done)' : '(to do)'}</span>
            </div>
            <p className="mt-1.5 text-sm font-semibold text-fg">{s.what}</p>
            <p className="mt-0.5 flex-1 text-xs text-muted">{s.detail}</p>
            {s.to && (
              <Link to={s.to} className="mt-2 inline-flex items-center gap-1 self-start text-xs font-semibold text-primary hover:underline">
                {s.cta} <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
