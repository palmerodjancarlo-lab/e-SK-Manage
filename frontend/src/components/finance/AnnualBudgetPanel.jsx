// The fiscal year's Annual Budget, laid out like the SK's own form:
//   Part I beginning balance + Part II receipts = funds available for appropriation,
//   Part III appropriations by class (PS / MOOE / CO), unappropriated balance,
//   and Part IV what is left once spending is counted (ending balance).
// The Treasurer prepares it and the Chairperson approves it; the 25% PS and 15% training limits are
// shown, with what they are taken from (a setting the Chairperson changes once confirmed).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Pencil, FileText, ExternalLink, Paperclip, AlertTriangle, CheckCircle2, Landmark, BadgeCheck, ChevronRight } from 'lucide-react';
import api from '../../lib/api';
import { pesoFixed as peso, cn } from '../../lib/utils';
import { useAnnualBudget, CLASS_ORDER, CLASS_SHORT, CLASS_PLAIN } from '../../lib/budget';
import { Card, CardContent, Button, Input, Select, Textarea, Modal, Spinner, Badge } from '../ui';
import { FILE_RULES, fileRuleText, fileProblem } from '../../lib/fileRules';

const CUR = new Date().getFullYear();
const YEARS = [CUR + 1, CUR, CUR - 1, CUR - 2];

function Line({ label, value, strong, tone, indent }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3 py-1.5', indent && 'pl-4')}>
      <dt className={cn('text-sm', strong ? 'font-semibold text-fg' : 'text-muted')}>{label}</dt>
      <dd className={cn('whitespace-nowrap tabular-nums', strong ? 'text-base font-extrabold' : 'text-sm font-semibold', tone || 'text-fg')}>{value}</dd>
    </div>
  );
}

