// Budget adjustments of an approved Annual Budget (audit F-13): realignments between PPAs / expense
// classes and supplemental budgets. A request moves no money; each step is recorded by the person
// whose job it is; the program budgets change only when the Chairperson applies it. Rules used, and
// what is still to confirm, are in backend/models/BudgetAdjustment.js.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ArrowRightLeft, Plus, Trash2, Paperclip, Check, AlertTriangle, CircleDot, CheckCircle2, Circle } from 'lucide-react';
import api from '../../lib/api';
import { pesoFixed as peso, cn, localDateInput } from '../../lib/utils';
import { CLASS_PLAIN, CLASS_SHORT } from '../../lib/budget';
import { FILE_RULES, fileRuleText, fileProblem } from '../../lib/fileRules';
import { useConfirm } from '../../context/confirm-store';
import { Card, CardContent, Badge, Button, Input, Select, Textarea, Modal, Spinner } from '../ui';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const STATUS = {
  requested: ['warning', 'Requested'], sk_approved: ['info', 'SK approved'], for_review: ['info', 'Under review'], ready: ['primary', 'Ready to apply'],
  applied: ['success', 'Applied'], disapproved: ['default', 'Not approved'], inoperative: ['danger', 'Declared inoperative'], withdrawn: ['default', 'Withdrawn'],
};
const REVIEW = { operative: 'Operative', operative_conditions: 'Operative, with conditions', inoperative_part: 'Inoperative in part', inoperative_entire: 'Inoperative', returned: 'Returned (incomplete)', deemed_approved: 'Deemed approved (no action in 60 days)' };
const total = (a) => a.lines.reduce((s, l) => s + l.amount, 0);
const who = (u) => (u?.firstName ? `${u.firstName} ${u.lastName}` : '');
const needsReview = (a) => a.type === 'supplemental' || a.route === 'supplemental';

async function uploadFile(file) {
  const fd = new FormData();
  fd.append('file', file);
  return (await api.post('/upload/document', fd, { timeout: 60000 })).data.url;
}
function FileField({ label, value, onChange }) {
  const [busy, setBusy] = useState(false);
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-border px-3 py-2.5 text-sm text-muted hover:border-primary/50">
      <Paperclip aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
      <span className="min-w-0 flex-1"><span className="block">{busy ? 'Uploading…' : value ? `${label}: attached` : label}</span><span className="block text-xs text-subtle">{fileRuleText(FILE_RULES.document)}</span></span>
      <input type="file" accept={FILE_RULES.document.accept} className="sr-only" aria-label={label}
        onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const bad = fileProblem(f, FILE_RULES.document); if (bad) { toast.error(bad); return; } setBusy(true); try { onChange(await uploadFile(f)); } catch (err) { toast.error(err.response?.data?.message || 'Upload failed.'); } finally { setBusy(false); } }} />
    </label>
  );
}

