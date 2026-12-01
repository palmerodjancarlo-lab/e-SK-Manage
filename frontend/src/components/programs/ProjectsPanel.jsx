// Projects and activities under a program (PPA): Program → Project → Activity.
// The Chairperson (canManage) adds/edits/removes them; every SK officer can record
// activity attendance, which awards kabataan their prorated (and priority-adjusted) points.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Plus, Pencil, Trash2, CalendarRange, MapPin, Star, ClipboardCheck, ChevronDown, Wallet, FolderOpen, FileSpreadsheet, Printer, Paperclip, QrCode, Power, UserCheck, X } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import api from '../../lib/api';
import DocumentsPanel from './DocumentsPanel';
import CriterionSelect from '../points/CriterionSelect';
import { peso, cn, localDateInput } from '../../lib/utils';
import { STATUS_DOT, statusLabel, statusChoices, isBackStatus, PROGRAM_STATUSES } from '../../lib/programs';
import { Button, Input, Textarea, Select, Modal, IconButton, Spinner, Avatar } from '../ui';
import { downloadActivityAttendanceXlsx, printActivityAttendance } from '../../lib/attendance';
import { useProgramAccess } from '../../lib/programAccess';
import { useBudgetRef } from '../../lib/budget';
import { useLists, withCurrent } from '../../lib/lists';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const range = (a, b) => (a ? `${fmt(a)}${b ? ` – ${fmt(b)}` : ''}` : 'Dates not set');
const errMsg = (e, fallback) => e.response?.data?.message || fallback;

export function Status({ status }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-0.5 text-xs font-semibold text-fg">
      <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', STATUS_DOT[status] || 'bg-subtle')} />{statusLabel(status)}
    </span>
  );
}

export default function ProjectsPanel({ program, canManage, canContribute = canManage, userId, onChanged }) {
  const qc = useQueryClient();
  const key = ['program-projects', program._id];
  const { data: projects = [], isLoading } = useQuery({
    queryKey: key,
    queryFn: async () => (await api.get(`/programs/${program._id}/projects`)).data.projects || [],
  });
  const [projForm, setProjForm] = useState(null);  // { data } | null
  const [actForm, setActForm] = useState(null);    // { project, data }
  const [attendFor, setAttendFor] = useState(null); // activity
  const [confirm, setConfirm] = useState(null);    // { label, url }
  const [filesFor, setFilesFor] = useState(null);  // { type: 'project'|'activity', owner }
  const refresh = () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ['project-activities'] }); onChanged?.(); };

  const delM = useMutation({
    mutationFn: (url) => api.delete(url),
    onSuccess: (r) => { toast.success(r.data.message || 'Deleted.'); setConfirm(null); refresh(); },
    onError: (e) => toast.error(errMsg(e, 'Could not delete.')),
  });

  if (isLoading) return <div className="flex justify-center py-8" role="status"><Spinner className="h-6 w-6 text-primary" /><span className="sr-only">Loading…</span></div>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">{projects.length ? `${projects.length} project${projects.length === 1 ? '' : 's'} in this program.` : 'No projects yet.'}</p>
        {canManage && <Button size="sm" onClick={() => setProjForm({ data: {} })}><Plus className="h-4 w-4" /> Add project</Button>}
      </div>

      {projects.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-4 py-8 text-center">
          <FolderOpen aria-hidden="true" className="h-8 w-8 text-subtle" />
          <p className="text-sm text-muted">{canManage ? 'Break this program into projects, then add the activities kabataan attend.' : 'The Chairperson hasn’t added projects to this program yet.'}</p>
        </div>
      )}

      {projects.map((p) => (
        <ProjectCard key={p._id} project={p} canManage={canManage}
          onEdit={() => setProjForm({ data: p })}
          onDelete={() => setConfirm({ label: `Move project “${p.title}” and its activities to the Archive? The Chairperson can restore them from the Archive.`, url: `/programs/projects/${p._id}` })}
          onAddActivity={() => setActForm({ project: p, data: {} })}
          onEditActivity={(a) => setActForm({ project: p, data: a })}
          onDeleteActivity={(a) => setConfirm({ label: `Move activity “${a.title}” to the Archive? Points already earned stay with the members, and it can be restored from the Archive.`, url: `/programs/activities/${a._id}` })}
          onAttendance={setAttendFor} onFiles={(type, owner) => setFilesFor({ type, owner })} />
      ))}

      {projForm && <ProjectForm program={program} projects={projects} data={projForm.data} onClose={() => setProjForm(null)} onDone={() => { setProjForm(null); refresh(); }} />}
      {actForm && <ActivityForm project={actForm.project} data={actForm.data} onClose={() => setActForm(null)} onDone={() => { setActForm(null); refresh(); }} />}
      {filesFor && (
        <Modal open onClose={() => setFilesFor(null)} size="lg" title={`Files: ${filesFor.owner.title}`} footer={<Button variant="outline" onClick={() => setFilesFor(null)}>Close</Button>}>
          <DocumentsPanel type={filesFor.type} owner={filesFor.owner} canContribute={canContribute} canReview={canManage} userId={userId} onChanged={refresh} />
        </Modal>
      )}
      {attendFor && <AttendanceModal activity={attendFor} onClose={() => setAttendFor(null)} onDone={refresh} />}
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="Move to the Archive?"
        footer={<><Button variant="outline" onClick={() => setConfirm(null)}>Cancel</Button><Button variant="danger" loading={delM.isPending} onClick={() => delM.mutate(confirm.url)}>Move to Archive</Button></>}>
        <p className="text-sm text-muted">{confirm?.label}</p>
      </Modal>
    </div>
  );
}