export default function AnnualBudgetPanel({ canEdit = false, canApprove = false, initialYear = CUR, year: yearProp, onYearChange }) {
  const [ownYear, setOwnYear] = useState(initialYear);
  const year = yearProp ?? ownYear;
  const setYear = onYearChange || setOwnYear;
  const q = useAnnualBudget(year);
  const [editing, setEditing] = useState(false);
  const [reopening, setReopening] = useState(false);
  const a = q.data;
  const ab = a?.annualBudget;

  const [baseOpen, setBaseOpen] = useState(false);
  const baseWords = a?.capBase === 'share' ? 'the year’s 10% SK share' : 'the funds available';
  const overApp = a?.unappropriated != null && a.unappropriated < 0;

  return (
    <Card>
      <CardContent>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-bold text-fg"><Landmark aria-hidden="true" className="h-5 w-5 text-primary" /> Annual Budget</h2>
            <p className="text-sm text-muted">This year’s SK Fund. Every program’s budget has to fit inside it.</p>
          </div>
          <div className="flex shrink-0 items-end gap-2">
            <Select aria-label="Fiscal year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {[...new Set([...YEARS, year])].sort((x, y) => y - x).map((y) => <option key={y} value={y}>FY {y}</option>)}
            </Select>
            {canEdit && ab && <Button variant="outline" className="whitespace-nowrap" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Edit</Button>}
          </div>
        </div>

        {q.isLoading ? <div className="flex justify-center py-10" role="status"><Spinner className="h-6 w-6 text-primary" /><span className="sr-only">Loading…</span></div>
          : !ab ? (
            <div className="mt-4 rounded-xl border border-dashed border-border px-4 py-6 text-center">
              <p className="font-semibold text-fg">No Annual Budget for FY {year} yet</p>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted">
                {canEdit ? 'Enter the 10% share of the barangay general fund (and any beginning balance) from the approved Annual Budget, so the system can check every PPA against it and the 25% Personal Services limit.'
                  : 'The SK Treasurer or Chairperson enters it from the approved Annual Budget.'}
              </p>
              {a?.appropriated?.total > 0 && <p className="mt-2 text-sm text-muted">FY {year} PPAs already appropriate <span className="font-semibold text-fg">{peso(a.appropriated.total)}</span>.</p>}
              {canEdit && <Button className="mt-3" onClick={() => setEditing(true)}>Set FY {year} budget</Button>}
            </div>
          ) : (
            <div className="mt-4 grid gap-5 lg:grid-cols-2">
              <dl className="divide-y divide-border rounded-xl border border-border px-4 py-1">
                <Line label="Part I. Beginning cash balance" value={peso(ab.beginningBalance)} />
                <Line label="Part II. 10% of the barangay general fund" value={peso(ab.tenPercentShare)} />
                {ab.otherReceipts > 0 && <Line label="Other receipts" value={peso(ab.otherReceipts)} indent />}
                {ab.supplements > 0 && <Line label="Supplemental budgets (applied)" value={peso(ab.supplements)} indent />}
                <Line label="Total SK Fund for the year" value={peso(a.available)} strong />
                <Line label="Part III. Given to programs" value={peso(a.appropriated.total)} strong />
                {CLASS_ORDER.map((k) => <Line key={k} label={CLASS_PLAIN[k]} value={peso(a.appropriated[k])} indent />)}
                <Line label="Part IV. Not yet given to any program" value={peso(a.unappropriated)} strong tone={overApp ? 'text-danger' : 'text-success'} />
              </dl>
              <div className="space-y-3">
                <dl className="divide-y divide-border rounded-xl border border-border px-4 py-1">
                  <Line label="Money received so far" value={`${peso(a.received || 0)} of ${peso(a.available)}`} />
                  <Line label="Spent (approved expenses)" value={peso(a.spent.total)} />
                  {a.pending.total > 0 && <Line label="Waiting for approval" value={peso(a.pending.total)} indent tone="text-warning" />}
                  <Line label="Budget not yet spent" value={peso(a.endingBalance)} strong tone={a.endingBalance < 0 ? 'text-danger' : 'text-fg'} />
                </dl>
                <p className="text-xs text-muted">Money isn’t moved from one program to another during the year. What is not spent when the year ends becomes the SK’s savings, entered as the next Annual Budget’s beginning balance.</p>
                <CapCard label="Personal Services" used={a.appropriated.ps} share={a.psShare} cap={a.psCap} limit={25} baseWords={baseWords} />
                <CapCard label="Mandatory and continuing training" used={a.appropriated.training || 0} share={a.trainingShare} cap={a.trainingCap} limit={15} baseWords={baseWords} />
                <p className="text-xs text-muted">
                  Limits are taken from {baseWords} ({peso(a.capBaseAmount)}).{' '}
                  {canApprove && <button type="button" className="font-semibold text-primary hover:underline" onClick={() => setBaseOpen(true)}>Change</button>}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge variant={ab.status === 'approved' ? 'success' : 'default'}>{ab.status === 'approved' ? <><BadgeCheck className="h-3.5 w-3.5" /> Approved</> : 'Draft'}</Badge>
                  {ab.status === 'approved' && (ab.resolution
                    ? <span className="text-muted">SK Resolution No. {ab.resolution.number}, {new Date(ab.resolution.date).toLocaleDateString('en-PH', { dateStyle: 'medium' })}</span>
                    : <span className="text-warning">Approving resolution not recorded</span>)}
                  {ab.status === 'approved' && canApprove && <Button size="sm" variant="ghost" onClick={() => setReopening(true)}>Reopen</Button>}
                  {ab.document?.url
                    ? <a href={ab.document.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"><FileText aria-hidden="true" className="h-4 w-4" />{ab.document.name}<ExternalLink aria-hidden="true" className="h-3.5 w-3.5" /></a>
                    : <span className="text-muted">No signed copy attached</span>}
                </div>
                {ab.updatedBy && <p className="text-xs text-subtle">Last changed by {ab.updatedBy} · {new Date(ab.updatedAt).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })}</p>}
              </div>
              {a.spent.unclassified > 0 && (
                <p className="text-xs text-warning lg:col-span-2">{peso(a.spent.unclassified)} of spending has no “What was bought” yet. Set it with Charge to program on the expense.</p>
              )}
            </div>
          )}
      </CardContent>
      {editing && <AnnualBudgetForm year={year} current={ab} canApprove={canApprove} onClose={() => setEditing(false)} />}
      {reopening && <ReopenBudget year={year} onClose={() => setReopening(false)} />}
      {baseOpen && <CapBaseForm current={a?.capBase || 'available'} onClose={() => setBaseOpen(false)} />}
    </Card>
  );
}

