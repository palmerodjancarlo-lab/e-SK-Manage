// Supporting documents of a program, project or activity (audit F-14): type, date, reference, who may
// see it, and whether the SK Chairperson verified it. A verified document is never removed: a
// corrected one is attached as a new version and the old one is kept as "Replaced".
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { FileText, ExternalLink, Paperclip, Upload, Trash2, Check, X, RefreshCw, Users } from 'lucide-react';
import api from '../../lib/api';
import { cn } from '../../lib/utils';
import { FILE_RULES, fileRuleText, fileProblem } from '../../lib/fileRules';
import { Badge, Button, Input, Select, Textarea, IconButton } from '../ui';
import { useConfirm } from '../../context/confirm-store';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const DOC_TYPES = [['proposal', 'Proposal'], ['activity_design', 'Activity design (itemized budget)'], ['resolution', 'SK Resolution'], ['budget', 'Budget'], ['attendance', 'Attendance sheet'], ['report', 'Report'], ['quotation', 'Quotation / canvass'], ['contract', 'Contract / agreement'], ['photo', 'Photo'], ['other', 'Other']];
const TYPE_WORD = Object.fromEntries(DOC_TYPES);
const STATE = { verified: ['success', 'Verified'], rejected: ['danger', 'Rejected'], superseded: ['default', 'Replaced'], pending: ['warning', 'Not yet reviewed'] };
const base = (type, id) => (type === 'program' ? `/programs/${id}` : `/programs/${type}/${id}`);

export default function DocumentsPanel({ type, owner, canContribute, canReview, userId, onChanged }) {
  const [docs, setDocs] = useState(owner.documents || []);
  const [replacing, setReplacing] = useState(null);
  const sync = (r) => { const o = r.data[type] || r.data.program; if (o?.documents) setDocs(o.documents); onChanged?.(); };
  const live = docs.filter((d) => d.status !== 'superseded');
  const old = docs.filter((d) => d.status === 'superseded');
  return (
    <div className="space-y-4">
      {canContribute && <DocForm type={type} id={owner._id} canPublish={canReview} onDone={sync} />}
      {!docs.length ? <p className="py-4 text-center text-sm text-muted">No documents attached yet.</p> : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {[...live, ...old].map((d) => (
            <DocRow key={d._id} d={d} type={type} ownerId={owner._id} canReview={canReview}
              canRemove={(canReview || String(d.uploadedBy?._id || d.uploadedBy) === String(userId)) && d.status !== 'verified' && d.status !== 'superseded'}
              canReplace={canContribute && d.status !== 'superseded'} replacing={replacing === d._id}
              onReplace={() => setReplacing(replacing === d._id ? null : d._id)} onDone={(r) => { setReplacing(null); sync(r); }} />
          ))}
        </ul>
      )}
      <p className="text-xs text-subtle">Documents are for SK officials. Those marked for members are shown to them once verified.</p>
    </div>
  );
}

