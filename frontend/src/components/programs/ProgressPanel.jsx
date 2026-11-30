// Physical progress of a PPA, worked out by the system (backend utils/progress.js): each project's
// completed activities out of its activities that are not cancelled, and the program's projects
// weighted by their allocated budget. Nobody types the percentage in. A program with no projects can
// still use milestones (audit F-31): an official reports one done with evidence, the SK Chairperson
// verifies it or sends it back. It is never worked out from money (that is the Budget & funding tab).
// Below it: every stage change, with who and why (kept even if a progress update is removed).
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { CheckCircle2, Circle, Clock, Plus, Trash2, Undo2, ShieldCheck } from 'lucide-react';
import api from '../../lib/api';
import { cn } from '../../lib/utils';
import { statusLabel, stageOf } from '../../lib/programs';
import { Button, Input, Textarea, IconButton } from '../ui';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const who = (u) => (u?.firstName ? `${u.firstName} ${u.lastName}` : '');
const UNDER_WAY = ['ongoing', 'implemented'];

// the program's progress from its projects (same rule as the server)
function programProgress(projects = []) {
  const live = projects.filter((x) => x.status !== 'cancelled');
  const budget = live.reduce((s, x) => s + (x.allocatedBudget || 0), 0);
  const weight = (x) => (budget > 0 ? (x.allocatedBudget || 0) / budget : 1 / live.length);
  return { live, budget, weight, pct: live.length ? Math.round(live.reduce((s, x) => s + weight(x) * (x.progress?.pct || 0), 0) * 10) / 10 : null };
}

