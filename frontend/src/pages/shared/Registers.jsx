// Finance registers for a fiscal year (Phase 8): obligations (approved expenses, paid and unpaid),
// disbursements (each payment by Disbursement Voucher), donations, and budget adjustments. Straight
// from the records; printable with the SK letterhead and exportable to Excel. Officials only.
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import { Printer, FileDown } from 'lucide-react';
import api from '../../lib/api';
import { pesoFixed as peso, cn } from '../../lib/utils';
import { escHtml, letterhead, printHtml } from '../../lib/reports';
import { PageHeader, Button, Select, Spinner, EmptyState, Table, THead, TBody, TR, TD, SortableTH, TablePagination } from '../../components/ui';
import TableTools from '../../components/ui/TableTools';
import useTableData from '../../lib/useTableData';

const CUR = new Date().getFullYear();
const day = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' }) : '');
const money = (n) => (n == null ? '' : peso(n));
// columns per register: [label, key, kind]
const REG = {
  obligations: { title: 'Register of obligations (approved expenses)', cols: [['Date approved', 'date', 'date'], ['Expense', 'title'], ['Program', 'program'], ['Account', 'account'], ['Amount', 'amount', 'money'], ['Paid', 'paid', 'money'], ['Unpaid', 'unpaid', 'money'], ['Status', 'status'], ['Approved by', 'approvedBy']] },
  disbursements: { title: 'Register of disbursements', cols: [['Date paid', 'date', 'date'], ['DV No.', 'dvNumber'], ['Paid by', 'mode'], ['Check / ref.', 'reference'], ['Payee', 'payee'], ['For', 'title'], ['Program', 'program'], ['Amount', 'amount', 'money'], ['Status', 'status']] },
  donations: { title: 'Register of donations', cols: [['Date', 'date', 'date'], ['Donor', 'donor'], ['Kind', 'kind'], ['What', 'what'], ['Value', 'value', 'money'], ['For', 'program'], ['Condition', 'condition'], ['Status', 'status'], ['Accepted (ref.)', 'accepted'], ['Acknowledged (ref.)', 'acknowledged']] },
  adjustments: { title: 'Register of budget adjustments', cols: [['Date', 'date', 'date'], ['Type', 'type'], ['Lines', 'lines'], ['Amount', 'amount', 'money'], ['SK Resolution', 'resolution'], ['Review', 'review'], ['Status', 'status'], ['Applied', 'appliedAt', 'date']] },
};
const show = (v, kind) => (kind === 'date' ? day(v) : kind === 'money' ? money(v) : String(v ?? ''));

