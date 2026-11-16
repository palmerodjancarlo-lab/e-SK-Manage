// The fiscal year's Annual Budget, laid out like the SK's own form:
//   Part I beginning balance + Part II receipts = funds available for appropriation,
//   Part III appropriations by class (PS / MOOE / CO), unappropriated balance,
//   and Part IV what is left once spending is counted (ending balance).
// The Treasurer prepares it and the Chairperson approves it; the 25% PS limit is shown.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Pencil, FileText, ExternalLink, Paperclip, AlertTriangle, CheckCircle2, Landmark, BadgeCheck, ChevronRight } from 'lucide-react';
import api from '../../lib/api';
import { pesoFixed as peso, cn } from '../../lib/utils';
import { useAnnualBudget, CLASS_ORDER, CLASS_SHORT } from '../../lib/budget';
import { Card, CardContent, Button, Input, Select, Textarea, Modal, Spinner, Badge } from '../ui';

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
  const a = q.data;
  const ab = a?.annualBudget;

  const psPct = a?.psShare;
  const overPs = a?.psCap != null && a.appropriated.ps > a.psCap;
  const overApp = a?.unappropriated != null && a.unappropriated < 0;

  return (
    <Card>
      <CardContent>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-bold text-fg"><Landmark aria-hidden="true" className="h-5 w-5 text-primary" /> Annual Budget</h2>
            <p className="text-sm text-muted">The funds the SK can appropriate for the year. Every PPA’s appropriation must fit inside it.</p>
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
                <Line label="Total funds available for appropriation" value={peso(a.available)} strong />
                <Line label="Part III. Total appropriated (all FY PPAs)" value={peso(a.appropriated.total)} strong />
                {CLASS_ORDER.map((k) => <Line key={k} label={CLASS_SHORT[k]} value={peso(a.appropriated[k])} indent />)}
                <Line label="Part IV. Ending balance (not yet appropriated)" value={peso(a.unappropriated)} strong tone={overApp ? 'text-danger' : 'text-success'} />
              </dl>
              <div className="space-y-3">
                <dl className="divide-y divide-border rounded-xl border border-border px-4 py-1">
                  <Line label="Received so far (Funds & Expenses)" value={`${peso(a.received || 0)} of ${peso(a.available)}`} tone={(a.received || 0) < a.available ? 'text-warning' : 'text-success'} />
                  <Line label="Spent (approved expenses)" value={peso(a.spent.total)} />
                  {a.pending.total > 0 && <Line label="Waiting for approval" value={peso(a.pending.total)} indent tone="text-warning" />}
                  <Line label="Funds available not yet spent" value={peso(a.endingBalance)} strong tone={a.endingBalance < 0 ? 'text-danger' : 'text-fg'} />
                </dl>
                <div className={cn('rounded-xl border px-4 py-3 text-sm', overPs ? 'border-danger/40 bg-danger/5' : 'border-border bg-surface2/50')}>
                  <p className="flex items-center gap-1.5 font-semibold text-fg">
                    {overPs ? <AlertTriangle aria-hidden="true" className="h-4 w-4 text-danger" /> : <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-success" />}
                    Personal Services: {peso(a.appropriated.ps)} ({psPct ?? 0}%)
                  </p>
                  <p className="mt-0.5 text-muted">Limit: 25% of the funds available = {peso(a.psCap)}.</p>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={Math.min(100, Math.round(((psPct || 0) / 25) * 100))} aria-valuemin={0} aria-valuemax={100} aria-label="Personal Services used of the 25% limit">
                    <div className={cn('h-full rounded-full', overPs ? 'bg-danger' : 'bg-primary')} style={{ width: `${Math.min(100, ((psPct || 0) / 25) * 100)}%` }} />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge variant={ab.status === 'approved' ? 'success' : 'default'}>{ab.status === 'approved' ? <><BadgeCheck className="h-3.5 w-3.5" /> Approved</> : 'Draft'}</Badge>
                  {ab.document?.url
                    ? <a href={ab.document.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"><FileText aria-hidden="true" className="h-4 w-4" />{ab.document.name}<ExternalLink aria-hidden="true" className="h-3.5 w-3.5" /></a>
                    : <span className="text-muted">No signed copy attached</span>}
                </div>
                {ab.updatedBy && <p className="text-xs text-subtle">Last changed by {ab.updatedBy} · {new Date(ab.updatedAt).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })}</p>}
              </div>
              {a.spent.unclassified > 0 && (
                <p className="text-xs text-warning lg:col-span-2">{peso(a.spent.unclassified)} of spending has no object of expenditure yet — set it with the link button on the expense.</p>
              )}
            </div>
          )}
      </CardContent>
      {editing && <AnnualBudgetForm year={year} current={ab} canApprove={canApprove} onClose={() => setEditing(false)} />}
    </Card>
  );
}