function AutoProgress({ projects }) {
  const { live, budget, weight, pct } = programProgress(projects);
  return (
    <section aria-labelledby="ap-title" className="space-y-3">
      <div>
        <h3 id="ap-title" className="font-semibold text-fg">Physical progress</h3>
        <p className="text-xs text-muted">Worked out from the activities marked Completed. {budget > 0 ? 'Each project counts by its share of the budget.' : 'Each project counts the same until they have budgets.'} Cancelled ones are left out. Spending is shown separately under Budget &amp; funding.</p>
      </div>
      <p className="text-2xl font-bold tabular-nums text-fg">{pct}% <span className="text-sm font-normal text-muted">of the work done</span></p>
      <div className="h-2.5 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${pct}% of the work done`}><div className="h-full rounded-full bg-success" style={{ width: `${pct}%` }} /></div>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <caption className="sr-only">Progress by project</caption>
          <thead className="bg-surface2 text-left text-xs text-muted"><tr><th scope="col" className="px-3 py-2 font-semibold">Project</th><th scope="col" className="px-3 py-2 font-semibold">Activities done</th><th scope="col" className="px-3 py-2 text-right font-semibold">Counts for</th><th scope="col" className="px-3 py-2 text-right font-semibold">Done</th></tr></thead>
          <tbody className="divide-y divide-border">
            {live.map((x) => (
              <tr key={x._id}>
                <td className="px-3 py-2 text-fg">{x.title}</td>
                <td className="px-3 py-2 tabular-nums text-muted">{x.progress?.total ? `${x.progress.completed} of ${x.progress.total}` : x.status === 'completed' ? 'Completed' : 'None yet'}</td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">{Math.round(weight(x) * 1000) / 10}%</td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums text-fg">{x.progress?.pct ?? 0}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function ProgressPanel({ program: p, projects = [], canManage, canPlan, canContribute, onChanged }) {
  const auto = projects.some((x) => x.status !== 'cancelled');
  const ms = p.milestones || [];
  const verified = ms.reduce((s, m) => s + (m.verifiedAt ? m.weight : 0), 0);
  const reported = ms.reduce((s, m) => s + (m.doneAt && !m.verifiedAt ? m.weight : 0), 0);
  const [planning, setPlanning] = useState(false);
  const canReport = canContribute && UNDER_WAY.includes(stageOf(p.status));

  return (
    <div className="space-y-6">
      {auto ? <AutoProgress projects={projects} /> : (
      <section aria-labelledby="pp-title" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 id="pp-title" className="font-semibold text-fg">Physical progress</h3>
            <p className="text-xs text-muted">This program has no projects yet, so its progress counts milestones the SK Chairperson verified. Once it has projects, progress is worked out from their activities. Spending is shown separately under Budget &amp; funding.</p>
          </div>
          {canPlan && !planning && <Button size="sm" variant="outline" onClick={() => setPlanning(true)}>{ms.length ? 'Edit milestones' : 'Plan milestones'}</Button>}
        </div>

        {ms.length > 0 && !planning && (
          <div>
            <div className="flex items-baseline justify-between text-sm">
              <span className="text-2xl font-bold tabular-nums text-fg">{verified}% <span className="text-sm font-normal text-muted">of the planned work, by milestone weight</span></span>
              {reported > 0 && <span className="text-xs text-muted">{reported}% more reported, waiting for verification</span>}
            </div>
            <div className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-surface2" role="img" aria-label={`${verified}% verified${reported ? `, ${reported}% reported` : ''}`}>
              <span className="bg-success" style={{ width: `${verified}%` }} />
              <span className="bg-warning/60" style={{ width: `${reported}%` }} />
            </div>
          </div>
        )}

        {planning ? <PlanForm program={p} onClose={() => setPlanning(false)} onDone={() => { setPlanning(false); onChanged(); }} />
          : !ms.length ? <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-sm text-muted">No milestones yet. {canPlan ? 'Plan them to track physical progress, e.g. venue booked 20%, games held 50%, awarding 30%.' : 'The SK Chairperson or Secretary can plan them.'}</p>
          : (
            <ol className="divide-y divide-border rounded-xl border border-border">
              {ms.map((m) => <MilestoneRow key={m._id} p={p} m={m} canManage={canManage} canReport={canReport} onChanged={onChanged} />)}
            </ol>
          )}
        {ms.length > 0 && !canReport && canContribute && <p className="text-xs text-subtle">Milestones are reported while the program is Ongoing or Completed.</p>}
      </section>
      )}

      <section aria-labelledby="sh-title">
        <h3 id="sh-title" className="font-semibold text-fg">Stage history</h3>
        {!(p.statusHistory || []).length ? <p className="mt-1 text-sm text-muted">No stage changes recorded yet. Changes made from now on are listed here.</p> : (
          <ol className="mt-2 space-y-2 text-sm">
            {[...p.statusHistory].reverse().map((h, i) => (
              <li key={i} className="flex flex-col gap-0.5 rounded-lg bg-surface2/50 px-3 py-2">
                <span className="text-fg">
                  {h.from ? <>{statusLabel(stageOf(h.from))} → <span className="font-semibold">{statusLabel(stageOf(h.to))}</span></> : <>Created as <span className="font-semibold">{statusLabel(stageOf(h.to))}</span></>}
                </span>
                <span className="text-xs text-subtle">{fmt(h.at)}{who(h.by) ? ` · ${who(h.by)}` : ''}{h.reason ? ` · ${h.reason}` : ''}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function MilestoneRow({ p, m, canManage, canReport, onChanged }) {
  const [reporting, setReporting] = useState(false);
  const [returning, setReturning] = useState(false);
  const [text, setText] = useState('');
  const done = (r) => { toast.success(r.data.message); setReporting(false); setReturning(false); setText(''); onChanged(); };
  const fail = (e) => toast.error(e.response?.data?.message || 'Could not save.');
  const report = useMutation({ mutationFn: () => api.post(`/programs/${p._id}/milestones/${m._id}/done`, { evidence: text.trim() }), onSuccess: done, onError: fail });
  const decide = useMutation({ mutationFn: (decision) => api.put(`/programs/${p._id}/milestones/${m._id}/verify`, { decision, reason: text.trim() }), onSuccess: done, onError: fail });
  const state = m.verifiedAt ? 'verified' : m.doneAt ? 'reported' : 'open';
  const Icon = { verified: CheckCircle2, reported: Clock, open: Circle }[state];

  return (
    <li className="space-y-2 px-3 py-3">
      <div className="flex items-start gap-3">
        <Icon aria-hidden="true" className={cn('mt-0.5 h-5 w-5 shrink-0', state === 'verified' ? 'text-success' : state === 'reported' ? 'text-warning' : 'text-subtle')} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-fg">{m.title} <span className="font-normal tabular-nums text-muted">· {m.weight}%</span></p>
          <p className="text-xs text-muted">
            {state === 'verified' && `Verified ${fmt(m.verifiedAt)}${who(m.verifiedBy) ? ` by ${who(m.verifiedBy)}` : ''}`}
            {state === 'reported' && `Reported done ${fmt(m.doneAt)}${who(m.doneBy) ? ` by ${who(m.doneBy)}` : ''}; waiting for the SK Chairperson`}
            {state === 'open' && (m.returnedReason ? `Sent back: ${m.returnedReason}` : 'Not done yet')}
          </p>
          {m.evidence && state !== 'open' && <p className="mt-1 text-sm text-fg"><span className="text-muted">Evidence:</span> {m.evidence}</p>}
        </div>
        {state === 'open' && canReport && !reporting && <Button size="sm" variant="outline" onClick={() => setReporting(true)}>Report done</Button>}
        {state === 'reported' && canManage && !returning && (
          <div className="flex shrink-0 gap-2">
            <Button size="sm" loading={decide.isPending} onClick={() => decide.mutate('verify')}><ShieldCheck className="h-4 w-4" /> Verify</Button>
            <Button size="sm" variant="ghost" onClick={() => setReturning(true)}><Undo2 className="h-4 w-4" /> Send back</Button>
          </div>
        )}
      </div>
      {(reporting || returning) && (
        <div className="space-y-2 pl-8">
          <Textarea label={reporting ? 'What shows it is done?' : 'What is missing? (they will see this)'} rows={2} value={text} onChange={(e) => setText(e.target.value)}
            placeholder={reporting ? 'e.g. Score sheets of all 12 games are in the Files tab' : 'e.g. Only 8 of the 12 score sheets are attached'} />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => { setReporting(false); setReturning(false); setText(''); }}>Cancel</Button>
            {reporting
              ? <Button size="sm" loading={report.isPending} disabled={text.trim().length < 10} onClick={() => report.mutate()}>Report done</Button>
              : <Button size="sm" variant="danger" loading={decide.isPending} disabled={text.trim().length < 5} onClick={() => decide.mutate('return')}>Send back</Button>}
          </div>
        </div>
      )}
    </li>
  );
}

function PlanForm({ program: p, onClose, onDone }) {
  const [rows, setRows] = useState(() => ((p.milestones || []).length
    ? p.milestones.map((m) => ({ _id: m._id, title: m.title, weight: String(m.weight), fixed: !!(m.doneAt || m.verifiedAt) }))
    : [{ title: '', weight: '' }]));
  const total = rows.reduce((s, r) => s + (Number(r.weight) || 0), 0);
  const set = (i, k, v) => setRows((l) => l.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const m = useMutation({
    mutationFn: () => api.put(`/programs/${p._id}/milestones`, { milestones: rows.map((r) => ({ _id: r._id, title: r.title.trim(), weight: Number(r.weight) })) }),
    onSuccess: (r) => { toast.success(r.data.message); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });
  return (
    <div className="space-y-3 rounded-xl border border-border p-3">
      {rows.map((r, i) => (
        <div key={r._id || i} className="grid grid-cols-[minmax(0,1fr)_5.5rem_40px] items-end gap-2">
          <Input label={i === 0 ? 'Milestone' : undefined} aria-label={`Milestone ${i + 1}`} value={r.title} disabled={r.fixed} onChange={(e) => set(i, 'title', e.target.value)} placeholder="e.g. Elimination games held" />
          <Input label={i === 0 ? 'Weight %' : undefined} aria-label={`Weight of milestone ${i + 1}`} type="number" min="1" max="100" value={r.weight} disabled={r.fixed} onChange={(e) => set(i, 'weight', e.target.value)} />
          <IconButton icon={Trash2} label={`Remove milestone ${i + 1}`} tone="danger" disabled={r.fixed} onClick={() => setRows((l) => l.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button size="sm" variant="ghost" onClick={() => setRows((l) => [...l, { title: '', weight: '' }])}><Plus className="h-4 w-4" /> Add a milestone</Button>
        <p className={cn('text-sm tabular-nums', total === 100 ? 'text-success' : 'text-muted')}>Total {total}% {total !== 100 && '(must be 100%)'}</p>
      </div>
      {rows.some((r) => r.fixed) && <p className="text-xs text-subtle">Milestones already reported or verified keep their name and weight.</p>}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
        <Button size="sm" loading={m.isPending} disabled={(rows.length > 0 && total !== 100) || rows.some((r) => !r.title.trim())} onClick={() => m.mutate()}>Save milestones</Button>
      </div>
    </div>
  );
}