export default function AdjustmentsPanel({ year, approved, role, userId }) {
  const head = role === 'admin' || role === 'sk_chairperson';
  const canRequest = head || role === 'sk_treasurer';
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState(null);
  const q = useQuery({ queryKey: ['adjustments', year], queryFn: async () => (await api.get('/budget/adjustments', { params: { year } })).data.adjustments || [] });
  const list = q.data || [];
  const open = openId && list.find((a) => a._id === openId);
  return (
    <Card>
      <CardContent>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-bold text-fg"><ArrowRightLeft aria-hidden="true" className="h-5 w-5 text-primary" /> Budget adjustments</h2>
            <p className="text-sm text-muted">Realignments and supplemental budgets for FY {year}. A request moves no money: the program budgets change only when every step is done and the Chairperson applies it. The budget as approved is kept.</p>
          </div>
          {canRequest && approved && <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Request adjustment</Button>}
        </div>
        {!approved && <p className="mt-3 rounded-xl border border-border bg-surface2/50 px-3 py-2 text-sm text-muted">The FY {year} Annual Budget is not approved yet, so program budgets are still edited directly in Programs. Adjustments start once it is approved.</p>}
        {q.isLoading ? <div className="flex justify-center py-6"><Spinner className="h-5 w-5 text-primary" /></div>
          : list.length > 0 && (
            <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
              {list.map((a) => (
                <li key={a._id}>
                  <button type="button" onClick={() => setOpenId(a._id)} className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-surface2/60">
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-fg">{a.type === 'supplemental' ? 'Supplemental budget' : 'Realignment'} · {peso(total(a))}</span>
                      <span className="block truncate text-xs text-subtle">{a.lines.map((l) => (a.type === 'realignment' ? `${l.fromProgram?.title} → ${l.toProgram?.title}` : `to ${l.toProgram?.title}`)).join('; ')} · {fmt(a.createdAt)}</span>
                    </span>
                    <Badge variant={STATUS[a.status][0]}>{STATUS[a.status][1]}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
      </CardContent>
      {adding && <RequestForm year={year} onClose={() => setAdding(false)} />}
      {open && <AdjustmentDetail a={open} role={role} userId={userId} onClose={() => setOpenId(null)} />}
    </Card>
  );
}

function RequestForm({ year, onClose }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const progQ = useQuery({ queryKey: ['budget', 'overview', year], queryFn: async () => (await api.get('/budget/overview', { params: { year } })).data.programs || [] });
  const programs = (progQ.data || []).filter((p) => p.status !== 'cancelled');
  const [type, setType] = useState('realignment');
  const blank = { fromProgram: '', fromClass: 'mooe', toProgram: '', toClass: 'mooe', amount: '' };
  const [lines, setLines] = useState([blank]);
  const [reason, setReason] = useState('');
  const [basis, setBasis] = useState('certified_available');
  const [source, setSource] = useState('');
  const [doc, setDoc] = useState('');
  const [check, setCheck] = useState(null);
  const body = () => ({ fiscalYear: year, type, lines: lines.map((l) => ({ ...l, amount: Number(l.amount) })), reason, sourceOfFunds: { basis, description: source }, documents: doc ? [{ name: 'Supporting document', url: doc }] : [] });
  const setLine = (i, k, v) => { setCheck(null); setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l))); };
  const preview = useMutation({ mutationFn: () => api.post('/budget/adjustments/check', body()), onSuccess: (r) => setCheck(r.data) });
  const save = useMutation({
    mutationFn: () => api.post('/budget/adjustments', body()),
    onSuccess: (r) => { toast.success(r.data.message); (r.data.warnings || []).forEach((w) => toast(w, { icon: '⚠️', duration: 8000 })); qc.invalidateQueries({ queryKey: ['adjustments'] }); onClose(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });
  const appr = (p, cls) => p?.appropriation?.[cls] || 0;
  const title = (id) => programs.find((p) => p._id === id)?.title || '—';
  const summary = () => [['Type', type === 'supplemental' ? 'Supplemental budget' : 'Realignment'],
    ...lines.map((l) => [`${peso(Number(l.amount) || 0)}`, `${type === 'realignment' ? `${title(l.fromProgram)}, ${CLASS_SHORT[l.fromClass]} → ` : 'to '}${title(l.toProgram)}, ${CLASS_SHORT[l.toClass]}`]),
    ['Total', peso(lines.reduce((s, l) => s + (Number(l.amount) || 0), 0))]];
  return (
    <Modal open onClose={onClose} size="lg" title={`Request a budget adjustment, FY ${year}`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="outline" loading={preview.isPending} onClick={() => preview.mutate()}>Check</Button><Button loading={save.isPending} disabled={!doc || reason.trim().length < 15} onClick={async () => { if (await confirm({ title: 'Save this request?', message: 'Saving moves no money. The program budgets change only after every step is done and the Chairperson applies it.', confirmLabel: 'Save request', details: summary() })) save.mutate(); }}>Save request</Button></>}>
      <div className="space-y-4 text-sm">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface2 p-1" role="group" aria-label="Kind of adjustment">
          {[['realignment', 'Realignment (move between programs)'], ['supplemental', 'Supplemental budget (new money)']].map(([k, l]) => (
            <button key={k} type="button" aria-pressed={type === k} onClick={() => { setType(k); setCheck(null); }} className={cn('min-h-[40px] rounded-lg px-2 text-sm font-semibold', type === k ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>{l}</button>
          ))}
        </div>
        {type === 'supplemental' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="Where the money comes from" value={basis} onChange={(e) => setBasis(e.target.value)}>
              <option value="certified_available">Funds actually available (certified by the SK Treasurer)</option>
              <option value="new_revenue">A new revenue source</option>
            </Select>
            <Input label="Describe it" value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. Actual 10% share is ₱12,000 higher than the estimate" />
            <p className="text-xs text-muted sm:col-span-2">JMC No. 1, s. 2025 §4.3.3.2. The PPAs funded must be in the ABYIP.</p>
          </div>
        )}
        {lines.map((l, i) => (
          <fieldset key={i} className="space-y-2 rounded-xl border border-border p-3">
            <legend className="px-1 text-xs font-semibold text-subtle">Line {i + 1}</legend>
            {type === 'realignment' && (
              <div className="grid gap-2 sm:grid-cols-2">
                <Select label="From program" value={l.fromProgram} onChange={(e) => setLine(i, 'fromProgram', e.target.value)}>
                  <option value="">Choose…</option>{programs.map((p) => <option key={p._id} value={p._id}>{p.title}</option>)}
                </Select>
                <Select label="From its" value={l.fromClass} onChange={(e) => setLine(i, 'fromClass', e.target.value)}
                  hint={l.fromProgram ? `Budget: ${peso(appr(programs.find((p) => p._id === l.fromProgram), l.fromClass))}` : undefined}>
                  {Object.entries(CLASS_PLAIN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </div>
            )}
            <div className="grid gap-2 sm:grid-cols-[1fr_1fr_8rem]">
              <Select label="To program" value={l.toProgram} onChange={(e) => setLine(i, 'toProgram', e.target.value)}>
                <option value="">Choose…</option>{programs.map((p) => <option key={p._id} value={p._id}>{p.title}</option>)}
              </Select>
              <Select label="To its" value={l.toClass} onChange={(e) => setLine(i, 'toClass', e.target.value)}>
                {Object.entries(CLASS_PLAIN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
              <Input label="Amount (₱)" type="number" min="0" step="0.01" inputMode="decimal" value={l.amount} onChange={(e) => setLine(i, 'amount', e.target.value)} />
            </div>
            {lines.length > 1 && <Button size="sm" variant="ghost" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /> Remove line</Button>}
          </fieldset>
        ))}
        <Button size="sm" variant="ghost" onClick={() => setLines((ls) => [...ls, blank])}><Plus className="h-4 w-4" /> Add a line</Button>
        <Textarea label="Why it is needed" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. The venue rental cost ₱5,000 less than planned; the savings are needed for the Liga finals’ trophies." />
        <FileField label="Supporting document (required)" value={doc} onChange={setDoc} />
        {check && (
          <div className={cn('space-y-1 rounded-xl border p-3', check.errors.length ? 'border-danger/40 bg-danger/5' : 'border-success/40 bg-success/5')}>
            {check.errors.length ? check.errors.map((e, i) => <p key={i} className="text-danger">{e}</p>) : <p className="font-semibold text-success">The checks pass. Nothing changes until it is approved and applied.</p>}
            {check.sources.map((s) => <p key={`${s.program}${s.cls}`} className="text-xs text-muted">{s.title} · {CLASS_PLAIN[s.cls]}: budget {peso(s.appropriation)}, approved expenses {peso(s.obligated)}{s.reserved ? `, other requests ${peso(s.reserved)}` : ''} → not yet committed {peso(s.free)}</p>)}
            {check.warnings.map((w, i) => <p key={i} className="flex gap-1.5 text-xs text-warning"><AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />{w}</p>)}
          </div>
        )}
      </div>
    </Modal>
  );
}

function Step({ done, current, title, children }) {
  const Icon = done ? CheckCircle2 : current ? CircleDot : Circle;
  return (
    <li className="flex gap-3">
      <Icon aria-hidden="true" className={cn('mt-0.5 h-5 w-5 shrink-0', done ? 'text-success' : current ? 'text-primary' : 'text-subtle')} />
      <div className="min-w-0 flex-1 space-y-2"><p className={cn('font-semibold', done || current ? 'text-fg' : 'text-muted')}>{title}</p>{children}</div>
    </li>
  );
}

function AdjustmentDetail({ a, role, userId, onClose }) {
  const qc = useQueryClient();
  const head = role === 'admin' || role === 'sk_chairperson';
  const treasurer = role === 'sk_treasurer';
  const today = localDateInput();
  const [f, setF] = useState({ amount: String(total(a)), note: '', resolutionNumber: '', resolutionDate: today, documentUrl: '', majority: false, reason: '', authority: 'Municipal Budget Office', reference: '', date: today, postingDate: today, submissionDate: today, result: 'operative', conditions: '' });
  const [declining, setDeclining] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const act = useMutation({
    mutationFn: ([path, body]) => api.put(`/budget/adjustments/${a._id}/${path}`, body),
    onSuccess: (r) => { toast.success(r.data.message); setDeclining(false); ['adjustments', 'annual-budget', 'budget'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });
  const open = ['requested', 'sk_approved', 'for_review', 'ready'].includes(a.status);
  const approvedBySk = a.skDecision?.decision === 'approved';
  const certified = !!a.certification?.at;
  const certRequired = a.type === 'supplemental' && a.sourceOfFunds?.basis === 'certified_available';
  const due = a.submission?.date && new Date(new Date(a.submission.date).getTime() + 60 * 864e5);
  return (
    <Modal open onClose={onClose} size="lg" title={`${a.type === 'supplemental' ? 'Supplemental budget' : 'Realignment'} · ${peso(total(a))}`}
      description={`FY ${a.fiscalYear} · requested by ${who(a.requestedBy)} on ${fmt(a.createdAt)}`} footer={<Button variant="outline" onClick={onClose}>Close</Button>}>
      <div className="space-y-5 text-sm">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2"><Badge variant={STATUS[a.status][0]}>{STATUS[a.status][1]}</Badge>{a.status !== 'applied' && <span className="text-xs text-muted">No program budget has changed.</span>}</div>
          <ul className="space-y-1">{a.lines.map((l, i) => <li key={i} className="text-fg">{a.type === 'realignment' ? <>{l.fromProgram?.title} ({CLASS_PLAIN[l.fromClass]}) → </> : 'Added to '}{l.toProgram?.title} ({CLASS_PLAIN[l.toClass]}): <span className="font-semibold tabular-nums">{peso(l.amount)}</span></li>)}</ul>
          <p className="text-muted">{a.reason}</p>
          {a.type === 'supplemental' && <p className="text-muted">Source: {a.sourceOfFunds?.basis === 'new_revenue' ? 'new revenue source' : 'funds actually available'}: {a.sourceOfFunds?.description}</p>}
          <p className="flex flex-wrap gap-x-3">{a.documents.map((d, i) => <a key={i} href={d.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"><Paperclip className="h-3.5 w-3.5" />{d.name}</a>)}</p>
        </div>

        <ol className="space-y-4">
          <Step done={certified} current={open && !approvedBySk && !certified} title={`SK Treasurer’s certification of funds available ${certRequired ? '(required, §4.3.3.2.1)' : '(to confirm whether required for a realignment)'}`}>
            {certified ? <p className="text-muted">{peso(a.certification.amount)} certified by {who(a.certification.by)} on {fmt(a.certification.at)}{a.certification.note ? `: ${a.certification.note}` : ''}</p>
              : open && !approvedBySk && treasurer ? (
                <div className="grid gap-2 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
                  <Input label="Amount certified (₱)" type="number" min="0" step="0.01" value={f.amount} onChange={set('amount')} />
                  <Input label="Note" value={f.note} onChange={set('note')} placeholder="e.g. per cash book as of 1 June" />
                  <Button size="sm" loading={act.isPending} onClick={() => act.mutate(['certify', { amount: Number(f.amount), note: f.note }])}><Check className="h-4 w-4" /> Certify</Button>
                </div>
              ) : !approvedBySk && <p className="text-xs text-muted">Recorded by the SK Treasurer.</p>}
          </Step>

          <Step done={approvedBySk} current={a.status === 'requested'} title="SK Resolution (majority of all members, §4.3.3.1)">
            {a.skDecision?.decision === 'approved' && <p className="text-muted">SK Resolution No. {a.skDecision.resolutionNumber}, {fmt(a.skDecision.resolutionDate)} · <a href={a.skDecision.documentUrl} target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">signed copy</a></p>}
            {a.skDecision?.decision === 'disapproved' && <p className="text-muted">Not approved: {a.skDecision.reason}</p>}
            {!a.skDecision?.decision && open && head && (declining ? (
              <div className="space-y-2">
                <Textarea label="What the SK decided" rows={2} value={f.reason} onChange={set('reason')} />
                <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => setDeclining(false)}>Back</Button><Button size="sm" variant="danger" loading={act.isPending} onClick={() => act.mutate(['decision', { decision: 'disapproved', reason: f.reason }])}>Record: not approved</Button></div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="grid gap-2 sm:grid-cols-2"><Input label="SK Resolution No." value={f.resolutionNumber} onChange={set('resolutionNumber')} /><Input label="Date" type="date" max={today} value={f.resolutionDate} onChange={set('resolutionDate')} /></div>
                <FileField label="Signed SK Resolution" value={f.documentUrl} onChange={(url) => setF((x) => ({ ...x, documentUrl: url }))} />
                <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[rgb(var(--primary))]" checked={f.majority} onChange={set('majority')} /><span>Approved by a majority of all SK members</span></label>
                <div className="flex flex-wrap gap-2"><Button size="sm" loading={act.isPending} onClick={() => act.mutate(['decision', { decision: 'approved', resolutionNumber: f.resolutionNumber, resolutionDate: f.resolutionDate, documentUrl: f.documentUrl, majority: f.majority }])}>Record SK approval</Button><Button size="sm" variant="ghost" onClick={() => setDeclining(true)}>Not approved</Button></div>
              </div>
            ))}
          </Step>

          {a.type === 'realignment' && (
            <Step done={!!a.route} current={approvedBySk && !a.route} title="Supplemental budget needed? (to confirm with the Municipal Budget Office)">
              <p className="text-xs text-muted">JMC No. 1, s. 2025 does not say whether moving money between existing programs needs a supplemental budget. Record what the Municipal Budget Office (or the proper authority) advised.</p>
              {a.route === 'resolution_confirmed' && <p className="text-muted">The SK Resolution is enough, confirmed by {a.routeConfirmation.authority} ({a.routeConfirmation.reference}), {fmt(a.routeConfirmation.date)}.</p>}
              {a.route === 'supplemental' && <p className="text-muted">Handled as a supplemental budget: it goes through posting and review.</p>}
              {!a.route && open && head && (
                <div className="space-y-2">
                  <div className="grid gap-2 sm:grid-cols-3"><Input label="Who confirmed" value={f.authority} onChange={set('authority')} /><Input label="Their reference" value={f.reference} onChange={set('reference')} placeholder="Letter No., or name and position" /><Input label="Date" type="date" max={today} value={f.date} onChange={set('date')} /></div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" loading={act.isPending} onClick={() => act.mutate(['route', { route: 'resolution_confirmed', authority: f.authority, reference: f.reference, date: f.date }])}>Resolution is enough (confirmed)</Button>
                    <Button size="sm" variant="outline" loading={act.isPending} onClick={() => act.mutate(['route', { route: 'supplemental' }])}>Handle as a supplemental budget</Button>
                  </div>
                </div>
              )}
            </Step>
          )}

          {needsReview(a) && (
            <>
              <Step done={!!a.submission?.date} current={approvedBySk && !a.submission?.date} title="Posted (within 5 days) and submitted to the Sangguniang Bayan through the budget officer (within 10 days)">
                {a.submission?.date && <p className="text-muted">Posted {fmt(a.posting?.date)}; submitted {fmt(a.submission.date)}{a.submission.reference ? ` (${a.submission.reference})` : ''}. Review period ends {fmt(due)}.</p>}
                {approvedBySk && (!a.submission?.date || a.review?.result === 'returned') && open && (head || role === 'sk_secretary') && (
                  <div className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
                    <Input label="Posted on" type="date" max={today} value={f.postingDate} onChange={set('postingDate')} />
                    <Input label="Submitted on" type="date" max={today} value={f.submissionDate} onChange={set('submissionDate')} />
                    <Input label="Reference" value={f.reference} onChange={set('reference')} placeholder="Transmittal No." />
                    <Button size="sm" loading={act.isPending} onClick={() => act.mutate(['submission', { postingDate: f.postingDate, submissionDate: f.submissionDate, reference: f.reference }])}>Save</Button>
                  </div>
                )}
              </Step>
              <Step done={['operative', 'operative_conditions', 'deemed_approved'].includes(a.review?.result)} current={a.status === 'for_review'} title="Review by the Sangguniang Bayan (60 days, §4.3.4)">
                {a.review?.result && <p className="text-muted">{REVIEW[a.review.result]}{a.review.reference ? ` · ${a.review.reference}` : ''}{a.review.conditions ? ` · ${a.review.conditions}` : ''}</p>}
                {a.status === 'for_review' && head && (
                  <div className="space-y-2">
                    <div className="grid gap-2 sm:grid-cols-3">
                      <Select label="Result" value={f.result} onChange={set('result')}>{Object.entries(REVIEW).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
                      <Input label="Date" type="date" max={today} value={f.date} onChange={set('date')} />
                      <Input label="Reference" value={f.reference} onChange={set('reference')} placeholder="e.g. SB Resolution No." />
                    </div>
                    {['operative_conditions', 'inoperative_part', 'returned'].includes(f.result) && <Textarea label="Conditions, items declared inoperative, or what is missing" rows={2} value={f.conditions} onChange={set('conditions')} />}
                    <Button size="sm" loading={act.isPending} onClick={() => act.mutate(['review', { result: f.result, date: f.date, reference: f.reference, conditions: f.conditions }])}>Record the result</Button>
                  </div>
                )}
              </Step>
            </>
          )}

          <Step done={a.status === 'applied'} current={a.status === 'ready'} title="Applied to the program budgets">
            {a.status === 'applied' && <p className="text-muted">Applied by {who(a.applied.by)} on {fmt(a.applied.at)}.</p>}
            {a.status === 'ready' && head && (
              <div className="space-y-2">
                <p className="text-muted">Every step is recorded. Applying checks the money again, keeps the budget as approved, then changes the program budgets.</p>
                <Button size="sm" loading={act.isPending} onClick={() => act.mutate(['apply', {}])}>Apply to the budget</Button>
              </div>
            )}
          </Step>
        </ol>

        {/* whoever made the request, or the Chairperson (the server checks the same) */}
        {open && (head || String(a.requestedBy?._id) === String(userId)) && (
          <WithdrawBox onWithdraw={(reason) => act.mutate(['withdraw', { reason }])} busy={act.isPending} />
        )}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-subtle">History</p>
          <ol className="mt-1 space-y-1 text-xs text-muted">{[...a.history].reverse().map((h, i) => <li key={i}>{fmt(h.at)} · {who(h.by)} · {h.action.replace('_', ' ')}{h.detail ? `: ${h.detail}` : ''}</li>)}</ol>
        </div>
      </div>
    </Modal>
  );
}

function WithdrawBox({ onWithdraw, busy }) {
  const [on, setOn] = useState(false);
  const [reason, setReason] = useState('');
  if (!on) return <Button size="sm" variant="ghost" onClick={() => setOn(true)}>Withdraw the request</Button>;
  return (
    <div className="space-y-2">
      <Textarea label="Why it is withdrawn" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => setOn(false)}>Back</Button><Button size="sm" variant="danger" loading={busy} disabled={reason.trim().length < 5} onClick={() => onWithdraw(reason)}>Withdraw</Button></div>
    </div>
  );
}
