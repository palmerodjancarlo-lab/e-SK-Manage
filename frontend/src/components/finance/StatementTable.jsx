// The quarterly Statement of Actual Receipts and Expenditures, laid out like JMC No. 1 s. 2025 Annex H
// (SK Budget Accountability Form No. 1): estimate for the year, actual by quarter, total, variance.
// Used by officials (while preparing) and by KK members (published statements only).
import { Fragment } from 'react';
import { pesoFixed as peso } from '../../lib/utils';

const Q = ['1st', '2nd', '3rd', '4th'];
const cell = (v) => (v == null ? '—' : peso(v));

function Row({ r, strong, indent }) {
  return (
    <tr className={strong ? 'font-semibold text-fg' : 'text-fg'}>
      <th scope="row" className={`py-1.5 pr-3 text-left font-normal ${indent ? 'pl-4 text-muted' : ''} ${strong ? 'font-semibold' : ''}`}>{r.label}</th>
      <td className="px-2 text-right tabular-nums">{cell(r.estimate)}</td>
      {r.actual.map((v, i) => <td key={i} className="px-2 text-right tabular-nums text-muted">{v == null ? '' : peso(v)}</td>)}
      <td className="px-2 text-right tabular-nums">{peso(r.total)}</td>
      <td className="px-2 text-right tabular-nums">{cell(r.variance)}</td>
      <td className="pl-2 text-right tabular-nums text-muted">{r.variancePct == null ? '' : `${r.variancePct}%`}</td>
    </tr>
  );
}

export default function StatementTable({ s }) {
  if (!s?.receipts) return null;
  return (
    <div className="space-y-2">
      <div className="max-w-full overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[46rem] text-xs">
          <caption className="sr-only">Statement of actual receipts and expenditures, quarter ending {s.quarterEnding}</caption>
          <thead className="bg-surface2/70 text-subtle">
            <tr>
              <th scope="col" className="py-2 pl-3 pr-3 text-left font-semibold">Particulars</th>
              <th scope="col" className="px-2 text-right font-semibold">Estimate (year)</th>
              {Q.map((q) => <th key={q} scope="col" className="px-2 text-right font-semibold">{q} quarter</th>)}
              <th scope="col" className="px-2 text-right font-semibold">Total</th>
              <th scope="col" className="px-2 text-right font-semibold">Variance</th>
              <th scope="col" className="pl-2 pr-3 text-right font-semibold">%</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border [&_td:last-child]:pr-3 [&_th]:pl-3">
            <tr className="font-semibold text-fg"><th scope="row" className="py-1.5 text-left">I. Beginning balance</th><td colSpan={8} className="px-2 text-right tabular-nums">{peso(s.beginningBalance)}</td></tr>
            <tr><th scope="row" colSpan={9} className="pt-2 text-left font-semibold text-subtle">II. Receipts</th></tr>
            {s.receipts.map((r) => <Row key={r.label} r={r} indent />)}
            <tr className="font-semibold"><th scope="row" className="py-1.5 text-left">Total receipts</th><td colSpan={6} /><td className="px-2 text-right tabular-nums">{peso(s.totalReceipts)}</td><td colSpan={2} /></tr>
            <tr><th scope="row" colSpan={9} className="pt-2 text-left font-semibold text-subtle">III. Expenditures (amounts paid)</th></tr>
            {s.expenditures.map((e) => (
              <Fragment key={e.cls}>
                <Row r={e} strong />
                {e.objects.map((o) => <Row key={o.label} r={o} indent />)}
              </Fragment>
            ))}
            <tr className="font-semibold"><th scope="row" className="py-1.5 text-left">Total expenditures</th><td colSpan={6} /><td className="px-2 text-right tabular-nums">{peso(s.totalExpenditures)}</td><td colSpan={2} /></tr>
            <tr className="bg-surface2/50 font-bold text-fg"><th scope="row" className="py-2 text-left">Balance at the end of the quarter</th><td colSpan={6} /><td className="px-2 text-right tabular-nums">{peso(s.endingBalance)}</td><td colSpan={2} /></tr>
          </tbody>
        </table>
      </div>
      <p className="text-xs text-subtle">{s.basis}</p>
    </div>
  );
}
