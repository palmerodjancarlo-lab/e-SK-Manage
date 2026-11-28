// Program (PPA) details: who it's for, progress log, projects & activities (with attendance),
// photos and supporting documents. Everyone in the consoles can read it; the Chairperson
// (canManage) manages it. The head of the PPA's committee (canContribute) may post progress
// notes and attach files, and remove only their own. Only the Chairperson changes the stage.
// Any SK officer can record attendance and add photos.
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Users, MessageSquarePlus, Trash2, EyeOff, Loader2 } from 'lucide-react';
import api from '../../lib/api';
import { cn } from '../../lib/utils';
import { STATUS_DOT, statusLabel, stageOf, STAGE_FLOW, nextStages, isBackStage, PROGRAM_STAGES } from '../../lib/programs';
import { useBudgetRef } from '../../lib/budget';
import StageTrack from './StageTrack';
import RecordStamp from '../ui/RecordStamp';
import StageSuggestion from './StageSuggestion';
import { useStageSuggestions } from '../../lib/stageSuggestions';
import { Modal, Button, Textarea, Input, Select, IconButton, Badge } from '../ui';
import BudgetTrail from './BudgetTrail';
import ProjectsPanel from './ProjectsPanel';
import PhotosPanel from './PhotosPanel';
import ProgressPanel from './ProgressPanel';
import DocumentsPanel from './DocumentsPanel';
import AtGlance from './AtGlance';
import { useConfirm } from '../../context/confirm-store';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');

