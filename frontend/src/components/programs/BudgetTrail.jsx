// A PPA's budget trail (the ISO evaluators: each budget allocation must be traceable):
// every change to its appropriation (who, when, from → to, why), the money received for it
// (donations, grants, sponsors) and what was spent from it.
import { useQuery } from '@tanstack/react-query';
import { History, HandCoins, Paperclip, ArrowRight } from 'lucide-react';
import api from '../../lib/api';
import { peso } from '../../lib/utils';
import { roleLabel } from '../../lib/roles';
import { Spinner } from '../ui';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const SOURCE = { barangay_allocation: 'Barangay SK Fund', donation: 'Donation', grant: 'Grant', other: 'Other' };
const CLS = [['ps', 'Staff pay (PS)'], ['mooe', 'Supplies & activities (MOOE)'], ['co', 'Equipment (CO)']];
// Older records were saved with the accounting wording
const reasonText = (r) => (r === 'Original appropriation' ? 'First budget' : r);

function Change({ h }) {
  const parts = CLS.filter(([k]) => (h.from?.[k] || 0) !== (h.to?.[k] || 0))
    .map(([k, label]) => `${label} ${peso(h.from?.[k] || 0)} → ${peso(h.to?.[k] || 0)}`);
  return <span className="text-xs text-muted">{parts.join(' · ')}</span>;
}

export default function BudgetTrail({ program: p }) {
  const q = useQuery({ queryKey: ['budget-program', p._id], queryFn: async () => (await api.get(`/budget/program/${p._id}`)).data });
  const history = [...(p.budgetHistory || [])].reverse();
  const funding = q.data?.funding || [];
  const row = q.data?.program;
  return (
    <div className="space-y-6">
      {row && (
        <dl className="grid grid-cols-3 gap-3 rounded-xl bg-surface2/60 p-3 text-sm">
          <div><dt className="text-xs text-muted">Budget</dt><dd className="font-bold tabular-nums text-fg">{peso(row.totalBudget)}</dd></div>
          <div><dt className="text-xs text-muted">Spent</dt><dd className="font-bold tabular-nums text-fg">{peso(row.spent)}</dd></div>
          <div><dt className="text-xs text-muted">Left</dt><dd className="font-bold tabular-nums text-fg">{peso(row.remaining)}</dd></div>
        </dl>
      )}

      <section aria-labelledby="bt-history">
        <h3 id="bt-history" className="mb-2 flex items-center gap-2 text-sm font-bold text-fg"><History aria-hidden="true" className="h-4 w-4 text-primary" /> Budget changes</h3>
        {!history.length ? <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-sm text-muted">No budget recorded yet.</p> : (
          <ol className="divide-y divide-border rounded-xl border border-border">
            {history.map((h, i) => (
              <li key={i} className="px-3 py-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-sm font-semibold tabular-nums text-fg">
                    {peso(h.from?.total || 0)} <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 text-muted" /> {peso(h.to?.total || 0)}
                  </p>
                  <span className="text-xs text-muted">{fmt(h.at)}{h.by ? ` · ${h.by.firstName} ${h.by.lastName} (${roleLabel(h.by.role)})` : ''}</span>
                </div>
                <p className="mt-0.5 text-sm text-fg">{reasonText(h.reason)}</p>
                <Change h={h} />
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="bt-funding">
        <h3 id="bt-funding" className="mb-2 flex items-center gap-2 text-sm font-bold text-fg"><HandCoins aria-hidden="true" className="h-4 w-4 text-primary" /> Donations and other money for this program</h3>
        {q.isLoading ? <div className="grid place-items-center py-6"><Spinner /></div>
          : !funding.length ? <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-sm text-muted">No donation, grant or sponsor is linked to this program, so it is paid from the SK Fund. To link one, choose this program when recording the money in Funds & Expenses.</p>
          : (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {funding.map((f) => (
                <li key={f._id} className="flex flex-wrap items-start justify-between gap-2 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-fg">{f.source}</p>
                    <p className="text-xs text-muted">{SOURCE[f.sourceType] || 'Fund'} · {fmt(f.dateReceived)}{f.referenceNumber ? ` · Ref ${f.referenceNumber}` : ''}</p>
                    {f.purpose && <p className="mt-0.5 text-sm text-fg">Why: {f.purpose}</p>}
                  </div>
                  <div className="text-right">
                    <p className="font-bold tabular-nums text-success">+{peso(f.amount)}</p>
                    {f.receiptPhoto && <a href={f.receiptPhoto} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"><Paperclip className="h-3 w-3" /> Proof</a>}
                  </div>
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
}
