// pages/shared/FinancePage.jsx — Funds & Expenses (money received and spent) for the Head Console and the SK Console.
// The year's plan (Annual Budget, appropriations by PPA) is on the Annual Budget page.
// One implementation; what a person can do follows the same rules as the API:
//   Chairperson  record/edit/void funds, approve/reject/void expenses, record expenses
//   Treasurer    record expenses
// Recording always goes through ONE dialog (DocumentScanner): upload/photo → read,
// or type it in. The manual RecordForm below is only for editing a fund.
//   Others       view only
// cspell:words Tawiran Barangay kabataan
import { useMemo, useState } from 'react';
import { useSearchParams, useLocation } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Wallet, TrendingUp, TrendingDown, Clock, Plus, Pencil, Ban, Check, X, History,
  ShieldCheck, ScanLine, FileText, Upload, Loader2, Eye, Paperclip, FolderKanban, Link2, AlertTriangle, Landmark } from 'lucide-react';
import api from '../../lib/api';
import { peso, cn, localDateInput } from '../../lib/utils';
import {
  PageHeader, Card, CardContent, CardHeader, CardTitle, Spinner, Badge, Button,
  Input, Textarea, Select, Modal, Table, THead, TBody, TR, TH, TD, SortableTH, TablePagination, EmptyState, StatCard,
} from '../../components/ui';
import { useAuth } from '../../context/auth-store';
import { useConfirm } from '../../context/confirm-store';
import { isHead, ROLES } from '../../lib/roles';
import useTableData from '../../lib/useTableData';
import { FUND_SOURCES, humanize, isPdfUrl } from '../../lib/finance';
import { uploadProof } from '../../lib/scanDocument';
import DocumentScanner from '../../components/finance/DocumentScanner';
import MoneySteps from '../../components/finance/MoneySteps';
import TotalsCheck from '../../components/finance/TotalsCheck';
import TableTools from '../../components/ui/TableTools';
import FundPpaSelect from '../../components/finance/FundPpaSelect';
import LedgerTable from '../../components/finance/LedgerTable';
import { useAnnualBudget } from '../../lib/budget';
import PpaPicker from '../../components/finance/PpaPicker';
import { EMPTY_PPA } from '../../lib/finance';
import RecordStamp from '../../components/ui/RecordStamp';
import MoneyHistory from '../../components/finance/MoneyHistory';
import { AnnualBudgetSummary } from '../../components/finance/AnnualBudgetPanel';
import ObjectSelect from '../../components/finance/ObjectSelect';
import { useBudgetRef, accountOf, accountLabel, CLASS_SHORT } from '../../lib/budget';
import ArchiveLink from '../../components/ui/ArchiveLink';
import { FILE_RULES, fileRuleText, fileProblem } from '../../lib/fileRules';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');

const FUND_ACCESSORS = { date: (f) => new Date(f.dateReceived), source: (f) => f.source, amount: (f) => f.amount };
const EXPENSE_ACCESSORS = { date: (e) => new Date(e.dateSpent), title: (e) => e.title, amount: (e) => e.amount, status: (e) => (e.isVoided ? 'voided' : e.status) };