export default function Registers() {
  const [type, setType] = useState('obligations');
  const [year, setYear] = useState(CUR);
  const q = useQuery({ queryKey: ['register', type, year], queryFn: async () => (await api.get(`/finance/registers/${type}`, { params: { year } })).data });
  const reg = REG[type];
  const rows = useMemo(() => q.data?.rows || [], [q.data]);
  const [search, setSearch] = useState('');
  const shown = useMemo(() => (!search.trim() ? rows : rows.filter((r) => reg.cols.map(([, k, kind]) => show(r[k], kind)).join(' ').toLowerCase().includes(search.trim().toLowerCase()))), [rows, search, reg]);
  const accessors = useMemo(() => Object.fromEntries(reg.cols.map(([, k, kind]) => [k, (r) => (kind === 'date' ? (r[k] ? new Date(r[k]) : null) : kind === 'money' ? r[k] ?? null : r[k] || null)])), [reg]);
  const table = useTableData(shown, { accessors, initialSort: { key: 'date', dir: 'asc' }, pageSize: 25 });

  const toExcel = () => {
    const head = reg.cols.map((c) => c[0]);
    const body = rows.map((r) => reg.cols.map(([, k, kind]) => (kind === 'money' ? r[k] ?? '' : show(r[k], kind))));
    const ws = XLSX.utils.aoa_to_sheet([['BARANGAY TAWIRAN · SANGGUNIANG KABATAAN'], [`${reg.title}, FY ${year}`], [], head, ...body, [], [`Total (${q.data.totalNote})`, q.data.total]]);
    ws['!cols'] = head.map(() => ({ wch: 18 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, type);
    XLSX.writeFile(wb, `${type}_register_FY${year}.xlsx`);
  };
  const toPrint = () => {
    const head = reg.cols.map((c) => `<th style="border:1px solid #333;padding:4px 5px;background:#eef2f7;text-align:left;">${escHtml(c[0])}</th>`).join('');
    const body = rows.map((r) => `<tr>${reg.cols.map(([, k, kind]) => `<td style="border:1px solid #333;padding:4px 5px;${kind === 'money' ? 'text-align:right;' : ''}">${escHtml(show(r[k], kind))}</td>`).join('')}</tr>`).join('');
    printHtml(`${reg.title} FY ${year}`, `${letterhead(`${reg.title.toUpperCase()}, FY ${year}`)}
      <table style="width:100%;border-collapse:collapse;font-size:10px;margin-top:8px;"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
      <p style="font-size:11px;margin-top:8px;"><b>Total (${escHtml(q.data.totalNote)}):</b> ${escHtml(money(q.data.total))}</p>
      <table style="width:100%;margin-top:36px;font-size:11px;"><tr><td>Prepared by:<br><br><br>______________________________<br>SK Treasurer</td><td>Noted by:<br><br><br>______________________________<br>SK Chairperson</td></tr></table>`);
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Finance registers" />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-surface2 p-1 [&>*]:shrink-0" role="tablist" aria-label="Register">
          {Object.entries(REG).map(([k, r]) => (
            <button key={k} type="button" role="tab" aria-selected={type === k} onClick={() => setType(k)}
              className={cn('min-h-[36px] whitespace-nowrap rounded-lg px-3 text-sm font-semibold', type === k ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>
              {r.title.replace('Register of ', '').replace(/^./, (c) => c.toUpperCase())}
            </button>
          ))}
        </div>
        <div className="flex items-end gap-2">
          <div className="w-28"><Select aria-label="Fiscal year" value={year} onChange={(e) => setYear(Number(e.target.value))}>{[CUR + 1, CUR, CUR - 1, CUR - 2].map((y) => <option key={y} value={y}>FY {y}</option>)}</Select></div>
          <Button variant="outline" disabled={!rows.length} onClick={toPrint}><Printer className="h-4 w-4" /> Print</Button>
          <Button variant="outline" disabled={!rows.length} onClick={toExcel}><FileDown className="h-4 w-4" /> Excel</Button>
        </div>
      </div>
      {q.isLoading ? <div className="flex justify-center py-16"><Spinner className="h-7 w-7 text-primary" /></div>
        : !rows.length ? <EmptyState title={`Nothing in this register for FY ${year}`} description="Entries appear here as they are recorded." />
        : (
          <>
            <TableTools q={search} onQ={setSearch} placeholder="Search this register…" count={`${shown.length} of ${rows.length}`} />
            <Table label={reg.title} stack footer={<TablePagination page={table.page} pageCount={table.pageCount} total={table.total} pageSize={table.pageSize} onPage={table.setPage} noun="entries" />}>
              <THead><TR>{reg.cols.map(([label, k, kind]) => <SortableTH key={label} sortKey={k} sort={table.sort} onSort={table.toggleSort} className={kind === 'money' ? 'text-right' : ''}>{label}</SortableTH>)}</TR></THead>
              <TBody>
                {table.pageRows.map((r, i) => (
                  <TR key={i}>{reg.cols.map(([label, k, kind]) => <TD key={label} label={label} className={kind === 'money' ? 'text-right tabular-nums' : ''}>{show(r[k], kind)}</TD>)}</TR>
                ))}
              </TBody>
            </Table>
            <p className="text-sm text-fg"><span className="font-semibold">Total: {money(q.data.total)}</span> <span className="text-muted">({q.data.totalNote})</span></p>
          </>
        )}
    </div>
  );
}