function AnnualBudgetForm({ year, current, canApprove, onClose }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    beginningBalance: current?.beginningBalance || '', tenPercentShare: current?.tenPercentShare || '',
    otherReceipts: current?.otherReceipts || '', notes: current?.notes || '', status: current?.status || 'draft',
  });
  const [file, setFile] = useState(null);
  // The SK Chairperson asked that kabataan can open the signed copy; it can be switched off here
  const [docShown, setDocShown] = useState(current?.document?.showToKabataan !== false);
  const on = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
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
    <Modal open onClose={onClose} title={`Annual Budget — FY ${year}`} size="lg"
      description="Copy the figures from the SK’s approved Annual Budget."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}>Save</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        <Input label="Part I. Beginning cash balance (₱)" name="beginningBalance" type="number" min="0" step="0.01" value={form.beginningBalance} onChange={on} hint="Leave 0 if there is none." />
        <Input label="Part II. Ten percent (10%) of the general fund of the barangay (₱)" name="tenPercentShare" type="number" min="0" step="0.01" value={form.tenPercentShare} onChange={on} />
        <Input label="Other receipts (₱)" name="otherReceipts" type="number" min="0" step="0.01" value={form.otherReceipts} onChange={on} hint="Miscellaneous income or fund-raising, if any." />
        <div className="flex items-center justify-between rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
          <span className="text-muted">Total funds available for appropriation</span>
          <span className="font-extrabold tabular-nums text-fg">{peso(total)}</span>
        </div>
        <p className="text-xs text-muted">Personal Services limit at 25%: <span className="font-semibold text-fg">{peso(total * 0.25)}</span></p>
        {canApprove && (
          <Select label="Status" name="status" value={form.status} onChange={on}>
            <option value="draft">Draft — still being prepared</option>
            <option value="approved">Approved — signed by the SK</option>
          </Select>
        )}
        <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-border px-3 py-3 text-sm text-muted hover:border-primary/50">
          <Paperclip aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
          <span className="min-w-0 flex-1 truncate">{file ? file.name : current?.document?.url ? 'Replace the signed copy (PDF or photo)' : 'Attach the signed Annual Budget (PDF or photo, up to 5 MB)'}</span>
          <input type="file" accept="application/pdf,image/*" className="sr-only" aria-label="Attach the signed Annual Budget"
            onChange={(e) => { const f = e.target.files?.[0]; if (f && f.size > 5 * 1024 * 1024) { toast.error('That file is over 5 MB.'); return; } setFile(f || null); }} />
        </label>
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
    <Link to={to} className="group flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-border bg-surface px-5 py-4 shadow-card transition-colors hover:border-primary/40">
      <Landmark aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-fg">FY {CUR} Annual Budget{ab && <Badge className="ml-2 align-middle" variant={ab.status === 'approved' ? 'success' : 'default'}>{ab.status === 'approved' ? 'Approved' : 'Draft'}</Badge>}</p>
        <p className="text-sm text-muted">
          {ab ? <>Planned funds <span className="font-semibold tabular-nums text-fg">{peso(a.available)}</span> · received <span className="font-semibold tabular-nums text-fg">{peso(a.received || 0)}</span> · appropriated to PPAs <span className="font-semibold tabular-nums text-fg">{peso(a.appropriated.total)}</span> · unappropriated <span className={cn('font-semibold tabular-nums', a.unappropriated < 0 ? 'text-danger' : 'text-fg')}>{peso(a.unappropriated)}</span></>
            : 'Not set yet. The plan for the year (10% share, appropriations by PPA, the 25% PS limit) is kept on the Annual Budget page.'}
        </p>
      </div>
      <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary">{ab ? 'Open Annual Budget' : 'Set it up'} <ChevronRight aria-hidden="true" className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
    </Link>
  );
}