export default function FinancePage() {
  const { user } = useAuth();
  const head = isHead(user?.role);
  const treasurer = user?.role === ROLES.TREASURER;
  // The Treasurer keeps the fund records (JMC No. 1 s. 2025 §4.3.5.7); the Chairperson records too
  const canRecordFund = head || treasurer;
  const canRecordExpense = head || treasurer;
  // Two-person control (the server checks the same): no one checks their own entry. The Chairperson
  // checks everyone else's; the Treasurer checks the Chairperson's.
  const mine = (by) => String(by?._id || by || '') === String(user?._id);
  const byHead = (by) => isHead(by?.role);
  const canCheck = (by) => !mine(by) && ((head && !byHead(by)) || (treasurer && byHead(by)));
  const canReview = (e) => e.status === 'pending' && !e.isVoided && canCheck(e.recordedBy);
  const canVerify = (f) => f.needsVerification === true && !f.isVoided && canCheck(f.recordedBy);
  const showExpenseActions = head || treasurer;

  const qc = useQueryClient();
  // ?tab=expenses opens straight to the approval list (dashboard links here)
  const [params] = useSearchParams();
  const [tab, setTab] = useState(() => (['overview', 'funds', 'expenses'].includes(params.get('tab')) ? params.get('tab') : 'overview'));
  // ?record=expense|fund (dashboard quick actions) opens the record dialog straight away
  const [scanner, setScanner] = useState(() => {
    const r = params.get('record');
    return (r === 'expense' && canRecordExpense) || (r === 'fund' && canRecordFund) ? r : null;
  }); // 'fund' | 'expense'
  const [form, setForm] = useState(null);       // { mode: 'fund'|'edit-fund'|'expense', data }
  const [reason, setReason] = useState(null);
  const [detail, setDetail] = useState(null);
  // search and filter above each table (Phase 9)
  const [fq, setFq] = useState('');
  const [ff, setFf] = useState('all');
  const [eq, setEq] = useState('');
  const [ef, setEf] = useState('all');
  const [linking, setLinking] = useState(null); // expense being linked to a PPA

  const summary = useQuery({ queryKey: ['fin-summary'], queryFn: async () => (await api.get('/finance/summary')).data });
  const ppaQ = useQuery({ queryKey: ['budget', 'overview'], queryFn: async () => (await api.get('/budget/overview')).data.programs || [] });
  const fundsQ = useQuery({ queryKey: ['fin-funds'], queryFn: async () => (await api.get('/finance/funds')).data });
  const expsQ = useQuery({ queryKey: ['fin-expenses'], queryFn: async () => (await api.get('/finance/expenses')).data });

  const refresh = () => ['fin-summary', 'fin-funds', 'fin-expenses', 'finance-summary', 'budget', 'annual-budget', 'budget-program', 'fin-ledger']
    .forEach((key) => qc.invalidateQueries({ queryKey: [key] }));

  const s = summary.data || {};
  const funds = useMemo(() => fundsQ.data?.funds || [], [fundsQ.data]);
  const expenses = useMemo(() => expsQ.data?.expenses || [], [expsQ.data]);
  const pendingCount = expenses.filter(canReview).length; // waiting for the Chairperson's review

  const has = (q, ...parts) => !q.trim() || parts.filter(Boolean).join(' ').toLowerCase().includes(q.trim().toLowerCase());
  const shownFunds = useMemo(() => funds.filter((f) => has(fq, f.source, f.referenceNumber, f.purpose, f.recordedBy?.firstName, f.recordedBy?.lastName)
    && (ff === 'all' || (ff === 'waiting' ? f.needsVerification === true : f.needsVerification !== true))), [funds, fq, ff]);
  const expState = (e) => (e.isVoided ? 'voided' : e.status === 'approved' ? (e.paymentTracked === true && unpaidOf(e) > 0 ? 'unpaid' : 'paid') : e.status);
  const shownExpenses = useMemo(() => expenses.filter((e) => has(eq, e.title, e.vendor, e.receiptNumber, e.program?.title, e.category)
    && (ef === 'all' || expState(e) === ef)), [expenses, eq, ef]);
  const fundTable = useTableData(shownFunds, { accessors: FUND_ACCESSORS, initialSort: { key: 'date', dir: 'desc' } });
  const expTable = useTableData(shownExpenses, { accessors: EXPENSE_ACCESSORS, initialSort: { key: 'date', dir: 'desc' } });

  const TABS = [
    { key: 'overview', label: 'Overview' },
    { key: 'funds', label: 'Funds', count: funds.length },
    { key: 'expenses', label: 'Expenses', count: expenses.length, alert: pendingCount },
  ];

  return (
    <>
      <PageHeader
        title="Funds & Expenses"
        actions={
          <>
            {canRecordFund && <Button variant="outline" onClick={() => setScanner('fund')}><Plus className="h-4 w-4" /> Record fund</Button>}
            {canRecordExpense && <Button onClick={() => setScanner('expense')}><Plus className="h-4 w-4" /> Record expense</Button>}
            <ArchiveLink tab={tab === 'funds' ? 'funds' : 'expenses'} />
            {!canRecordExpense && <Badge variant="default"><Eye className="h-3.5 w-3.5" /> View only</Badge>}
          </>
        }
      />

      <p className="mb-4 flex items-center gap-2 text-xs text-subtle">
        <ShieldCheck aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
        Nothing here is ever deleted: a wrong entry is voided with a reason, and every action is logged.
      </p>
      <TotalsCheck canFix={head} />

      <div className="mb-5 flex max-w-full gap-1 overflow-x-auto rounded-xl bg-surface2 p-1 [scrollbar-width:thin] [&>*]:shrink-0 [&>*]:whitespace-nowrap" role="tablist" aria-label="Finance sections">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={cn('inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors',
              tab === t.key ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>
            {t.label}
            {t.count != null && <span className="rounded bg-surface2 px-1.5 text-xs tabular-nums text-muted">{t.count}</span>}
            {t.alert > 0 && <span className="rounded bg-warning px-1.5 text-xs font-bold text-warning-fg" title={`${t.alert} waiting for approval`}>{t.alert}<span className="sr-only"> waiting for approval</span></span>}
          </button>
        ))}
      </div>

      {tab === 'overview' && (summary.isLoading ? <Center /> : <Overview canRecordFund={canRecordFund} onRecordFund={(initial) => setScanner({ kind: 'fund', initial })} s={s} head={head} ppas={ppaQ.data || []} onUnlinked={() => setTab('expenses')} onReview={() => setTab('expenses')} />)}

      {tab === 'funds' && (
        <>
          {!fundsQ.isLoading && funds.length > 0 && (
            <TableTools q={fq} onQ={setFq} placeholder="Search source, reference or purpose…" count={`${shownFunds.length} of ${funds.length}`}
              filter={{ label: 'Show funds', value: ff, onChange: setFf, options: [['all', 'All funds'], ['counted', 'Verified (counted)'], ['waiting', 'Waiting for verification']] }} />
          )}
          {fundsQ.isLoading ? <Center /> : funds.length === 0 ? (
            <EmptyState icon={Wallet} title="No funds recorded yet"
              description={canRecordFund ? 'Use “Record fund” at the top: add the deposit slip, check or transfer receipt, or type the details in.' : 'Funds appear here once the Chairperson records them.'} />
          ) : (
            <Table label="Funds" stack footer={<TablePagination {...pagerProps(fundTable)} noun="funds" />}>
              <THead><TR>
                <SortableTH sortKey="date" sort={fundTable.sort} onSort={fundTable.toggleSort}>Date</SortableTH>
                <SortableTH sortKey="source" sort={fundTable.sort} onSort={fundTable.toggleSort}>Source</SortableTH>
                <SortableTH sortKey="amount" sort={fundTable.sort} onSort={fundTable.toggleSort} className="text-right">Amount</SortableTH>
                <TH>Recorded by</TH>
                {(head || treasurer) && <TH className="text-right"><span className="sr-only">Actions</span></TH>}
              </TR></THead>
              <TBody>
                {fundTable.pageRows.map((f) => (
                  <TR key={f._id} className={f.isVoided ? 'opacity-60' : ''}>
                    <TD label="Date" className="whitespace-nowrap">{fmt(f.dateReceived)}</TD>
                    <TD label="Source">
                      <div className="font-semibold text-fg">{f.source}</div>
                      <div className="mt-0.5 flex flex-wrap items-center justify-end gap-1.5 text-xs text-subtle sm:justify-start">
                        {humanize(f.sourceType)}
                        {f.referenceNumber && <span>· Ref {f.referenceNumber}</span>}
                        {f.receiptPhoto && <a href={f.receiptPhoto} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"><Paperclip className="h-3 w-3" /> Proof</a>}
                        {f.editHistory?.length > 0 && <Badge variant="warning"><History className="h-3 w-3" /> Edited</Badge>}
                        {f.isVoided && <Badge variant="danger">Voided</Badge>}
                        {f.needsVerification && !f.isVoided && <Badge variant="warning">Not yet verified: not counted</Badge>}
                        {f.verifiedBy && <span>· Verified</span>}
                      </div>
                    </TD>
                    <TD label="Amount" className="text-right font-bold tabular-nums text-success">{peso(f.amount)}</TD>
                    <TD label="Recorded by" className="text-sm">{f.recordedBy?.firstName} {f.recordedBy?.lastName}
                      {f.updatedBy?.firstName && f.updatedAt && new Date(f.updatedAt) - new Date(f.createdAt) > 1000 && (
                        <span className="block text-xs text-subtle">Last changed by {f.updatedBy.firstName} {f.updatedBy.lastName}</span>
                      )}
                    </TD>
                    {(head || treasurer) && (
                      <TD className="text-right">
                        {!f.isVoided && (
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            {canVerify(f) && <TextAction label="Verify" title={`Verify the fund from ${f.source}`} icon={Check} tone="success" onClick={() => setReason({ kind: 'verify-fund', id: f._id })} />}
                            {head && <IconAction label={`Edit fund from ${f.source}`} icon={Pencil} onClick={() => setForm({ mode: 'edit-fund', data: f })} />}
                            {head && <IconAction label={`Void fund from ${f.source}`} icon={Ban} tone="danger" onClick={() => setReason({ kind: 'void-fund', id: f._id })} />}
                          </div>
                        )}
                      </TD>
                    )}
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </>
      )}

      {tab === 'expenses' && (
        <>
          {!expsQ.isLoading && expenses.length > 0 && (
            <TableTools q={eq} onQ={setEq} placeholder="Search expense, seller, receipt No. or program…" count={`${shownExpenses.length} of ${expenses.length}`}
              filter={{ label: 'Show expenses', value: ef, onChange: setEf, options: [['all', 'All expenses'], ['pending', 'Waiting for approval'], ['unpaid', 'Approved, not fully paid'], ['paid', 'Approved and paid'], ['rejected', 'Rejected'], ['voided', 'Voided']] }} />
          )}
          {expsQ.isLoading ? <Center /> : expenses.length === 0 ? (
            <EmptyState icon={TrendingDown} title="No expenses recorded yet"
              description={canRecordExpense ? 'Use “Record expense” at the top: add the receipt and the items, total and date are filled in for you.' : 'Recorded expenses appear here.'} />
          ) : (
            <Table label="Expenses" stack footer={<TablePagination {...pagerProps(expTable)} noun="expenses" />}>
              <THead><TR>
                <SortableTH sortKey="date" sort={expTable.sort} onSort={expTable.toggleSort}>Date</SortableTH>
                <SortableTH sortKey="title" sort={expTable.sort} onSort={expTable.toggleSort}>Expense</SortableTH>
                <SortableTH sortKey="amount" sort={expTable.sort} onSort={expTable.toggleSort} className="text-right">Amount</SortableTH>
                <SortableTH sortKey="status" sort={expTable.sort} onSort={expTable.toggleSort}>Status</SortableTH>
                {showExpenseActions && <TH className="text-right"><span className="sr-only">Actions</span></TH>}
              </TR></THead>
              <TBody>
                {expTable.pageRows.map((e) => (
                  <TR key={e._id} className={e.isVoided ? 'opacity-60' : ''}>
                    <TD label="Date" className="whitespace-nowrap">{fmt(e.dateSpent)}</TD>
                    <TD label="Expense">
                      <button type="button" className="text-right sm:text-left" onClick={() => setDetail(e)}>
                        <span className="block font-semibold text-fg hover:text-primary hover:underline">{e.title}</span>
                        <span className="mt-0.5 flex flex-wrap items-center justify-end gap-1.5 text-xs text-subtle sm:justify-start">
                          {humanize(e.category)}{e.vendor ? ` · ${e.vendor}` : ''}

                          {e.items?.length > 0 && <Badge variant="info">{e.items.length} {e.items.length === 1 ? 'item' : 'items'}</Badge>}
                          {e.source === 'scanned' && <Badge variant="default"><ScanLine className="h-3 w-3" /> Scanned</Badge>}
                        </span>
                      </button>
                      {e.program?.title
                        ? <div className="mt-1 flex items-center justify-end gap-1 text-xs text-muted sm:justify-start"><FolderKanban aria-hidden="true" className="h-3 w-3 shrink-0 text-primary" /><span className="truncate">{[e.program.title, e.project?.title, e.activity?.title].filter(Boolean).join(' › ')}</span>{e.budgetClass && <Badge variant="default">{CLASS_SHORT[e.budgetClass]}</Badge>}</div>
                        : !e.isVoided && e.status !== 'rejected' && <div className="mt-1 flex items-center justify-end gap-1 text-xs font-semibold text-warning sm:justify-start"><AlertTriangle aria-hidden="true" className="h-3 w-3" /> No program yet (needed before approval)</div>}
                      {!e.receiptPhoto && e.status === 'pending' && !e.isVoided && <div className="mt-1 flex items-center justify-end gap-1 text-xs font-semibold text-warning sm:justify-start"><AlertTriangle aria-hidden="true" className="h-3 w-3" /> No receipt yet (needed before approval)</div>}
                      {!e.budgetClass && !e.isVoided && e.status !== 'rejected' && <div className="mt-1 flex items-center justify-end gap-1 text-xs font-semibold text-warning sm:justify-start"><AlertTriangle aria-hidden="true" className="h-3 w-3" /> What was bought: not set yet (needed before approval)</div>}
                      {e.status === 'rejected' && e.rejectionReason && <div className="mt-1 text-xs text-danger">Rejected: {e.rejectionReason}</div>}
                    </TD>
                    <TD label="Amount" className="text-right font-bold tabular-nums text-danger">{peso(e.amount)}</TD>
                    <TD label="Status"><div className="flex flex-wrap justify-end gap-1 sm:justify-start"><StatusBadge status={e.isVoided ? 'voided' : e.status} />{e.status === 'approved' && !e.isVoided && e.paymentTracked === true && (unpaidOf(e) === 0 ? <Badge variant="success">Paid</Badge> : <Badge variant="warning">Unpaid {peso(unpaidOf(e))}</Badge>)}</div></TD>
                    {showExpenseActions && (
                      <TD className="text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {e.status === 'pending' && !e.isVoided && !canReview(e) && (
                            <span className="text-xs text-muted">{byHead(e.recordedBy) ? 'For the Treasurer to approve' : 'For the Chairperson to approve'}</span>
                          )}
                          {canReview(e) && (
                            <>
                              <TextAction label="Approve" title={`Approve ${e.title}`} icon={Check} tone="success" onClick={() => setReason({ kind: 'approve', id: e._id })} />
                              <TextAction label="Reject" title={`Reject ${e.title}`} icon={X} tone="danger" onClick={() => setReason({ kind: 'reject', id: e._id })} />
                            </>
                          )}
                          {/* an approved expense keeps its charge; only a missing program or account can be filled in */}
                          {head && !e.isVoided && e.status !== 'rejected' && !(e.status === 'approved' && e.program && e.budgetClass) && (
                            <TextAction label={e.program && e.budgetClass ? 'Change program' : 'Charge to program'} title={`${e.program && e.budgetClass ? 'Change the program or what was bought for' : 'Choose the program and what was bought for'} ${e.title}`} icon={Link2} onClick={() => setLinking(e)} />
                          )}
                          {head && e.status === 'approved' && !e.isVoided && (
                            <TextAction label="Void" title={`Void ${e.title}`} icon={Ban} tone="danger" onClick={() => setReason({ kind: 'void-expense', id: e._id })} />
                          )}
                        </div>
                      </TD>
                    )}
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </>
      )}

      {form && <RecordForm modal={form} onClose={() => setForm(null)} onDone={() => { setForm(null); refresh(); }} />}
      {reason && <ReasonModal state={reason} onClose={() => setReason(null)} onDone={() => { setReason(null); refresh(); }} />}
      {detail && <ExpenseDetail expense={detail} onClose={() => setDetail(null)} canAttach={canRecordExpense} onAttached={(x) => { refresh(); setDetail((d) => ({ ...d, receiptPhoto: x.receiptPhoto })); }}
        canPay={head || treasurer} canVoidPayment={head} onPaid={(x) => { refresh(); setDetail((d) => ({ ...d, payments: x.payments })); }} />}
      {scanner && <DocumentScanner open kind={scanner.kind || scanner} initial={scanner.initial || null} onClose={() => setScanner(null)} onDone={refresh} />}
      {linking && <LinkPpaModal expense={linking} onClose={() => setLinking(null)} onDone={() => { setLinking(null); refresh(); }} />}
    </>
  );
}

const pagerProps = (t) => ({ page: t.page, pageCount: t.pageCount, total: t.total, pageSize: t.pageSize, onPage: t.setPage });

function Center() {
  return <div className="flex justify-center rounded-xl border border-border bg-surface py-16" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div>;
}

// The pending-expense decisions get words, not only an icon
function TextAction({ label, title, icon, tone, onClick }) {
  const Icon = icon;
  const tones = { danger: 'border-danger/30 text-danger hover:bg-danger/10', success: 'border-success/40 text-success hover:bg-success/10', plain: 'border-border text-fg hover:bg-surface2' };
  return (
    <button type="button" onClick={onClick} aria-label={title} title={title}
      className={cn('inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold transition-colors', tones[tone || 'plain'])}>
      <Icon aria-hidden="true" className="h-4 w-4" />{label}
    </button>
  );
}

function IconAction({ label, icon, tone, onClick }) {
  const Icon = icon;
  const tones = { danger: 'text-danger hover:bg-danger/10', success: 'text-success hover:bg-success/10' };
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label}
      className={cn('flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface2 hover:text-fg', tones[tone])}>
      <Icon aria-hidden="true" className="h-4 w-4" />
    </button>
  );
}

function StatusBadge({ status }) {
  const map = { pending: 'warning', approved: 'success', rejected: 'danger', voided: 'default' };
  return <Badge variant={map[status] || 'default'}>{humanize(status)}</Badge>;
}

/* Overview: headline numbers + where money comes from and goes */
// The Annual Budget is the plan; Funds & Expenses is the cash. When the year's budget lists money but
// none has been recorded as received, say so — and offer to record the SK Fund in one step.
function FundsToRecord({ canRecordFund, onRecordFund }) {
  const year = new Date().getFullYear();
  const q = useAnnualBudget(year);
  const a = q.data;
  if (!a?.annualBudget || !(a.available > 0)) return null;
  const left = Math.max(0, Math.round((a.available - (a.received || 0)) * 100) / 100);
  if (left <= 0) return null;
  const none = !(a.received > 0);
  const ab = a.annualBudget;
  const share = ab.tenPercentShare || a.available;
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-primary/30 bg-primary/[0.06] px-5 py-4 sm:flex-row sm:items-center">
      <Landmark aria-hidden="true" className="h-6 w-6 shrink-0 text-primary" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold text-fg">
          {none ? `No money from the ${year} SK Fund (${peso(a.available)}) is recorded as received yet.`
            : `${peso(a.received)} of the ${peso(a.available)} SK Fund for ${year} is recorded as received.`}
        </p>
        <p className="mt-0.5 text-muted">Record it when the barangay releases it{none ? ', all at once or in parts' : ''}.</p>
      </div>
      {canRecordFund && (
        <Button className="shrink-0" onClick={() => onRecordFund({
          source: `SK Fund (10% of the Barangay General Fund), FY ${year}`,
          sourceType: 'barangay_allocation',
          amount: String(none ? share : left),
          purpose: `SK Fund for FY ${year} (Annual Budget)`,
        })}>
          <Plus className="h-4 w-4" /> {none ? 'Record the SK Fund' : 'Record the rest'}
        </Button>
      )}
    </div>
  );
}

function Overview({ s, head, ppas = [], onUnlinked, canRecordFund = false, onRecordFund, onReview }) {
  const { pathname } = useLocation();
  const funded = s.totalFunds || 0;
  const spent = s.totalExpenses || 0;
  const waiting = s.pendingExpenses?.count || 0;
  return (
    <div className="space-y-6">
      <MoneySteps base={pathname.startsWith('/admin') ? '/admin' : '/sk'} ppas={ppas} funded={funded} spent={spent} pending={waiting} />
      {canRecordFund && <FundsToRecord canRecordFund={canRecordFund} onRecordFund={onRecordFund} />}
      {waiting > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-gold/70 bg-gold/15 px-5 py-3.5 sm:flex-row sm:items-center">
          <Clock aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" />
          <p className="min-w-0 flex-1 text-sm text-fg">
            <span className="font-semibold">{waiting} expense{waiting === 1 ? '' : 's'} ({peso(s.pendingExpenses?.total || 0)}) waiting for {head ? 'your' : 'the Chairperson’s'} approval.</span>
            <span className="block text-muted">{head ? 'They count once you approve them.' : 'They count once the Chairperson approves them.'}</span>
          </p>
          <Button size="sm" variant={head ? 'primary' : 'outline'} className="shrink-0 self-start sm:self-auto" onClick={onReview}>{head ? 'Review' : 'See them'}</Button>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Money received" value={peso(funded)} icon={TrendingUp} tone="success" hint="Every fund recorded as received" />
        <StatCard label="Spent" value={peso(spent)} icon={TrendingDown} tone="danger" hint="Approved expenses only" />
        <StatCard label="Cash on hand" value={peso(s.balance || 0)} icon={Wallet} tone="primary" hint={s.unpaid > 0 ? `${peso(s.unpaid)} of it is owed on approved expenses not yet paid` : 'Money the SK has right now'} />
      </div>

      <AnnualBudgetSummary to={pathname.startsWith('/admin') ? '/admin/budget' : '/sk/budget'} />

      <UnchargedSpending ppas={ppas} totalSpent={spent} onUnlinked={onUnlinked} />

      {/* every peso in and out, in order, with the cash on hand after each (the former Ledger tab) */}
      <section aria-labelledby="money-trail">
        <h2 id="money-trail" className="mb-1 text-lg font-bold text-fg">Money in and out</h2>
        <LedgerTable totals={false} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Breakdown title="Where the money came from" rows={s.fundsBySource} empty="No money recorded yet." unit="record" tone="bg-success" />
        <Breakdown title="What the money was spent on" rows={s.expensesByCategory} empty="No approved expenses yet." unit="item" tone="bg-primary" />
      </div>
    </div>
  );
}

function Breakdown({ title, rows = [], empty, unit, tone }) {
  const max = Math.max(1, ...rows.map((r) => r.total || 0));
  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {rows.length === 0 ? <p className="text-sm text-muted">{empty}</p> : rows.map((r) => (
          <div key={r._id}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium text-fg">{humanize(r._id)}</span>
              <span className="font-semibold tabular-nums text-fg">{peso(r.total)}</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface2" aria-hidden="true">
              <div className={cn('h-full rounded-full', tone)} style={{ width: `${Math.max(3, (r.total / max) * 100)}%` }} />
            </div>
            <p className="mt-1 text-xs text-subtle">{r.count} {unit}{r.count === 1 ? '' : 's'}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

// An expense waiting for approval without its receipt: attach it here (approval needs one)
function AttachReceipt({ expense, onAttached }) {
  const [busy, setBusy] = useState(false);
  const pick = async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    const bad = fileProblem(file, FILE_RULES.receipt);
    if (bad) { toast.error(bad); return; }
    setBusy(true);
    try {
      const url = await uploadProof(file);
      const { data } = await api.put(`/finance/expenses/${expense._id}/receipt`, { receiptPhoto: url });
      toast.success(data.message || 'Receipt attached.');
      onAttached(data.expense);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Upload failed.');
    } finally { setBusy(false); }
  };
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning/10 p-3 sm:flex-row sm:items-center">
      <p className="flex-1 text-sm text-fg">
        <span className="font-semibold">No receipt yet.</span> The Chairperson can approve this expense only after its receipt or proof of payment is attached.
        <span className="mt-0.5 block text-xs text-muted">{fileRuleText(FILE_RULES.receipt)}</span>
      </p>
      <label className={cn('inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-3.5 text-sm font-semibold text-primary-fg hover:brightness-110', busy && 'pointer-events-none opacity-60')}>
        <Paperclip className="h-4 w-4" /> {busy ? 'Uploading…' : 'Attach receipt'}
        <input type="file" accept={FILE_RULES.receipt.accept} className="sr-only" aria-label="Attach the receipt" onChange={pick} disabled={busy} />
      </label>
    </div>
  );
}

function ExpenseDetail({ expense: e, onClose, canAttach = false, onAttached, canPay = false, canVoidPayment = false, onPaid }) {
  return (
    <Modal open onClose={onClose} size="md" title={e.title}
      description={`${humanize(e.category)}${e.vendor ? ` · ${e.vendor}` : ''} · ${fmt(e.dateSpent)}`}
      footer={<Button variant="outline" onClick={onClose}>Close</Button>}>
      <div className="space-y-4">
        {!e.receiptPhoto && e.status === 'pending' && !e.isVoided && (canAttach
          ? <AttachReceipt expense={e} onAttached={onAttached} />
          : <p className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm text-fg">No receipt yet. It must be attached before this expense can be approved.</p>)}
        {e.receiptPhoto && (isPdfUrl(e.receiptPhoto)
          ? <a href={e.receiptPhoto} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-semibold text-primary hover:bg-surface2"><FileText className="h-4 w-4" /> View receipt (PDF)</a>
          : <a href={e.receiptPhoto} target="_blank" rel="noreferrer"><img src={e.receiptPhoto} alt="Receipt" className="max-h-72 w-full rounded-lg border border-border bg-surface2 object-contain" /></a>)}
        <dl className="grid grid-cols-2 gap-3 text-sm">
          {e.receiptNumber && <div><dt className="text-xs text-subtle">Receipt no.</dt><dd className="font-medium text-fg">{e.receiptNumber}</dd></div>}
          <div><dt className="text-xs text-subtle">Status</dt><dd><StatusBadge status={e.isVoided ? 'voided' : e.status} /></dd></div>
          {e.recordedBy && <div><dt className="text-xs text-subtle">Recorded by</dt><dd className="font-medium text-fg">{e.recordedBy.firstName} {e.recordedBy.lastName}</dd></div>}
          <div className="col-span-2"><dt className="text-xs text-subtle">PPA</dt><dd className="font-medium text-fg">{e.program?.title ? [e.program.title, e.project?.title, e.activity?.title].filter(Boolean).join(' › ') : <span className="text-warning">Not charged to a PPA</span>}</dd></div>
          <ObjectRow code={e.objectCode} />
        </dl>
        <Payments expense={e} canPay={canPay} canVoid={canVoidPayment} onChanged={onPaid} />
        <RecordStamp record={e} />
        <MoneyHistory history={e.statusHistory} />
        {e.items?.length > 0 ? (
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-subtle">Breakdown</p>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {e.items.map((it, i) => (
                <li key={i} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="text-fg">{it.description || 'Item'}{it.quantity > 1 && <span className="text-subtle"> × {it.quantity}</span>}</span>
                  <span className="font-semibold tabular-nums text-fg">{peso(it.amount)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : <p className="text-sm text-muted">No itemized breakdown for this expense.</p>}
        <div className="flex items-center justify-between border-t border-border pt-3">
          <span className="text-sm font-semibold text-muted">Total</span>
          <span className="text-lg font-bold tabular-nums text-fg">{peso(e.amount)}</span>
        </div>
      </div>
    </Modal>
  );
}

/* Attach a receipt / proof document (no reading) */
function ProofField({ value, onChange, hint }) {
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const bad = fileProblem(file, FILE_RULES.receipt);
    if (bad) { toast.error(bad); return; }
    setBusy(true);
    try { onChange(await uploadProof(file)); toast.success('Document attached.'); }
    catch (err) { toast.error(err.response?.data?.message || 'Upload failed.'); }
    finally { setBusy(false); }
  };
  return (
    <div>
      <p className="label">Receipt / proof document <span className="font-normal text-subtle">(optional)</span></p>
      {value ? (
        <div className="flex items-center gap-3 rounded-xl border border-border p-3">
          {isPdfUrl(value)
            ? <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-surface2 text-primary"><FileText className="h-5 w-5" /></span>
            : <img src={value} alt="" className="h-12 w-12 rounded-lg object-cover" />}
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-success"><Check className="h-4 w-4" /> Attached</p>
            <a href={value} target="_blank" rel="noreferrer" className="text-xs font-semibold text-primary hover:underline">View</a>
          </div>
          <Button type="button" variant="ghost" size="sm" className="text-danger hover:bg-danger/10" onClick={() => onChange('')}>Remove</Button>
        </div>
      ) : (
        <label className={cn('flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 py-3 text-sm font-semibold text-primary transition-colors hover:bg-primary/5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary', busy && 'pointer-events-none opacity-60')}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} {busy ? 'Uploading…' : 'Attach photo or PDF'}
          <input type="file" accept={FILE_RULES.receipt.accept} className="sr-only" aria-label="Choose a receipt photo or PDF" onChange={pick} disabled={busy} />
        </label>
      )}
      {!value && <p className="mt-1.5 text-xs text-subtle">{fileRuleText(FILE_RULES.receipt)}</p>}
      {hint && <p className="mt-1.5 text-xs text-subtle">{hint}</p>}
    </div>
  );
}

/* Edit an existing fund (new funds and expenses are recorded through DocumentScanner) */
function RecordForm({ modal, onClose, onDone }) {
  const d = modal.data || {};
  const [form, setForm] = useState({
    source: d.source || '', sourceType: d.sourceType || 'barangay_allocation',
    amount: d.amount ?? '', referenceNumber: d.referenceNumber || '',
    purpose: d.purpose || '', notes: d.notes || '', receiptPhoto: d.receiptPhoto || '',
    program: d.program?._id || d.program || '',
  });
  const on = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const m = useMutation({
    mutationFn: (payload) => api.put(`/finance/funds/${d._id}`, payload),
    onSuccess: (r) => { toast.success(r.data.message || 'Saved.'); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });

  const submit = (e) => {
    e.preventDefault();
    if (m.isPending) return; // no double submit
    // amount, date and source stay as recorded; only describing details are sent
    m.mutate({ referenceNumber: form.referenceNumber, purpose: form.purpose, notes: form.notes, receiptPhoto: form.receiptPhoto, program: form.program });
  };

  return (
    <Modal open onClose={onClose} size="lg"
      title="Edit fund"
      description="The amount, date and source stay as recorded. To correct them, void this fund and record it again."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={submit}>Save</Button></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Received from" name="source" value={form.source} onChange={on} disabled />
          <Select label="Source type" name="sourceType" value={form.sourceType} onChange={on} disabled>
            {FUND_SOURCES.map((so) => <option key={so.value} value={so.value}>{so.label}</option>)}
          </Select>
          <Input label="Amount (₱)" name="amount" type="number" step="0.01" min="0" value={form.amount} onChange={on} disabled />
          <Input label="Reference no." name="referenceNumber" value={form.referenceNumber} onChange={on} hint="Check, OR, deposit or transaction number" />
          <Input label="Purpose / reason" name="purpose" value={form.purpose} onChange={on} />
        </div>
        <FundPpaSelect value={form.program} onChange={(v) => setForm((f) => ({ ...f, program: v }))} />
        <Textarea label="Notes" name="notes" value={form.notes} onChange={on} rows={2} />
        <ProofField value={form.receiptPhoto} onChange={(v) => setForm((f) => ({ ...f, receiptPhoto: v }))} hint="Replace or add the deposit slip, check, transfer receipt or acknowledgement receipt." />

        <MoneyHistory history={d.statusHistory} />
        {d.editHistory?.length > 0 && (
          <div className="rounded-xl border border-warning/30 bg-warning/10 p-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-warning"><History className="h-4 w-4" /> Edit history</p>
            <ul className="space-y-1 text-xs text-fg">
              {d.editHistory.map((h, i) => <li key={i}>{fmt(h.editedAt)}: {h.changes || 'edited'}</li>)}
            </ul>
          </div>
        )}
      </form>
    </Modal>
  );
}

function ReasonModal({ state, onClose, onDone }) {
  const [text, setText] = useState('');
  const needsReason = state.kind !== 'approve' && state.kind !== 'verify-fund';
  const cfg = {
    approve: { title: 'Approve expense', verb: 'Approve', run: (id) => api.put(`/finance/expenses/${id}/approve`) },
    reject: { title: 'Reject expense', verb: 'Reject', run: (id, r) => api.put(`/finance/expenses/${id}/reject`, { reason: r }) },
    'void-expense': { title: 'Void expense', verb: 'Void', run: (id, r) => api.put(`/finance/expenses/${id}/void`, { reason: r }) },
    'void-fund': { title: 'Void fund', verb: 'Void', run: (id, r) => api.put(`/finance/funds/${id}/void`, { reason: r }) },
    'verify-fund': { title: 'Verify fund received', verb: 'Verify', run: (id) => api.put(`/finance/funds/${id}/verify`) },
  }[state.kind];

  const m = useMutation({
    mutationFn: () => cfg.run(state.id, text.trim()),
    onSuccess: (r) => { toast.success(r.data.message || 'Done.'); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });

  return (
    <Modal open onClose={onClose} title={cfg.title}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant={state.kind === 'approve' || state.kind === 'verify-fund' ? 'primary' : 'danger'} loading={m.isPending}
          disabled={needsReason && !text.trim()} onClick={() => m.mutate()}>{cfg.verb}</Button></>}>
      {needsReason
        ? <Textarea label="Reason (required)" value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="State the reason. It is saved in the Audit Logs." />
        : state.kind === 'verify-fund'
          ? <p className="text-sm text-muted">Check the proof (deposit slip, check or receipt) against the amount first. Once verified, it counts as money received. This action is logged.</p>
          : <p className="text-sm text-muted">Approving counts this expense against the program’s budget. This action is logged.</p>}
      {state.kind?.startsWith('void') && <p className="mt-3 text-xs text-muted">The voided record moves to the Archive, where it can be restored.</p>}
    </Modal>
  );
}

/* Approved spending charged to no PPA (approved before the budget checks), so it can be fixed */
function UnchargedSpending({ ppas, totalSpent, onUnlinked }) {
  const linked = ppas.reduce((n, p) => n + (p.spent || 0), 0);
  const unlinked = Math.max(0, totalSpent - linked);
  if (unlinked <= 0) return null;
  return (
    <button type="button" onClick={onUnlinked}
      className="flex w-full items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-left text-sm transition-colors hover:bg-warning/15">
      <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
      <span><span className="font-semibold text-fg">Not charged to any program: {peso(unlinked)}</span>
        <span className="block text-xs text-muted">Approved before programs were required, so it isn’t counted in any program’s budget. Open Expenses and use Charge to program on each one.</span></span>
    </button>
  );
}

/* Chairperson links an expense (often an older one) to the PPA it was spent on */
function LinkPpaModal({ expense: e, onClose, onDone }) {
  const [ppa, setPpa] = useState({
    program: e.program?._id || e.program || '', project: e.project?._id || e.project || '', activity: e.activity?._id || e.activity || '',
  });
  const [objectCode, setObjectCode] = useState(e.objectCode || '');
  const m = useMutation({
    mutationFn: () => api.put(`/finance/expenses/${e._id}/ppa`, { ...ppa, objectCode }),
    onSuccess: (r) => { toast.success(r.data.message || 'Saved.'); onDone(); },
    onError: (err) => toast.error(err.response?.data?.message || 'Could not save.'),
  });
  const unchanged = String(ppa.program) === String(e.program?._id || e.program || '')
    && String(ppa.project) === String(e.project?._id || e.project || '')
    && String(ppa.activity) === String(e.activity?._id || e.activity || '')
    && objectCode === (e.objectCode || '');
  return (
    <Modal open onClose={onClose} size="lg" title="Charge expense to a PPA"
      description={`${e.title} · ${peso(e.amount)} · ${fmt(e.dateSpent)}`}
      footer={<>
        {e.program && <Button variant="ghost" className="mr-auto" onClick={() => setPpa(EMPTY_PPA)}>Clear</Button>}
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button loading={m.isPending} disabled={unchanged} onClick={() => m.mutate()}><Link2 className="h-4 w-4" /> Save</Button>
      </>}>
      <div className="space-y-3">
        <PpaPicker value={ppa} onChange={setPpa} hint={false} />
        <ObjectSelect value={objectCode} onChange={setObjectCode} blankHint="Needed before you approve it: it decides which part of the program’s budget pays for it." />
        <p className="text-xs text-subtle">{e.status === 'approved' ? 'It counts against this program right away, so it must fit what is left of the program’s budget.' : 'It counts against this program once you approve it, if it fits what is left of the program’s budget.'} The change is recorded in the Audit Logs.</p>
      </div>
    </Modal>
  );
}

/* The expense's object of expenditure, with its account code and class */
function ObjectRow({ code }) {
  const ref = useBudgetRef();
  const a = accountOf(ref.data, code);
  return (
    <div className="col-span-2"><dt className="text-xs text-subtle">Object of expenditure</dt>
      <dd className="font-medium text-fg">{a ? <>{accountLabel(a)} <Badge variant="default">{CLASS_SHORT[a.cls]}</Badge></> : <span className="text-warning">Not set</span>}</dd></div>
  );
}

/* Payments of an approved expense (audit F-06): each one through a Disbursement Voucher (JMC No. 1
   s. 2025 §4.3.5.3). The Treasurer or Chairperson records them; a wrong one is voided and kept. */
const MODE_WORD = { cash: 'Cash', check: 'Check', transfer: 'Bank transfer' };
const unpaidOf = (e) => Math.max(0, Math.round((e.amount - (e.payments || []).filter((p) => !p.voided).reduce((s, p) => s + p.amount, 0)) * 100) / 100);

function Payments({ expense: e, canPay, canVoid, onChanged }) {
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [voiding, setVoiding] = useState(null);
  const [reason, setReason] = useState('');
  const today = localDateInput(); // the date in the Philippines, not UTC
  const left = unpaidOf(e);
  const [form, setForm] = useState({ dvNumber: '', date: today, amount: String(left || ''), mode: 'check', reference: '', payee: e.vendor || '' });
  const set = (k) => (ev) => setForm((f) => ({ ...f, [k]: ev.target.value }));
  const add = useMutation({
    mutationFn: () => api.post(`/finance/expenses/${e._id}/payments`, { ...form, amount: Number(form.amount) }),
    onSuccess: (r) => { toast.success(r.data.message); setOpen(false); onChanged(r.data.expense); },
    onError: (err) => toast.error(err.response?.data?.message || 'Could not record the payment.'),
  });
  const vd = useMutation({
    mutationFn: () => api.put(`/finance/expenses/${e._id}/payments/${voiding}/void`, { reason: reason.trim() }),
    onSuccess: (r) => { toast.success(r.data.message); setVoiding(null); setReason(''); onChanged(r.data.expense); },
    onError: (err) => toast.error(err.response?.data?.message || 'Could not void the payment.'),
  });
  if (e.status !== 'approved' || e.isVoided) return null;
  if (e.paymentTracked !== true) return <p className="text-xs text-subtle">Approved before payments were tracked; it counts as paid.</p>;
  const payments = e.payments || [];
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Payments</p>
        <Badge variant={left === 0 ? 'success' : payments.some((p) => !p.voided) ? 'warning' : 'default'}>{left === 0 ? 'Fully paid' : `Unpaid ${peso(left)}`}</Badge>
      </div>
      {payments.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border text-sm">
          {payments.map((p) => (
            <li key={p._id} className={cn('px-3 py-2', p.voided && 'opacity-60')}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className={cn('font-semibold text-fg', p.voided && 'line-through')}>DV No. {p.dvNumber} · {MODE_WORD[p.mode]}{p.reference ? ` ${p.reference}` : ''}</p>
                  <p className="text-xs text-subtle">{fmt(p.date)}{p.payee ? ` · to ${p.payee}` : ''}{p.voided ? ` · Voided: ${p.voidReason}` : ''}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-semibold tabular-nums text-fg">{peso(p.amount)}</span>
                  {canVoid && !p.voided && <Button size="sm" variant="ghost" onClick={() => setVoiding(p._id)}>Void</Button>}
                </div>
              </div>
              {voiding === p._id && (
                <div className="mt-2 space-y-2">
                  <Textarea label="Why is this payment voided?" rows={2} value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder="e.g. Wrong voucher number; paid again under DV No. 2026-03-002" />
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="ghost" onClick={() => { setVoiding(null); setReason(''); }}>Cancel</Button>
                    <Button size="sm" variant="danger" loading={vd.isPending} disabled={reason.trim().length < 5} onClick={() => vd.mutate()}>Void payment</Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {canPay && left > 0 && !open && <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Record payment</Button>}
      {open && (
        <div className="space-y-3 rounded-xl border border-border p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Disbursement Voucher No." value={form.dvNumber} onChange={set('dvNumber')} placeholder="e.g. 2026-03-001" />
            <Input label="Date paid" type="date" max={today} value={form.date} onChange={set('date')} />
            <Input label="Amount paid (₱)" type="number" min="0" step="0.01" inputMode="decimal" value={form.amount} onChange={set('amount')} hint={`Unpaid: ${peso(left)}`} />
            <Select label="Paid by" value={form.mode} onChange={set('mode')}>
              <option value="check">Check</option>
              <option value="transfer">Bank transfer</option>
              <option value="cash">Cash</option>
            </Select>
            {form.mode !== 'cash' && <Input label={form.mode === 'check' ? 'Check No.' : 'Transfer reference'} value={form.reference} onChange={set('reference')} />}
            <Input label="Paid to" value={form.payee} onChange={set('payee')} placeholder="e.g. the supplier" />
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button size="sm" loading={add.isPending} disabled={!form.dvNumber.trim() || !(Number(form.amount) > 0) || (form.mode !== 'cash' && !form.reference.trim())}
              onClick={async () => { if (await confirm({ title: 'Record this payment?', message: 'Check it against the Disbursement Voucher. A wrong payment can only be voided later, with a reason.', confirmLabel: 'Record payment',
                details: [['DV No.', form.dvNumber], ['Date paid', fmt(form.date)], ['Amount', peso(Number(form.amount))], ['Paid by', MODE_WORD[form.mode]], ['Reference', form.mode === 'cash' ? '' : form.reference], ['Paid to', form.payee], ['Still unpaid after this', peso(Math.max(0, left - Number(form.amount)))]] })) add.mutate(); }}>Save payment</Button>
          </div>
        </div>
      )}
    </div>
  );
}