function AnnualBudgetForm({ year, current, canApprove, onClose }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    beginningBalance: current?.beginningBalance || '', tenPercentShare: current?.tenPercentShare || '',
    otherReceipts: current?.otherReceipts || '', notes: current?.notes || '', status: current?.status || 'draft',
    resNumber: current?.resolution?.number || '', resDate: current?.resolution?.date ? String(current.resolution.date).slice(0, 10) : '',
  });
  // An approved budget is locked: only its notes and whether members may open the signed copy can change
  const locked = current?.status === 'approved';
  const approving = canApprove && !locked && form.status === 'approved';
  const [file, setFile] = useState(null);
  // The SK Chairperson asked that kabataan can open the signed copy; it can be switched off here
  const [docShown, setDocShown] = useState(current?.document?.showToKabataan !== false);
  const on = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  // The SK's savings: what last year's approved budget had left (money is not moved between programs
  // during the year; what isn't used is saved for a later year's budget). Shown, never filled in.
  const prevQ = useAnnualBudget(year - 1);
  const prev = prevQ.data?.annualBudget?.status === 'approved' && prevQ.data.endingBalance > 0 ? prevQ.data.endingBalance : null;
  const total = (Number(form.beginningBalance) || 0) + (Number(form.tenPercentShare) || 0) + (Number(form.otherReceipts) || 0);
  const m = useMutation({
    mutationFn: async () => {
      let document;
      if (file) {
        const fd = new FormData();
        fd.append('file', file);
        const { data } = await api.post('/upload/document', fd, { timeout: 60000 });
        document = { name: `Annual Budget FY ${year} (signed)`, url: data.url };
      }
      return api.put(`/budget/annual/${year}`, {
        beginningBalance: Number(form.beginningBalance) || 0, tenPercentShare: Number(form.tenPercentShare) || 0,
        otherReceipts: Number(form.otherReceipts) || 0, notes: form.notes, ...(canApprove ? { status: form.status } : {}), ...(document ? { document } : {}), documentShown: docShown,
        ...(approving ? { resolution: { number: form.resNumber.trim(), date: form.resDate || null } } : {}),
      });
    },
    onSuccess: (r) => {
      toast.success(r.data.message || 'Saved.');
      ['annual-budget', 'programs', 'budget'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      onClose();
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save the budget.'),
  });
  return (
    <Modal open onClose={onClose} title={`Annual Budget, FY ${year}`} size="lg"
      description="Copy the figures from the SK’s approved Annual Budget."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}>Save</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        {locked && <p role="note" className="rounded-xl border border-border bg-surface2/60 px-4 py-3 text-sm text-fg">This budget is approved, so its figures and signed copy are locked. Changes after approval go through a supplemental budget.</p>}
        <Input label="Part I. Beginning cash balance (₱)" name="beginningBalance" type="number" min="0" step="0.01" value={form.beginningBalance} onChange={on} hint={prev != null ? `The SK’s savings from last year. FY ${year - 1}’s Annual Budget ended with ${peso(prev)} not spent; use the amount on the SK’s approved Annual Budget.` : 'The SK’s savings from last year: what earlier budgets didn’t spend. Leave 0 if there is none.'} disabled={locked} />
        <Input label="Part II. Ten percent (10%) of the general fund of the barangay (₱)" name="tenPercentShare" type="number" min="0" step="0.01" value={form.tenPercentShare} onChange={on} disabled={locked} />
        <Input label="Other receipts (₱)" name="otherReceipts" type="number" min="0" step="0.01" value={form.otherReceipts} onChange={on} hint="Miscellaneous income or fund-raising, if any." disabled={locked} />
        <div className="flex items-center justify-between rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
          <span className="text-muted">Total SK Fund for the year</span>
          <span className="font-extrabold tabular-nums text-fg">{peso(total)}</span>
        </div>
        <p className="text-xs text-muted">Personal Services limit at 25%: <span className="font-semibold text-fg">{peso(total * 0.25)}</span></p>
        {canApprove && !locked && (
          <Select label="Status" name="status" value={form.status} onChange={on}>
            <option value="draft">Draft (still being prepared)</option>
            <option value="approved">Approved by SK Resolution</option>
          </Select>
        )}
        {approving && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="SK Resolution No." name="resNumber" value={form.resNumber} onChange={on} placeholder="e.g. 2025-07" />
            <Input label="Date of the resolution" name="resDate" type="date" value={form.resDate} onChange={on} />
            <p className="text-xs text-muted sm:col-span-2">Approving needs the resolution and the signed Annual Budget attached below. After that, the figures are locked.</p>
          </div>
        )}
        {!locked && <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-border px-3 py-3 text-sm text-muted hover:border-primary/50">
          <Paperclip aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block truncate">{file ? file.name : current?.document?.url ? 'Replace the signed copy' : 'Attach the signed Annual Budget'}</span>
            <span className="block text-xs text-subtle">{fileRuleText(FILE_RULES.document)}</span>
          </span>
          <input type="file" accept={FILE_RULES.document.accept} className="sr-only" aria-label="Attach the signed Annual Budget"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; const bad = fileProblem(f, FILE_RULES.document); if (bad) { toast.error(bad); return; } setFile(f || null); }} />
        </label>}
        {(file || current?.document?.url) && (
          <label className="flex cursor-pointer items-start gap-3 rounded-lg bg-surface2/60 px-3 py-2.5 text-sm">
            <input type="checkbox" checked={docShown} onChange={(e) => setDocShown(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[rgb(var(--primary))]" />
            <span><span className="font-semibold text-fg">Let kabataan view the signed copy</span><span className="block text-xs text-muted">It appears on their Budget page as “Official Annual Budget”.</span></span>
          </label>
        )}
        <Textarea label="Notes" name="notes" rows={2} value={form.notes} onChange={on} placeholder="e.g. Appropriation Ordinance No. 1, s. 2026" />
      </form>
    </Modal>
  );
}