export default function ProgramDetail({ program: p, canManage, canPlan = canManage, canContribute = canManage, userId, onClose, onChanged }) {
  const mine = (by) => canManage || (canContribute && by && String(by._id || by) === String(userId));
  const [tab, setTab] = useState('updates');
  const updates = [...(p.progressUpdates || [])].reverse();
  const docs = p.documents || [];

  return (
    <Modal open onClose={onClose} size="xl" title={p.title}
      description={[p.category, p.referenceCode].filter(Boolean).join(' · ')}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {/* the stage track below shows the stage; only Cancelled needs saying here */}
          {stageOf(p.status) === 'cancelled' && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-0.5 text-xs font-semibold text-fg">
              <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', STATUS_DOT.cancelled)} />{statusLabel('cancelled')}
            </span>
          )}
          {p.personResponsible && <Badge variant="default">{p.personResponsible}</Badge>}
          {!canManage && canContribute && <Badge variant="success">You can update it</Badge>}
          {p.showToKabataan === false && <Badge variant="default"><EyeOff className="h-3 w-3" /> Hidden from kabataan</Badge>}
        </div>
        <StageTrack status={p.status} />
        {canManage && <DueStage id={p._id} />}
        {stageOf(p.status) === 'cancelled' && p.cancelReason && (
          <p className="rounded-xl border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-fg"><span className="font-semibold text-danger">Cancelled:</span> {p.cancelReason}</p>
        )}
        {p.stageRequest?.to && <StageRequest program={p} canDecide={canManage} onDone={onChanged} />}
        <RecordStamp record={p} />
        <AtGlance program={p} />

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
          {[['updates', 'Updates', updates.length], ['progress', 'Progress'], ['budget', 'Budget & funding'], ['projects', 'Projects & activities'], ['photos', 'Photos', (p.photos || []).length], ['documents', 'Files', docs.length]].map(([k, label, n]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={cn('inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors',
                tab === k ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>
              {label}{n > 0 && <span className="rounded bg-surface2 px-1.5 text-xs tabular-nums text-muted">{n}</span>}
            </button>
          ))}
        </div>

        {tab === 'budget' && <BudgetTrail program={p} />}
        {tab === 'progress' && <ProgressPanel program={p} canManage={canManage} canPlan={canPlan} canContribute={canContribute} onChanged={onChanged} />}
        {tab === 'projects' && <ProjectsPanel program={p} canManage={canManage} canContribute={canContribute} userId={userId} onChanged={onChanged} />}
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

        {tab === 'documents' && <DocumentsPanel key={p._id} type="program" owner={p} canContribute={canContribute} canReview={canManage} userId={userId} onChanged={onChanged} />}
      </div>
    </Modal>
  );
}

// The system's note when this PPA's next stage is due (the Chairperson confirms)
export function DueStage({ id }) {
  const q = useStageSuggestions();
  const s = (q.data || []).find((x) => x._id === id);
  return s ? <StageSuggestion s={s} /> : null;
}

export function RemoveButton({ label, url, onDone }) {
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
// An officer's request to move the PPA to another stage; the Chairperson approves or declines
export function StageRequest({ program: p, canDecide, onDone }) {
  const r = p.stageRequest;
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const m = useMutation({
    mutationFn: (decision) => api.put(`/programs/${p._id}/stage-request`, { decision, reason: reason.trim() }),
    onSuccess: (res) => { toast.success(res.data.message); setDeclining(false); setReason(''); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });
  const who = r.requestedBy ? `${r.requestedBy.firstName} ${r.requestedBy.lastName}` : 'An officer';
  return (
    <div className="space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-3">
      <p className="text-sm text-fg"><span className="font-semibold">{who}</span> asks to move this PPA to <span className="font-semibold">{statusLabel(stageOf(r.to))}</span>{r.note ? `: “${r.note}”` : '.'}</p>
      {canDecide ? (
        declining ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1"><Textarea label="Why not? (they will see this)" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => setDeclining(false)}>Back</Button>
              <Button variant="danger" size="sm" loading={m.isPending} disabled={reason.trim().length < 3} onClick={() => m.mutate('decline')}>Decline</Button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <Button size="sm" loading={m.isPending} onClick={() => m.mutate('approve')}>Approve and move it</Button>
            <Button size="sm" variant="outline" onClick={() => setDeclining(true)}>Decline</Button>
          </div>
        )
      ) : <p className="text-xs text-muted">Waiting for the SK Chairperson’s approval.</p>}
    </div>
  );
}

export function UpdateForm({ program, canStage, onDone }) {
  const ref = useBudgetRef();
  const current = stageOf(program.status);
  const [note, setNote] = useState('');
  const [status, setStatus] = useState('');
  const next = STAGE_FLOW[STAGE_FLOW.indexOf(current) + 1];
  // forward only; the Chairperson may correct a mistake (move it back) with a reason
  const [fixing, setFixing] = useState(false);
  const choices = fixing ? PROGRAM_STAGES.filter((s) => s !== current) : nextStages(current);
  const pick = (ref.data?.stages || []).find((s) => s.key === status);
  const cancelling = status === 'cancelled';
  const correcting = canStage && isBackStage(current, status);
  const ready = cancelling || correcting ? note.trim().length >= 10 : !!note.trim();
  const m = useMutation({
    mutationFn: () => api.post(`/programs/${program._id}/updates`, { note: note.trim(), status, ...(correcting ? { correction: true } : {}) }),
    onSuccess: (r) => { toast.success(status && canStage ? `Moved to ${statusLabel(status)}.` : (r.data.message || 'Posted.')); setNote(''); setStatus(''); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not post.'),
  });
  return (
    <form className="space-y-3 rounded-xl border border-border p-3" onSubmit={(e) => { e.preventDefault(); if (ready && !m.isPending) m.mutate(); }}>
      <Textarea label={correcting ? 'Why the stage is being corrected (required)' : cancelling ? 'Reason for cancelling (required)' : 'Post a progress update'} rows={2} value={note} onChange={(e) => setNote(e.target.value)}
        hint={correcting ? 'Kept in the stage history as a correction, and in the Audit Logs. At least 10 characters.' : cancelling ? 'Kept on the program and shown with its stage. At least 10 characters.' : undefined}
        placeholder={cancelling ? 'e.g. The venue is unavailable and the budget was realigned to the Sports Fest per SK Resolution No. 9.' : current === 'proposed' ? 'e.g. SK Resolution No. 7 approved; venue booked.' : 'e.g. Elimination games finished; 96 players took part.'} />
      {canStage && (
        <label className="flex cursor-pointer items-start gap-2.5 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[rgb(var(--primary))]" checked={fixing} onChange={(e) => { setFixing(e.target.checked); if (!e.target.checked && isBackStage(current, status)) setStatus(''); }} />
          <span><span className="font-semibold text-fg">Correct a mistake</span><span className="block text-xs text-muted">Lets you move the stage back to an earlier one, with a reason.</span></span>
        </label>
      )}
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        {/* The Chairperson moves the stage; an officer asks, and the Chairperson approves */}
        <Select label={canStage ? 'Stage' : 'Ask the Chairperson to move it to'} value={status} onChange={(e) => setStatus(e.target.value)}
          hint={pick ? pick.description : !choices.length ? 'This is its last stage.' : canStage ? `${next ? `Next stage: ${statusLabel(next)}. ` : ''}A stage can’t be moved back once changed.` : 'Your update is posted now; the stage moves once the SK Chairperson approves.'}>
          <option value="">Keep “{statusLabel(current)}”</option>
          {choices.map((s) => <option key={s} value={s}>{s === next ? `${statusLabel(s)} (next)` : statusLabel(s)}</option>)}
        </Select>
        <Button type="submit" variant={cancelling || correcting ? 'danger' : 'primary'} loading={m.isPending} disabled={!ready}><MessageSquarePlus className="h-4 w-4" /> {correcting ? 'Correct the stage' : cancelling ? 'Cancel program' : 'Post'}</Button>
      </div>
    </form>
  );
}
