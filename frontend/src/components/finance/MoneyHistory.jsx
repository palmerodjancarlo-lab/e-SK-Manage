// Every step of a fund or expense (recorded, approved, voided, restored…), oldest first.
// The server keeps these on the record and never clears them (backend/utils/moneyHistory.js).
const STEP = { recorded: 'Recorded', approved: 'Approved', rejected: 'Rejected', voided: 'Voided', restored: 'Restored', edited: 'Edited', charged: 'Charged to a program', paid: 'Paid' };
const when = (d) => new Date(d).toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function MoneyHistory({ history = [] }) {
  if (!history.length) return null;
  return (
    <section aria-labelledby="money-history">
      <h3 id="money-history" className="mb-2 text-sm font-semibold text-fg">History</h3>
      <ol className="space-y-2 border-l border-border pl-4">
        {history.map((h, i) => (
          <li key={i} className="text-sm">
            <p className="text-fg"><span className="font-semibold">{STEP[h.action] || h.action}</span>
              {h.by?.firstName && <span className="text-muted"> by {h.by.firstName} {h.by.lastName}</span>}</p>
            <p className="text-xs text-subtle">{when(h.at)}</p>
            {(h.reason || h.detail) && <p className="mt-0.5 text-xs text-muted">{[h.reason, h.detail].filter(Boolean).join(' · ')}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