/* One line for Funds & Expenses: where the year's Annual Budget stands, with a link to it.
   The Annual Budget itself lives on its own page so there is only one place to read it. */
export function AnnualBudgetSummary({ to }) {
  const q = useAnnualBudget(CUR);
  const a = q.data;
  const ab = a?.annualBudget;
  if (q.isLoading || q.isError) return null;
  return (
    <Link to={to} className="group flex flex-col gap-2 rounded-2xl border border-border bg-surface px-5 py-4 shadow-card transition-colors hover:border-primary/40 sm:flex-row sm:items-center sm:gap-4">
      <Landmark aria-hidden="true" className="hidden h-5 w-5 shrink-0 text-primary sm:block" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-fg">The {CUR} plan (Annual Budget)</p>
        <p className="text-sm text-muted">
          {ab ? <><span className="font-semibold tabular-nums text-fg">{peso(a.available)}</span> planned for the year · <span className="font-semibold tabular-nums text-fg">{peso(a.appropriated.total)}</span> given to programs</>
            : 'Not set yet. Enter this year’s SK Fund so each program’s budget can be checked against it.'}
        </p>
      </div>
      <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary">{ab ? 'Open the plan' : 'Set it up'} <ChevronRight aria-hidden="true" className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
    </Link>
  );
}

// Chairperson: an approved budget approved by mistake goes back to draft; the approval stays in its history
function ReopenBudget({ year, onClose }) {
  const qc = useQueryClient();
  const [why, setWhy] = useState('');
  const m = useMutation({
    mutationFn: () => api.post(`/budget/annual/${year}/reopen`, { reason: why.trim() }),
    onSuccess: (r) => { toast.success(r.data.message); ['annual-budget', 'budget'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); onClose(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not reopen the budget.'),
  });
  return (
    <Modal open onClose={onClose} title={`Reopen the FY ${year} Annual Budget?`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={m.isPending} disabled={why.trim().length < 10} onClick={() => m.mutate()}>Reopen</Button></>}>
      <div className="space-y-3">
        <p className="text-sm text-muted">Only if it was approved by mistake. It becomes a draft again; the approval and your reason stay in its history and the Audit Logs. Changes made after a real approval go through a supplemental budget instead.</p>
        <Textarea label="Why must it be reopened?" value={why} onChange={(e) => setWhy(e.target.value)} rows={3} maxLength={500} placeholder="e.g. The 10% share was typed wrong before approval" />
      </div>
    </Modal>
  );
}

// One limit: how much is used, the share of the base, and a bar against the limit
function CapCard({ label, used, share, cap, limit, baseWords }) {
  const over = cap != null && used > cap;
  const pct = Math.min(100, ((share || 0) / limit) * 100);
  return (
    <div className={cn('rounded-xl border px-4 py-3 text-sm', over ? 'border-danger/40 bg-danger/5' : 'border-border bg-surface2/50')}>
      <p className="flex items-center gap-1.5 font-semibold text-fg">
        {over ? <AlertTriangle aria-hidden="true" className="h-4 w-4 text-danger" /> : <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-success" />}
        {label}: {peso(used)} ({share ?? 0}% of {baseWords})
      </p>
      <p className="mt-0.5 text-muted">Limit: {limit}% of {baseWords} = {peso(cap)}.</p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${label} used of the ${limit}% limit`}>
        <div className={cn('h-full rounded-full', over ? 'bg-danger' : 'bg-primary')} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// What the limits are taken from (audit F-36): the Chairperson changes it once the budget officer confirms
function CapBaseForm({ current, onClose }) {
  const qc = useQueryClient();
  const [base, setBase] = useState(current);
  const [reason, setReason] = useState('');
  const m = useMutation({
    mutationFn: () => api.put('/budget/cap-base', { capBase: base, reason: reason.trim() }),
    onSuccess: (r) => { toast.success(r.data.message); qc.invalidateQueries({ queryKey: ['annual-budget'] }); onClose(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });
  return (
    <Modal open onClose={onClose} title="What the limits are taken from"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={m.isPending} disabled={base === current || reason.trim().length < 10} onClick={() => m.mutate()}>Save</Button></>}>
      <div className="space-y-4 text-sm">
        <p className="text-muted">JMC No. 1, s. 2025 limits Personal Services to 25% and the training fund to 15% “of the SK fund”. Ask the municipal budget officer whether that includes the beginning balance.</p>
        <Select label="Take the 25% and 15% from" value={base} onChange={(e) => setBase(e.target.value)}>
          <option value="available">All funds available (beginning balance + 10% share + other receipts)</option>
          <option value="share">This year’s 10% SK share only</option>
        </Select>
        <Textarea label="Who confirmed it?" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Municipal Budget Officer, by letter dated 20 Nov 2026" hint="Kept in the Audit Logs." />
      </div>
    </Modal>
  );
}