function ProjectCard({ project: p, canManage, onEdit, onDelete, onAddActivity, onEditActivity, onDeleteActivity, onAttendance, onFiles }) {
  const [open, setOpen] = useState(true);
  const { data: activities = [], isLoading } = useQuery({
    queryKey: ['project-activities', p._id],
    queryFn: async () => (await api.get(`/programs/projects/${p._id}/activities`)).data.activities || [],
  });
  const cost = p.totalActivityCost || 0;
  const pct = p.allocatedBudget > 0 ? Math.min(100, Math.round((cost / p.allocatedBudget) * 100)) : 0;

  return (
    <section className="rounded-xl border border-border bg-surface" aria-label={p.title}>
      <div className="flex items-start gap-3 p-3">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? `Hide activities of ${p.title}` : `Show activities of ${p.title}`}
          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface2 hover:text-fg">
          <ChevronDown aria-hidden="true" className={cn('h-4 w-4 transition-transform', !open && '-rotate-90')} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="font-bold text-fg">{p.title}</h4>
            <Status status={p.status} />
          </div>
          <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-subtle">
            <span className="inline-flex items-center gap-1"><CalendarRange aria-hidden="true" className="h-3.5 w-3.5" />{range(p.startDate, p.adjustedEndDate || p.endDate)}</span>
            <span className="inline-flex items-center gap-1"><Wallet aria-hidden="true" className="h-3.5 w-3.5" />{peso(cost)} planned in activities{p.allocatedBudget ? ` of ${peso(p.allocatedBudget)}` : ''}</span>
          </p>
          {p.allocatedBudget > 0 && (
            <div className="mt-1.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-surface2" aria-hidden="true">
              <div className={cn('h-full rounded-full', cost > p.allocatedBudget ? 'bg-danger' : 'bg-primary')} style={{ width: `${pct}%` }} />
            </div>
          )}
          {p.description && <p className="mt-1.5 text-sm text-muted">{p.description}</p>}
        </div>
        <div className="flex shrink-0 gap-1">
          <Button size="sm" variant="ghost" onClick={() => onFiles('project', p)} aria-label={`Files of ${p.title}`}><Paperclip className="h-4 w-4" /> Files{(p.documents || []).length > 0 && ` ${(p.documents || []).filter((d) => d.status !== 'superseded').length}`}</Button>
        {canManage && (<>
            <IconButton icon={Pencil} label={`Edit project ${p.title}`} onClick={onEdit} />
            <IconButton icon={Trash2} tone="danger" label={`Delete project ${p.title}`} onClick={onDelete} />
        </>)}
        </div>
      </div>

      {open && (
        <div className="border-t border-border bg-surface2/40 px-3 py-2">
          {isLoading ? <p className="py-2 text-xs text-muted">Loading activities…</p>
            : activities.length === 0 ? <p className="py-2 text-xs text-muted">No activities yet.</p>
            : (
              <ul className="divide-y divide-border">
                {activities.map((a) => (
                  <li key={a._id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-fg">{a.title}<span className="rounded bg-surface px-1.5 py-0.5 text-xs font-semibold text-muted ring-1 ring-border">{a.type}</span></p>
                      <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-subtle">
                        <span>{range(a.startDate, a.endDate)} · {a.totalDays} day{a.totalDays === 1 ? '' : 's'}</span>
                        {a.venue && <span className="inline-flex items-center gap-1"><MapPin aria-hidden="true" className="h-3 w-3" />{a.venue}</span>}
                        {a.totalPoints > 0 && <span className="inline-flex items-center gap-1 text-accent"><Star aria-hidden="true" className="h-3 w-3" />{a.totalPoints} pts for attending</span>}
                        {a.estimatedCost > 0 && <span>{peso(a.estimatedCost)}</span>}
                        {(a.attendance || []).length > 0 && <span>{a.attendance.length} attended</span>}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button size="sm" variant="outline" onClick={() => onAttendance(a)}><ClipboardCheck className="h-4 w-4" /> Attendance</Button>
                      <IconButton icon={Paperclip} label={`Files of ${a.title}`} onClick={() => onFiles('activity', a)} />
                      {canManage && <IconButton icon={Pencil} label={`Edit activity ${a.title}`} onClick={() => onEditActivity(a)} />}
                      {canManage && <IconButton icon={Trash2} tone="danger" label={`Delete activity ${a.title}`} onClick={() => onDeleteActivity(a)} />}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          {canManage && <Button size="sm" variant="ghost" className="mt-1" onClick={onAddActivity}><Plus className="h-4 w-4" /> Add activity</Button>}
        </div>
      )}
    </section>
  );
}

// The dates a project may take (inside its program) or an activity (inside its project); the server
// checks the same
const dateBounds = (parent) => {
  // a project's timeline may have been extended; a program without dates still has its fiscal year
  const fy = parent && !parent.startDate && !parent.endDate && Number(parent.fiscalYear) ? Number(parent.fiscalYear) : null;
  const end = parent?.adjustedEndDate || parent?.endDate;
  return { lo: parent?.startDate ? localDateInput(parent.startDate) : fy ? `${fy}-01-01` : '', hi: end ? localDateInput(end) : fy ? `${fy}-12-31` : '' };
};
const outsideBounds = (f, b) => [f.startDate, f.endDate].some((x) => x && ((b.lo && x < b.lo) || (b.hi && x > b.hi)));
const dayText = (x) => new Date(`${x}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
const boundsText = (b) => (b.lo && b.hi ? `${dayText(b.lo)} – ${dayText(b.hi)}` : b.lo ? `from ${dayText(b.lo)}` : b.hi ? `until ${dayText(b.hi)}` : '');

export function ProjectForm({ program, projects = [], data: d, onClose, onDone }) {
  const isEdit = !!d._id;
  const { canManage, editMode } = useProgramAccess(); // only the Chairperson sets the status; the Secretary's waits for approval
  // what this person may change: the Secretary the details once approved, the SK Treasurer the budget
  const mode = isEdit ? editMode(d) : (canManage ? 'all' : 'draft');
  const lockDetails = mode === 'budget';
  const lockBudget = mode === 'details';
  const groups = withCurrent(useBudgetRef().data?.beneficiaryGroups || [], d.beneficiaryGroups); // shown ones + what it already has
  // What is left of the program's appropriation for this project
  const appropriation = Number(program.totalBudget) || 0;
  const others = projects.filter((x) => x._id !== d._id).reduce((s, x) => s + (Number(x.allocatedBudget) || 0), 0);
  const left = Math.max(0, appropriation - others);
  const [form, setForm] = useState({
    title: d.title || '', description: d.description || '', status: d.status || 'planned',
    startDate: d.startDate ? localDateInput(d.startDate) : '', endDate: d.endDate ? localDateInput(d.endDate) : '',
    allocatedBudget: d.allocatedBudget ?? '', notes: d.notes || '',
    beneficiaryGroups: d.beneficiaryGroups || [], beneficiaryCount: d.beneficiaryCount ?? '', targetBeneficiaries: d.targetBeneficiaries || '',
  });
  const toggleGroup = (g) => setForm((f) => ({ ...f, beneficiaryGroups: f.beneficiaryGroups.includes(g) ? f.beneficiaryGroups.filter((x) => x !== g) : [...f.beneficiaryGroups, g] }));
  const [fix, setFix] = useState({ on: false, reason: '' }); // the Chairperson correcting a status set by mistake
  const back = isEdit && isBackStatus(d.status, form.status);
  const [why, setWhy] = useState(''); // why it is being cancelled
  const cancelling = isEdit && form.status === 'cancelled' && d.status !== 'cancelled' && !back;
  const on = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  const bounds = dateBounds(program);
  const m = useMutation({
    mutationFn: (p) => (isEdit ? api.put(`/programs/projects/${d._id}`, p) : api.post(`/programs/${program._id}/projects`, p)),
    onSuccess: (r) => { toast.success(r.data.message || 'Saved.'); onDone(); },
    onError: (e) => toast.error(errMsg(e, 'Could not save the project.')),
  });
  const submit = (e) => {
    e.preventDefault();
    if (!form.title.trim()) return toast.error('Give the project a name.');
    if (form.startDate && form.endDate && form.endDate < form.startDate) return toast.error('The end date is before the start date.');
    if (outsideBounds(form, bounds)) return toast.error(`The project’s dates must fall within the program (${boundsText(bounds)}).`);
    if (back && fix.reason.trim().length < 10) return toast.error('Write why the status is being corrected (at least 10 characters).');
    if (cancelling && why.trim().length < 10) return toast.error('Write why it is being cancelled (at least 10 characters).');
    // a new project starts as Proposed: its status is set only after it exists (the pre-defense panel)
    const { status, ...rest } = form;
    m.mutate({ ...rest, ...(isEdit ? { status } : {}), title: form.title.trim(), allocatedBudget: Number(form.allocatedBudget) || 0,
      beneficiaryCount: form.beneficiaryCount === '' ? null : Number(form.beneficiaryCount),
      ...(back ? { correction: true, statusReason: fix.reason.trim() } : cancelling ? { statusReason: why.trim() } : {}) });
  };
  return (
    <Modal open onClose={onClose} title={isEdit ? (lockDetails ? 'Edit project budget' : 'Edit project') : 'Add a project'} description={program.title} size="lg"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={submit}>Save project</Button></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {mode === 'details' && <p className="rounded-lg border border-border bg-surface2/50 px-3 py-2 text-sm text-muted">You can change its details. Its budget is set by the SK Chairperson or the SK Treasurer, and its status by the Chairperson.</p>}
        {lockDetails && <p className="rounded-lg border border-border bg-surface2/50 px-3 py-2 text-sm text-muted">You can change its allocated budget. Its details are kept by the SK Chairperson and the SK Secretary.</p>}
        <Input label="Project name" name="title" value={form.title} onChange={on} disabled={lockDetails} placeholder="e.g. Inter-sitio Basketball League" />
        <Textarea label="Description" name="description" rows={2} value={form.description} onChange={on} disabled={lockDetails} />
        <div className={cn('grid gap-4', isEdit && canManage ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
          {isEdit && canManage && <Select label="Status" name="status" value={form.status} onChange={on} hint={isEdit && !fix.on ? 'Can’t be moved back once changed.' : undefined}>{(fix.on ? PROGRAM_STATUSES : statusChoices(d.status)).map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}</Select>}
          <Input label="Start date" name="startDate" type="date" value={form.startDate} onChange={on} disabled={lockDetails} min={bounds.lo || undefined} max={bounds.hi || undefined} />
          <Input label="End date" name="endDate" type="date" value={form.endDate} onChange={on} disabled={lockDetails} min={form.startDate || bounds.lo || undefined} max={bounds.hi || undefined} />
        </div>
        {boundsText(bounds) && !lockDetails && <p className="-mt-2 text-xs text-subtle">Within the program’s dates: {boundsText(bounds)}.</p>}
        {isEdit && canManage && <CorrectStatus fix={fix} setFix={(v) => { setFix(v); if (!v.on) setForm((f) => ({ ...f, status: d.status })); }} back={back} />}
        {cancelling && <Textarea label="Why is it being cancelled?" rows={2} value={why} onChange={(e) => setWhy(e.target.value)} hint="Its activities not yet done are cancelled with it. Completed ones, attendance and expenses stay. The reason is kept in its history." />}
        <Input label="Allocated budget (₱)" name="allocatedBudget" type="number" min="0" step="0.01" value={form.allocatedBudget} onChange={on} disabled={lockBudget}
          error={Number(form.allocatedBudget) > left ? `Only ${peso(left)} of the program’s ${peso(appropriation)} is left to allocate.` : undefined}
          hint={`${peso(left)} of the program’s ${peso(appropriation)} appropriation is left to allocate. Its activities’ estimated costs must fit inside this.`} />
        {!lockDetails && (
          <fieldset className="rounded-xl border border-border p-3">
            <legend className="px-1 text-sm font-medium text-muted">Target beneficiaries of this project (optional)</legend>
            <p className="-mt-1 mb-2 text-xs text-subtle">Only if this project serves a particular group. Left empty, the program’s beneficiaries apply.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {groups.map((g) => (
                <label key={g} className="flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-lg border border-border px-3 text-sm text-fg hover:bg-surface2/60">
                  <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--primary))]" checked={form.beneficiaryGroups.includes(g)} onChange={() => toggleGroup(g)} />{g}
                </label>
              ))}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_2fr]">
              <Input label="How many people?" name="beneficiaryCount" type="number" min="0" value={form.beneficiaryCount} onChange={on} placeholder="e.g. 96" />
              <Input label="Details (optional)" name="targetBeneficiaries" value={form.targetBeneficiaries} onChange={on} placeholder="e.g. 8 sitio teams of 12 players" />
            </div>
          </fieldset>
        )}
        <Textarea label="Notes" name="notes" rows={2} value={form.notes} onChange={on} disabled={lockDetails} />
      </form>
    </Modal>
  );
}

export function ActivityForm({ project, data: d, onClose, onDone }) {
  const lists = useLists(); // the SK's lists (Maintenance)
  const isEdit = !!d._id;
  const { canManage, editMode } = useProgramAccess(); // only the Chairperson sets the status
  const mode = isEdit ? editMode(d) : (canManage ? 'all' : 'draft');
  const lockDetails = mode === 'budget';
  const lockBudget = mode === 'details';
  const qc = useQueryClient();
  // What is left of the project's allocated budget for this activity
  const siblings = qc.getQueryData(['project-activities', project._id]) || [];
  const allocated = Number(project.allocatedBudget) || 0;
  const left = Math.max(0, allocated - siblings.filter((a) => a._id !== d._id).reduce((s, a) => s + (Number(a.estimatedCost) || 0), 0));
  const [form, setForm] = useState({
    title: d.title || '', type: d.type || 'Other', status: d.status || 'planned', description: d.description || '',
    startDate: d.startDate ? localDateInput(d.startDate) : '', endDate: d.endDate ? localDateInput(d.endDate) : '',
    venue: d.venue || '', estimatedCost: d.estimatedCost ?? '', criterion: d.criterion || 'sk_program',
  });
  const [fix, setFix] = useState({ on: false, reason: '' });
  const back = isEdit && isBackStatus(d.status, form.status);
  const [why, setWhy] = useState(''); // why it is being cancelled
  const cancelling = isEdit && form.status === 'cancelled' && d.status !== 'cancelled' && !back;
  const on = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  // inside the project's dates, or the program's when the project has none
  const parent = project.startDate || project.endDate ? project : (typeof project.program === 'object' ? project.program : null);
  const bounds = { ...dateBounds(parent), of: parent === project ? 'the project' : 'the program' };
  const m = useMutation({
    mutationFn: (p) => (isEdit ? api.put(`/programs/activities/${d._id}`, p) : api.post(`/programs/projects/${project._id}/activities`, p)),
    onSuccess: (r) => { toast.success(r.data.message || 'Saved.'); onDone(); },
    onError: (e) => toast.error(errMsg(e, 'Could not save the activity.')),
  });
  const submit = (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.startDate || !form.endDate) return toast.error('Name, start date and end date are required.');
    if (form.endDate < form.startDate) return toast.error('The end date is before the start date.');
    if (outsideBounds(form, bounds)) return toast.error(`The activity’s dates must fall within ${bounds.of} (${boundsText(bounds)}).`);
    if (back && fix.reason.trim().length < 10) return toast.error('Write why the status is being corrected (at least 10 characters).');
    if (cancelling && why.trim().length < 10) return toast.error('Write why it is being cancelled (at least 10 characters).');
    m.mutate({ ...form, title: form.title.trim(), estimatedCost: Number(form.estimatedCost) || 0, ...(back ? { correction: true, statusReason: fix.reason.trim() } : cancelling ? { statusReason: why.trim() } : {}) });
  };
  return (
    <Modal open onClose={onClose} title={isEdit ? (lockDetails ? 'Edit activity cost' : 'Edit activity') : 'Add an activity'} description={project.title} size="lg"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={submit}>Save activity</Button></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {mode === 'details' && <p className="rounded-lg border border-border bg-surface2/50 px-3 py-2 text-sm text-muted">You can change its details. Its estimated cost is set by the SK Chairperson or the SK Treasurer, and its status by the Chairperson.</p>}
        {lockDetails && <p className="rounded-lg border border-border bg-surface2/50 px-3 py-2 text-sm text-muted">You can change its estimated cost. Its details are kept by the SK Chairperson and the SK Secretary.</p>}
        <Input label="Activity name" name="title" value={form.title} onChange={on} disabled={lockDetails} placeholder="e.g. Elimination games" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Type" name="type" value={form.type} onChange={on} disabled={lockDetails}>{withCurrent(lists.activityTypes, d.type).map((t) => <option key={t}>{t}</option>)}</Select>
          {isEdit && canManage && <Select label="Status" name="status" value={form.status} onChange={on} hint={fix.on ? undefined : 'Can’t be moved back once changed.'}>{(fix.on ? PROGRAM_STATUSES : statusChoices(d.status)).map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}</Select>}
        </div>
        {isEdit && canManage && <CorrectStatus fix={fix} setFix={(v) => { setFix(v); if (!v.on) setForm((f) => ({ ...f, status: d.status })); }} back={back} />}
        {cancelling && <Textarea label="Why is it being cancelled?" rows={2} value={why} onChange={(e) => setWhy(e.target.value)} hint="Its attendance, points and expenses stay. The reason is kept in its history." />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Start date" name="startDate" type="date" value={form.startDate} onChange={on} disabled={lockDetails} min={bounds.lo || undefined} max={bounds.hi || undefined} />
          <Input label="End date" name="endDate" type="date" value={form.endDate} onChange={on} disabled={lockDetails} min={form.startDate || bounds.lo || undefined} max={bounds.hi || undefined} />
        </div>
        {boundsText(bounds) && !lockDetails && <p className="-mt-2 text-xs text-subtle">Within {bounds.of}’s dates: {boundsText(bounds)}.</p>}
        <Input label="Venue" name="venue" value={form.venue} onChange={on} disabled={lockDetails} placeholder="e.g. Covered court" leftIcon={<MapPin className="h-4 w-4" />} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Estimated cost (₱)" name="estimatedCost" type="number" min="0" step="0.01" value={form.estimatedCost} onChange={on} disabled={lockBudget}
            error={Number(form.estimatedCost) > left ? `Only ${peso(left)} of the project’s allocated budget is left.` : undefined}
            hint={`${peso(left)} of the project’s ${peso(allocated)} is left.`} />
          <CriterionSelect value={form.criterion} onChange={on} />
        </div>
        <Textarea label="Description" name="description" rows={2} value={form.description} onChange={on} disabled={lockDetails} />
      </form>
    </Modal>
  );
}

export function AttendanceModal({ activity, onClose, onDone }) {
  const qc = useQueryClient();
  const [userId, setUserId] = useState('');
  const [days, setDays] = useState('');
  const attQ = useQuery({
    queryKey: ['activity-attendance', activity._id],
    queryFn: async () => (await api.get(`/programs/activities/${activity._id}/attendance`)).data,
  });
  const membersQ = useQuery({
    queryKey: ['kabataan-roster'],
    queryFn: async () => (await api.get('/auth/members', { params: { role: 'kabataan' } })).data.users || [],
  });
  const totalDays = attQ.data?.totalDays || activity.totalDays || 1;
  const eligible = (membersQ.data || []).filter((u) => u.isActive !== false)
    .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`));
  const rows = attQ.data?.attendance || [];
  // SRS M6 a: the SK Chairperson and SK Secretary keep it, or an SK Member they assign; others view it
  const canRecord = !!attQ.data?.canRecord;
  const canAssign = !!attQ.data?.canAssign;
  const takers = attQ.data?.attendanceTakers || [];
  const qr = attQ.data?.qr || {};
  const [taker, setTaker] = useState('');
  const [minutes, setMinutes] = useState(120);
  const officersQ = useQuery({
    queryKey: ['members-roster', 'officials'], enabled: canAssign,
    queryFn: async () => (await api.get('/auth/members')).data.users || [],
  });
  const skMembers = (officersQ.data || []).filter((u) => u.role === 'sk_kagawad' && u.isActive !== false && !takers.some((t) => String(t._id) === String(u._id)));
  const reload = () => qc.invalidateQueries({ queryKey: ['activity-attendance', activity._id] });
  const takersM = useMutation({
    mutationFn: (ids) => api.put(`/programs/activities/${activity._id}/attendance-takers`, { userIds: ids }),
    onSuccess: (r) => { toast.success(r.data.message); setTaker(''); reload(); },
    onError: (e) => toast.error(errMsg(e, 'Could not assign.')),
  });
  const qrOn = useMutation({
    mutationFn: () => api.post(`/programs/activities/${activity._id}/generate-qr`, { durationMinutes: Number(minutes) }),
    onSuccess: () => { toast.success('QR check-in activated.'); reload(); },
    onError: (e) => toast.error(errMsg(e, 'Could not turn on the QR check-in.')),
  });
  const qrOff = useMutation({
    mutationFn: () => api.put(`/programs/activities/${activity._id}/deactivate-qr`),
    onSuccess: () => { toast.success('QR check-in turned off.'); reload(); },
    onError: (e) => toast.error(errMsg(e, 'Could not turn it off.')),
  });

  const m = useMutation({
    mutationFn: () => api.post(`/programs/activities/${activity._id}/attendance`, { userId, daysAttended: Number(days) }),
    onSuccess: (r) => {
      const bonus = r.data.bonusApplied?.length ? ` (with ${r.data.bonusApplied.join(', ')} bonus)` : '';
      toast.success(`${r.data.message} ${r.data.pointsEarned} pts${bonus}${r.data.pointsHeld ? '; held until their residency is verified' : ''}.`);
      setUserId(''); setDays('');
      qc.invalidateQueries({ queryKey: ['activity-attendance', activity._id] });
      onDone?.();
    },
    onError: (e) => toast.error(errMsg(e, 'Could not record attendance.')),
  });
  // Fetch with ?export=1 (written to the audit logs), then build the file
  const [busy, setBusy] = useState('');
  const exportSheet = async (kind) => {
    setBusy(kind);
    try {
      const { data } = await api.get(`/programs/activities/${activity._id}/attendance`, { params: { export: 1 } });
      const sheet = { activity: data.activity || activity, attendance: data.attendance || [], totalDays: data.totalDays || totalDays };
      if (kind === 'xlsx') downloadActivityAttendanceXlsx(sheet);
      else if (!printActivityAttendance(sheet)) toast.error('Allow pop-ups to print.');
    } catch (e) {
      toast.error(errMsg(e, 'Could not prepare the sheet.'));
    } finally {
      setBusy('');
    }
  };
  const pick = (id) => {
    setUserId(id);
    const existing = rows.find((r) => (r.user?._id || r.user) === id);
    setDays(existing ? String(existing.daysAttended) : String(totalDays));
  };

  return (
    <Modal open onClose={onClose} size="lg" title="Activity attendance"
      description={`${activity.title} · ${totalDays} day${totalDays === 1 ? '' : 's'} · ${attQ.data?.totalPoints ?? activity.totalPoints} pts for attending`}>
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" loading={busy === 'xlsx'} disabled={!rows.length} onClick={() => exportSheet('xlsx')}><FileSpreadsheet className="h-4 w-4" /> Excel</Button>
          <Button size="sm" variant="outline" loading={busy === 'print'} disabled={!rows.length} onClick={() => exportSheet('print')}><Printer className="h-4 w-4" /> Print / PDF</Button>
        </div>
        {attQ.isSuccess && !canRecord && (
          <p className="rounded-xl border border-border bg-surface2/50 p-3 text-sm text-muted">The SK Secretary keeps the attendance. Here you can see who attended. If the SK Secretary or SK Chairperson asks you to take it for this activity, you can record members and turn on the QR check-in here.</p>
        )}

        {canAssign && (
          <section className="rounded-xl border border-border p-3" aria-label="Who takes the attendance">
            <p className="text-sm font-semibold text-fg">Who takes the attendance</p>
            <p className="text-xs text-muted">The SK Secretary keeps it. Ask an SK Member to take it for this activity when you can’t.</p>
            {takers.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-2">
                {takers.map((t) => (
                  <li key={t._id} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface2/60 py-1 pl-3 pr-1 text-sm text-fg">
                    {t.firstName} {t.lastName}
                    <button type="button" aria-label={`Stop ${t.firstName} from taking the attendance`} disabled={takersM.isPending}
                      onClick={() => takersM.mutate(takers.filter((x) => x._id !== t._id).map((x) => x._id))}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-danger"><X className="h-3.5 w-3.5" /></button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <Select label="SK Member" value={taker} onChange={(e) => setTaker(e.target.value)} className="min-w-[14rem]">
                <option value="">{skMembers.length ? 'Choose an SK Member…' : 'No other SK Member'}</option>
                {skMembers.map((u) => <option key={u._id} value={u._id}>{u.firstName} {u.lastName}</option>)}
              </Select>
              <Button size="sm" variant="outline" disabled={!taker} loading={takersM.isPending} onClick={() => takersM.mutate([...takers.map((x) => x._id), taker])}><UserCheck className="h-4 w-4" /> Assign</Button>
            </div>
          </section>
        )}

        {canRecord && (
          <section className="rounded-xl border border-border p-3" aria-label="QR check-in">
            <p className="text-sm font-semibold text-fg">QR check-in</p>
            {qr.active && qr.token ? (
              <div className="mt-2 space-y-3 text-center">
                {/* drawn here: the code is a secret and must not go to an outside QR service */}
                <div className="mx-auto w-fit rounded-xl border border-border bg-white p-3" role="img" aria-label="Check-in QR code"><QRCodeCanvas value={qr.token} size={200} /></div>
                <p className="text-xs text-muted">KK Members scan this with “Scan to check in”. Each day they scan counts as a day attended.{qr.expiry ? ` Turns off ${new Date(qr.expiry).toLocaleString('en-PH')}.` : ''}</p>
                <Button variant="danger" size="sm" loading={qrOff.isPending} onClick={() => qrOff.mutate()}><Power className="h-4 w-4" /> Turn off</Button>
              </div>
            ) : qr.dayError ? (
              <p role="status" className="mt-1 text-sm text-muted">{qr.dayError}</p>
            ) : (
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <Select label="Open for" value={minutes} onChange={(e) => setMinutes(e.target.value)} className="w-auto">
                  {[60, 120, 180, 240].map((d) => <option key={d} value={d}>{d} min</option>)}
                </Select>
                <Button size="sm" loading={qrOn.isPending} onClick={() => qrOn.mutate()}><QrCode className="h-4 w-4" /> Turn on QR check-in</Button>
              </div>
            )}
          </section>
        )}

        {canRecord && (<>
        <form className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-[1fr_8rem_auto] sm:items-end"
          onSubmit={(e) => { e.preventDefault(); if (userId && Number(days) > 0 && !m.isPending) m.mutate(); }}>
          <Select label="Member" value={userId} onChange={(e) => pick(e.target.value)}>
            <option value="">{membersQ.isLoading ? 'Loading members…' : 'Choose a member…'}</option>
            {eligible.map((u) => <option key={u._id} value={u._id}>{u.lastName}, {u.firstName}{u.purok ? ` · ${u.purok}` : ''}{u.idVerified ? '' : ' (not yet verified)'}</option>)}
          </Select>
          <Input label="Days attended" type="number" min="1" max={totalDays} value={days} onChange={(e) => setDays(e.target.value)} />
          <Button type="submit" loading={m.isPending} disabled={!userId || !(Number(days) > 0) || Number(days) > totalDays}>Record</Button>
        </form>
        <p className="-mt-3 text-xs text-subtle">Members not yet verified still get their attendance; their points are held and added once their residency is verified. Recording someone again updates their days and points.</p>
        </>)}

        {attQ.isLoading ? <p className="text-sm text-muted">Loading…</p> : rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted">No attendance recorded yet.</p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {rows.map((r) => {
              const name = `${r.user?.firstName || ''} ${r.user?.lastName || ''}`.trim() || 'Member';
              return (
                <li key={r._id || r.user?._id} className="flex items-center gap-3 px-3 py-2">
                  <Avatar name={name} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-fg">{name}</span>
                  <span className="text-xs text-muted">{r.method === 'qr' ? 'QR · ' : ''}{r.daysAttended}/{totalDays} days</span>
                  <span className="inline-flex items-center gap-1 text-sm font-bold tabular-nums text-accent"><Star aria-hidden="true" className="h-3.5 w-3.5" />{r.pointsEarned}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}

// The SK Chairperson correcting a status set by mistake: tick, pick the earlier status, give the reason.
// Kept in the status history as a correction and in the Audit Logs (the server checks the same).
function CorrectStatus({ fix, setFix, back }) {
  return (
    <div className="rounded-xl border border-border bg-surface2/50 p-3">
      <label className="flex cursor-pointer items-start gap-2.5 text-sm">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[rgb(var(--primary))]" checked={fix.on} onChange={(e) => setFix({ ...fix, on: e.target.checked })} />
        <span><span className="font-semibold text-fg">Correct a mistake</span><span className="block text-xs text-muted">Lets you move the status back to an earlier one. A reason is required and is kept in the record.</span></span>
      </label>
      {fix.on && (
        <Textarea className="mt-3" label={back ? 'Why it is being corrected (required)' : 'Why it is being corrected'} rows={2} value={fix.reason} onChange={(e) => setFix({ ...fix, reason: e.target.value })}
          placeholder="e.g. Marked Completed by mistake; the second clean-up is still to be held." hint="At least 10 characters." />
      )}
    </div>
  );
}