function DocRow({ d, type, ownerId, canReview, canRemove, canReplace, replacing, onReplace, onDone }) {
  const confirm = useConfirm();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const state = STATE[d.status || 'pending'];
  const review = useMutation({
    mutationFn: (decision) => api.put(`/programs/${type}/${ownerId}/documents/${d._id}/verify`, { decision, reason: reason.trim() }),
    onSuccess: (r) => { toast.success(r.data.message); setRejecting(false); onDone(r); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });
  const del = useMutation({
    mutationFn: () => api.delete(`${base(type, ownerId)}/documents/${d._id}`),
    onSuccess: (r) => { toast.success(r.data.message); onDone(r); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not remove.'),
  });
  return (
    <li className={cn('space-y-2 px-3 py-2.5', d.status === 'superseded' && 'opacity-60')}>
      <div className="flex items-start gap-3">
        <FileText aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <a href={d.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-sm font-semibold text-fg hover:text-primary hover:underline">
            <span className="truncate">{d.name}</span><ExternalLink aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          </a>
          <p className="text-xs text-subtle">{[TYPE_WORD[d.docType] || 'Other', d.reference, d.docDate && fmt(d.docDate), d.uploadedBy?.firstName && `added by ${d.uploadedBy.firstName} ${d.uploadedBy.lastName}`].filter(Boolean).join(' · ')}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <Badge variant={state[0]}>{state[1]}</Badge>
            {d.visibility === 'members' && <Badge variant="info"><Users className="h-3 w-3" /> For members</Badge>}
            {d.status === 'rejected' && d.rejectReason && <span className="text-xs text-danger">{d.rejectReason}</span>}
          </div>
        </div>
        {canRemove && <IconButton icon={Trash2} tone="danger" label={`Remove ${d.name}`} disabled={del.isPending}
          onClick={async () => { if (await confirm({ title: `Remove ${d.name}?`, message: 'Only a document not yet verified can be removed.', confirmLabel: 'Remove', danger: true })) del.mutate(); }} />}
      </div>
      {d.status !== 'superseded' && (canReview || canReplace) && !rejecting && (
        <div className="flex flex-wrap gap-2 pl-8">
          {canReview && (!d.status || d.status === 'pending') && <>
            <Button size="sm" loading={review.isPending} onClick={() => review.mutate('verify')}><Check className="h-4 w-4" /> Verify</Button>
            <Button size="sm" variant="ghost" onClick={() => setRejecting(true)}><X className="h-4 w-4" /> Reject</Button>
          </>}
          {canReplace && <Button size="sm" variant="ghost" onClick={onReplace}><RefreshCw className="h-4 w-4" /> New version</Button>}
        </div>
      )}
      {rejecting && (
        <div className="space-y-2 pl-8">
          <Textarea label="What is wrong with it?" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. The signatures page is missing" />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>Cancel</Button>
            <Button size="sm" variant="danger" loading={review.isPending} disabled={reason.trim().length < 5} onClick={() => review.mutate('reject')}>Reject</Button>
          </div>
        </div>
      )}
      {replacing && <div className="pl-8"><DocForm type={type} id={ownerId} replaceOf={d} onDone={onDone} /></div>}
    </li>
  );
}

function DocForm({ type, id, replaceOf = null, canPublish = false, onDone }) {
  const [file, setFile] = useState(null);
  const [f, setF] = useState({ name: '', docType: replaceOf?.docType || 'other', reference: replaceOf?.reference || '', docDate: '', visibility: 'officials' });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const m = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await api.post('/upload/document', fd, { timeout: 60000 });
      const body = { ...f, name: f.name.trim() || file.name, url: data.url };
      return replaceOf ? api.post(`/programs/${type}/${id}/documents/${replaceOf._id}/replace`, body) : api.post(`${base(type, id)}/documents`, body);
    },
    onSuccess: (r) => { toast.success(r.data.message || 'Attached.'); setFile(null); setF((x) => ({ ...x, name: '' })); onDone(r); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not upload the file.'),
  });
  return (
    <form className="space-y-3 rounded-xl border border-border p-3" onSubmit={(e) => { e.preventDefault(); if (file && !m.isPending) m.mutate(); }}>
      {replaceOf && <p className="text-xs text-muted">New version of “{replaceOf.name}”. The current one is kept as Replaced.</p>}
      <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-border px-3 py-3 text-sm text-muted hover:border-primary/50 hover:bg-primary/[0.03]">
        <Paperclip aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
        <span className="min-w-0 flex-1"><span className="block truncate">{file ? file.name : 'Choose a file'}</span><span className="block text-xs text-subtle">{fileRuleText(FILE_RULES.document)}</span></span>
        <input type="file" accept={FILE_RULES.document.accept} className="sr-only" aria-label="Attach a document"
          onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ''; const bad = fileProblem(x, FILE_RULES.document); if (bad) { toast.error(bad); return; } setFile(x || null); if (x && !f.name) setF((v) => ({ ...v, name: x.name.replace(/\.[^.]+$/, '') })); }} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Document name" value={f.name} onChange={set('name')} placeholder="e.g. SK Resolution No. 7" />
        <Select label="Type" value={f.docType} onChange={set('docType')}>{DOC_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        <Input label="Reference No. (optional)" value={f.reference} onChange={set('reference')} placeholder="e.g. SK Res. No. 7, s. 2026" />
        <Input label="Date on the document (optional)" type="date" value={f.docDate} onChange={set('docDate')} />
        {canPublish && !replaceOf && (
          <Select label="Who may see it" value={f.visibility} onChange={set('visibility')}>
            <option value="officials">SK officials only</option>
            <option value="members">Members too (once verified)</option>
          </Select>
        )}
      </div>
      <div className="flex justify-end"><Button type="submit" size="sm" loading={m.isPending} disabled={!file}><Upload className="h-4 w-4" /> {replaceOf ? 'Attach new version' : 'Attach'}</Button></div>
    </form>
  );
}
