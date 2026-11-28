// The money trail in order (the ISO evaluators: "calculate the funds' deductions and additions"):
// every fund received (+) and every approved expense (−), with the balance after each one.
// Voided and pending records are not counted.
import { useQuery } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, Paperclip, BookOpen } from 'lucide-react';
import api from '../../lib/api';
import { cn, peso } from '../../lib/utils';
import { EmptyState, Spinner } from '../ui';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');

// totals: false when the page already shows Money received / Spent / Cash on hand above it
export default function LedgerTable({ totals = true }) {
  const q = useQuery({ queryKey: ['fin-ledger'], queryFn: async () => (await api.get('/finance/ledger')).data.ledger || [] });
  if (q.isLoading) return <div className="grid place-items-center py-16"><Spinner /></div>;
  const rows = q.data || [];
  if (!rows.length) return <EmptyState icon={BookOpen} title="No money recorded yet" description="Funds received and approved expenses appear here in order, with the balance after each one." />;
  const inTotal = rows.filter((r) => r.entryType === 'fund').reduce((s, r) => s + r.amount, 0);
  const outTotal = rows.filter((r) => r.entryType !== 'fund').reduce((s, r) => s + r.amount, 0);
  const shown = [...rows].reverse(); // newest first; the balance column still reads oldest → newest
  return (
    <div className="space-y-4">
      {totals && <dl className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-border bg-surface p-4"><dt className="text-xs text-muted">Money in (+)</dt><dd className="mt-1 text-lg font-bold tabular-nums text-success">{peso(inTotal)}</dd></div>
        <div className="rounded-xl border border-border bg-surface p-4"><dt className="text-xs text-muted">Money out (−)</dt><dd className="mt-1 text-lg font-bold tabular-nums text-danger">{peso(outTotal)}</dd></div>
        <div className="rounded-xl border border-border bg-surface p-4"><dt className="text-xs text-muted">Cash on hand</dt><dd className="mt-1 text-lg font-bold tabular-nums text-fg">{peso(inTotal - outTotal)}</dd></div>
      </dl>}
      <p className="text-xs text-muted">Cash on hand = all money received − all approved expenses. Expenses that are waiting, rejected or voided don’t count.</p>
      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted">
              <th scope="col" className="px-4 py-2.5 font-medium">Date</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Details</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">In (+)</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Out (−)</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Cash on hand</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {shown.map((r) => {
              const isIn = r.entryType === 'fund';
              const proof = r.receiptPhoto;
              return (
                <tr key={`${r.entryType}-${r._id}`}>
                  <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-muted">{fmt(r.date)}</td>
                  <td className="px-3 py-2.5">
                    <p className="flex items-center gap-1.5 font-medium text-fg">
                      {isIn ? <ArrowDownLeft aria-hidden="true" className="h-4 w-4 shrink-0 text-success" /> : <ArrowUpRight aria-hidden="true" className="h-4 w-4 shrink-0 text-danger" />}
                      <span className="truncate">{isIn ? r.source : r.title}</span>
                      {proof && <a href={proof} target="_blank" rel="noreferrer" className="shrink-0 text-primary" aria-label="Open the receipt"><Paperclip className="h-3.5 w-3.5" /></a>}
                    </p>
                    <p className="text-xs text-muted">{isIn ? (r.purpose || 'Fund received') : [r.vendor, r.receiptNumber && `OR ${r.receiptNumber}`].filter(Boolean).join(' · ') || 'Approved expense'}</p>
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-success">{isIn ? `+${peso(r.amount)}` : ''}</td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-danger">{isIn ? '' : `−${peso(r.amount)}`}</td>
                  <td className={cn('px-4 py-2.5 text-right font-bold tabular-nums', r.runningBalance < 0 ? 'text-danger' : 'text-fg')}>{peso(r.runningBalance)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
