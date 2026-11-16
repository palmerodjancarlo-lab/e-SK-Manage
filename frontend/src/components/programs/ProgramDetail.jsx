// Program (PPA) details: who it's for, progress log, projects & activities (with attendance),
// photos and supporting documents. Everyone in the consoles can read it; the Chairperson
// (canManage) manages it. The head of the PPA's committee (canContribute) may post progress
// notes and attach files, and remove only their own. Only the Chairperson changes the stage.
// Any SK officer can record attendance and add photos.
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Users, MessageSquarePlus, Paperclip, Trash2, FileText, Upload, ExternalLink, EyeOff, Loader2 } from 'lucide-react';
import api from '../../lib/api';
import { cn } from '../../lib/utils';
import { STATUS_DOT, statusLabel, stageOf, STAGE_FLOW } from '../../lib/programs';
import { useBudgetRef } from '../../lib/budget';
import StageTrack from './StageTrack';
import RecordStamp from '../ui/RecordStamp';
import { Modal, Button, Textarea, Input, Select, IconButton, Badge } from '../ui';
import ProjectsPanel from './ProjectsPanel';
import PhotosPanel from './PhotosPanel';
import { useConfirm } from '../../context/confirm-store';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');

export default function ProgramDetail({ program: p, canManage, canContribute = canManage, userId, onClose, onChanged }) {
  const mine = (by) => canManage || (canContribute && by && String(by._id || by) === String(userId));
  const [tab, setTab] = useState('updates');
  const updates = [...(p.progressUpdates || [])].reverse();
  const docs = p.documents || [];

  return (
    <Modal open onClose={onClose} size="xl" title={p.title}
      description={[p.category, p.referenceCode].filter(Boolean).join(' · ')}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-0.5 text-xs font-semibold text-fg">
            <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', STATUS_DOT[stageOf(p.status)] || 'bg-subtle')} />{statusLabel(stageOf(p.status))}
          </span>
          {p.personResponsible && <Badge variant="default">{p.personResponsible}</Badge>}
          {!canManage && canContribute && <Badge variant="success">Your committee</Badge>}
          {p.showToKabataan === false && <Badge variant="default"><EyeOff className="h-3 w-3" /> Hidden from kabataan</Badge>}
        </div>
        <StageTrack status={p.status} />
        <RecordStamp record={p} />

        <div className="flex items-start gap-3 rounded-xl bg-surface2/60 p-3">
          <Users aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="text-sm">
            <p className="font-semibold text-fg">Target beneficiaries</p>
            <p className="text-muted">
              {[p.beneficiaryCount != null ? `${p.beneficiaryCount.toLocaleString()} people` : '', (p.beneficiaryGroups || []).join(', '), p.openAge ? 'open age (adults may also benefit)' : '', p.targetBeneficiaries].filter(Boolean).join(' · ') || 'Not set yet.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface2 p-1 sm:flex" role="tablist" aria-label="Program details">
          {[['updates', 'Updates', updates.length], ['projects', 'Projects & activities'], ['photos', 'Photos', (p.photos || []).length], ['documents', 'Files', docs.length]].map(([k, label, n]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={cn('inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors',
                tab === k ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>
              {label}{n > 0 && <span className="rounded bg-surface2 px-1.5 text-xs tabular-nums text-muted">{n}</span>}
            </button>
          ))}
        </div>

        {tab === 'projects' && <ProjectsPanel program={p} canManage={canManage} onChanged={onChanged} />}
        {tab === 'photos' && <PhotosPanel program={p} canManage={canManage} onChanged={onChanged} />}

        {tab === 'updates' && (
          <div className="space-y-4">
            {canContribute && <UpdateForm program={p} canStage={canManage} onDone={onChanged} />}
            {updates.length === 0 ? <p className="py-4 text-center text-sm text-muted">No progress updates yet.</p> : (
              <ol className="relative space-y-4 border-l-2 border-border pl-5">
                {updates.map((u) => (
                  <li key={u._id} className="relative">
                    <span aria-hidden="true" className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-surface bg-primary" />
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs text-subtle">
                          {fmt(u.postedAt)}{u.postedBy?.firstName ? ` · ${u.postedBy.firstName} ${u.postedBy.lastName}` : ''}
                          {u.status ? ` · moved to ${statusLabel(stageOf(u.status))}` : ''}
                        </p>
                        <p className="mt-0.5 whitespace-pre-line text-sm text-fg">{u.note}</p>
                      </div>
                      {mine(u.postedBy) && (canManage || !u.status) && <RemoveButton label="Remove this update" url={`/programs/${p._id}/updates/${u._id}`} onDone={onChanged} />}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        {tab === 'documents' && (
          <div className="space-y-4">
            {canContribute && <DocumentForm program={p} onDone={onChanged} />}
            {docs.length === 0 ? <p className="py-4 text-center text-sm text-muted">No documents attached yet.</p> : (
              <ul className="divide-y divide-border rounded-xl border border-border">
                {docs.map((d) => (
                  <li key={d._id} className="flex items-center gap-3 px-3 py-2.5">
                    <FileText aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
                    <div className="min-w-0 flex-1">
                      <a href={d.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 truncate text-sm font-semibold text-fg hover:text-primary hover:underline">
                        <span className="truncate">{d.name}</span><ExternalLink aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                      </a>
                      <p className="text-xs text-subtle">{fmt(d.uploadedAt)}{d.uploadedBy?.firstName ? ` · ${d.uploadedBy.firstName} ${d.uploadedBy.lastName}` : ''}</p>
                    </div>
                    {mine(d.uploadedBy) && <RemoveButton label={`Remove ${d.name}`} url={`/programs/${p._id}/documents/${d._id}`} onDone={onChanged} />}
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-subtle">Documents are for SK officers only; kabataan don’t see them.</p>
          </div>
        )}
      </div>
    </Modal>
  );
}

function RemoveButton({ label, url, onDone }) {
  const confirm = useConfirm();
  const m = useMutation({
    mutationFn: () => api.delete(url),
    onSuccess: (r) => { toast.success(r.data.message || 'Removed.'); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not remove.'),
  });
  return <IconButton icon={m.isPending ? Loader2 : Trash2} tone="danger" label={label} disabled={m.isPending}
    onClick={async () => { if (await confirm({ title: `${label}?`, message: 'This can’t be undone from here.', confirmLabel: label, danger: true })) m.mutate(); }} />;
}

// Progress is the program's stage (the SK's basis) — each move is a dated, logged update
function UpdateForm({ program, canStage, onDone }) {
  const ref = useBudgetRef();
  const current = stageOf(program.status);
  const [note, setNote] = useState('');
  const [status, setStatus] = useState('');
  const next = STAGE_FLOW[STAGE_FLOW.indexOf(current) + 1];
  const choices = [...STAGE_FLOW, 'cancelled'].filter((s) => s !== current);
  const pick = (ref.data?.stages || []).find((s) => s.key === status);
  const m = useMutation({
    mutationFn: () => api.post(`/programs/${program._id}/updates`, { note: note.trim(), status }),
    onSuccess: (r) => { toast.success(status ? `Moved to ${statusLabel(status)}.` : (r.data.message || 'Posted.')); setNote(''); setStatus(''); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not post.'),
  });
  return (
    <form className="space-y-3 rounded-xl border border-border p-3" onSubmit={(e) => { e.preventDefault(); if (note.trim() && !m.isPending) m.mutate(); }}>
      <Textarea label="Post a progress update" rows={2} value={note} onChange={(e) => setNote(e.target.value)}
        placeholder={current === 'proposed' ? 'e.g. SK Resolution No. 7 approved; venue booked.' : 'e.g. Elimination games finished; 96 players took part.'} />
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        {canStage ? (
          <Select label="Stage" value={status} onChange={(e) => setStatus(e.target.value)}
            hint={pick ? pick.description : next ? `Next stage: ${statusLabel(next)}.` : undefined}>
            <option value="">Keep “{statusLabel(current)}”</option>
            {choices.map((s) => <option key={s} value={s}>{s === next ? `${statusLabel(s)} (next)` : statusLabel(s)}</option>)}
          </Select>
        ) : <p className="text-xs text-subtle">Stage: <span className="font-semibold text-fg">{statusLabel(current)}</span>. Only the SK Chairperson moves a PPA to the next stage.</p>}
        <Button type="submit" loading={m.isPending} disabled={!note.trim()}><MessageSquarePlus className="h-4 w-4" /> Post</Button>
      </div>
    </form>
  );
}

function DocumentForm({ program, onDone }) {
  const [file, setFile] = useState(null);
  const [name, setName] = useState('');
  const m = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await api.post('/upload/document', fd, { timeout: 60000 });
      return api.post(`/programs/${program._id}/documents`, { name: name.trim() || file.name, url: data.url });
    },
    onSuccess: (r) => { toast.success(r.data.message || 'Attached.'); setFile(null); setName(''); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not upload the file.'),
  });
  return (
    <form className="space-y-3 rounded-xl border border-border p-3" onSubmit={(e) => { e.preventDefault(); if (file && !m.isPending) m.mutate(); }}>
      <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-border px-3 py-3 text-sm text-muted hover:border-primary/50 hover:bg-primary/[0.03]">
        <Paperclip aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
        <span className="min-w-0 flex-1 truncate">{file ? file.name : 'Choose a PDF or photo (up to 5 MB)'}</span>
        <input type="file" accept="application/pdf,image/*" className="sr-only" aria-label="Attach a document"
          onChange={(e) => { const f = e.target.files?.[0]; if (f && f.size > 5 * 1024 * 1024) { toast.error('That file is over 5 MB.'); return; } setFile(f || null); if (f && !name) setName(f.name.replace(/\.[^.]+$/, '')); }} />
      </label>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <Input label="Document name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Project proposal, SK Resolution No. 5" />
        <Button type="submit" loading={m.isPending} disabled={!file}><Upload className="h-4 w-4" /> Attach</Button>
      </div>
    </form>
  );
}
