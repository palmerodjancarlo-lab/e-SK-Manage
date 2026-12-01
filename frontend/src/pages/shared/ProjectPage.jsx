// One project of a PPA on its own page: the project's header (status, dates, budget planned of what
// was allocated), then its activities as cards with their date, type, venue, cost, points and
// attendance. Recording attendance, files, and (for the Chairperson) adding, editing and archiving
// work the same as before; only the arrangement is new.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ArrowLeft, CalendarDays, Wallet, Layers, MapPin, Star, Users, ClipboardCheck, Paperclip, Pencil, Archive as ArchiveIcon, CalendarPlus, ChevronDown, Receipt } from 'lucide-react';
import api from '../../lib/api';
import { cn, pesoFixed as peso } from '../../lib/utils';
import { stageOf, beneficiaryText } from '../../lib/programs';
import { useProgramAccess, useProgramRefresh, isDraft } from '../../lib/programAccess';
import ReviewNote from '../../components/programs/ReviewNote';
import { Button, Modal, Spinner, EmptyState } from '../../components/ui';
import { ProgramPicture, StagePill } from '../../components/programs/ProgramList';
import DateTile from '../../components/events/DateTile';
import DocumentsPanel from '../../components/programs/DocumentsPanel';
import { ProjectForm, ActivityForm, AttendanceModal } from '../../components/programs/ProjectsPanel';
import RecordStamp from '../../components/ui/RecordStamp';
import { ROLES } from '../../lib/roles';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const range = (a, b) => (a && b ? (fmt(a) === fmt(b) ? fmt(a) : `${fmt(a)} – ${fmt(b)}`) : a ? `From ${fmt(a)}` : 'Dates not set');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const card = 'rounded-2xl border border-border/80 bg-surface shadow-card';
// projects and activities keep planned / ongoing / completed / cancelled; shown in the program words
const asStage = (s) => (s === 'planned' ? 'proposed' : s === 'completed' ? 'implemented' : s);

function ActivityCard({ activity: a, now, canManage, canChange, canRemove, onRecord, onAttendance, onFiles, onEdit, onArchive, onReviewed }) {
  const past = a.endDate && new Date(a.endDate).getTime() < now;
  const attended = (a.attendance || []).length;
  const files = (a.documents || []).filter((d) => d.status !== 'superseded').length;
  const tools = (
    <div className="flex min-w-0 shrink items-center gap-0 sm:gap-1">
      {onRecord && <button type="button" onClick={onRecord} aria-label={`Record an expense for ${a.title}`} title="Record an expense" className="inline-flex h-10 w-9 items-center justify-center rounded-lg text-muted hover:bg-surface2 hover:text-fg sm:w-10"><Receipt aria-hidden="true" className="h-4 w-4" /></button>}
      <button type="button" onClick={onFiles} aria-label={`Files of ${a.title}`} title="Files" className="inline-flex h-10 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-muted hover:bg-surface2 hover:text-fg"><Paperclip aria-hidden="true" className="h-4 w-4" />{files > 0 && files}</button>
      {canChange && <button type="button" onClick={onEdit} aria-label={`Edit ${a.title}`} title="Edit" className="inline-flex h-10 w-9 items-center justify-center rounded-lg text-muted hover:bg-surface2 hover:text-fg sm:w-10"><Pencil aria-hidden="true" className="h-4 w-4" /></button>}
      {canRemove && <button type="button" onClick={onArchive} aria-label={`Move ${a.title} to the Archive`} title="Move to the Archive" className="inline-flex h-10 w-9 items-center justify-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger sm:w-10"><ArchiveIcon aria-hidden="true" className="h-4 w-4" /></button>}
      {!isDraft(a) && (
        <button type="button" onClick={onAttendance} className="ml-1 inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-fg transition-colors hover:border-primary/40 hover:text-primary sm:px-4">
          <ClipboardCheck aria-hidden="true" className="h-4 w-4" /> Attendance
        </button>
      )}
    </div>
  );
  return (
    <li className={cn(card, 'p-4 sm:p-5')}>
      <div className="flex gap-3.5 sm:gap-5">
        <DateTile date={a.startDate} past={past} />
        <div className="min-w-0 flex-1 md:flex md:items-start md:justify-between md:gap-6">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="rounded-md bg-surface2 px-2 py-0.5 text-xs font-bold text-muted">{a.type || 'Activity'}</span>
              {a.totalPoints > 0 && <span className="inline-flex items-center gap-1 text-xs font-bold text-accent"><Star aria-hidden="true" className="h-3.5 w-3.5" />{a.totalPoints} pts for attending</span>}
            </div>
            <h3 className="mt-1 font-display text-base font-bold leading-snug text-fg sm:text-lg">{a.title}</h3>
            {a.description && <p className="mt-0.5 hidden max-w-[68ch] text-sm text-muted sm:line-clamp-2">{a.description}</p>}
            <Facts a={a} attended={attended} className="mt-2 hidden sm:flex" />
            <RecordStamp record={a} className="mt-1.5 hidden sm:block" />
            <ReviewNote item={a} kind="activity" canDecide={canManage} onDone={onReviewed} className="mt-3 hidden sm:block" />
          </div>
          <div className="hidden shrink-0 flex-col items-end gap-3 md:flex">
            <StagePill stage={asStage(a.status)} />
            {tools}
          </div>
        </div>
      </div>
      <div className="sm:hidden">
        {a.description && <p className="mt-2 line-clamp-2 text-sm text-muted">{a.description}</p>}
        <Facts a={a} attended={attended} className="mt-3 flex" />
        <RecordStamp record={a} className="mt-1.5" />
        <ReviewNote item={a} kind="activity" canDecide={canManage} onDone={onReviewed} className="mt-3" />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3 md:hidden">
        <StagePill stage={asStage(a.status)} className="shrink-0 whitespace-nowrap px-2 text-xs" />
        {tools}
      </div>
    </li>
  );
}

function Facts({ a, attended, className }) {
  return (
    <p className={cn('flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-subtle', className)}>
      <span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0" />{range(a.startDate, a.endDate)}{a.totalDays > 1 ? ` · ${a.totalDays} days` : ''}</span>
      {a.venue && <span className="inline-flex items-center gap-1.5"><MapPin aria-hidden="true" className="h-4 w-4 shrink-0" />{a.venue}</span>}
      <span className="inline-flex items-center gap-1.5 tabular-nums"><Wallet aria-hidden="true" className="h-4 w-4 shrink-0" />{peso(a.estimatedCost || 0)} estimated</span>
      <span className="inline-flex items-center gap-1.5"><Users aria-hidden="true" className="h-4 w-4 shrink-0" />{attended ? `${plural(attended, 'member')} attended` : 'No attendance yet'}</span>
    </p>
  );
}

// The project's two measures, kept apart: work done (completed activities, worked out by the
// system; cancelled ones are left out) and money (approved expenses charged to it, of its budget)
function ProjectMeasures({ project, planned, allocated }) {
  const g = project.progress || { total: 0, completed: 0, ongoing: 0, upcoming: 0, cancelled: 0, pct: 0 };
  const spent = project.spent || 0;
  const left = allocated - spent;
  const spentPct = allocated > 0 ? Math.round((spent / allocated) * 1000) / 10 : null;
  const parts = [g.ongoing && `${g.ongoing} ongoing`, g.upcoming && `${g.upcoming} proposed`, g.cancelled && `${g.cancelled} cancelled`, g.drafts && `${g.drafts} waiting for approval`].filter(Boolean);
  return (
    <div className="mt-4 grid max-w-3xl gap-4 sm:grid-cols-2">
      <div>
        <p className="flex items-baseline justify-between gap-3 text-sm"><span className="font-semibold text-muted">Work done</span><b className="tabular-nums text-fg">{g.pct}%</b></p>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={g.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${g.pct}% of the work done`}><div className="h-full rounded-full bg-success" style={{ width: `${g.pct}%` }} /></div>
        <p className="mt-1.5 text-xs text-subtle">{g.total ? `${g.completed} of ${plural(g.total, 'activity', 'activities')} completed` : 'No activities yet'}{parts.length ? ` · ${parts.join(' · ')}` : ''}</p>
      </div>
      <div>
        <p className="flex items-baseline justify-between gap-3 text-sm tabular-nums"><span><b className="text-fg">{peso(spent)}</b> <span className="text-muted">spent</span></span><span className="text-muted">of {peso(allocated)}</span></p>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface2" role="img" aria-label={`${peso(spent)} spent of ${peso(allocated)}`}><div className={cn('h-full rounded-full', spent > allocated ? 'bg-danger' : 'bg-primary')} style={{ width: `${allocated > 0 ? Math.min(100, (spent / allocated) * 100) : 0}%` }} /></div>
        <p className={cn('mt-1.5 text-xs tabular-nums', left < 0 ? 'text-danger' : 'text-subtle')}>{spentPct == null ? 'No budget allocated yet' : `${spentPct}% spent · ${left < 0 ? `over by ${peso(-left)}` : `${peso(left)} left`}`} · {peso(planned)} planned in activities</p>
      </div>
    </div>
  );
}

// Where this project's "spent" comes from: every expense charged to it or its activities, with the
// receipt (project → money, team 2026-12-01). Approved ones count as spent; waiting ones are shown apart.
function ProjectSpending({ projectId, base }) {
  const q = useQuery({ queryKey: ['project-expenses', projectId], queryFn: async () => (await api.get('/finance/expenses', { params: { project: projectId } })).data.expenses || [] });
  const list = q.data || [];
  const approved = list.filter((e) => e.status === 'approved');
  const total = approved.reduce((s2, e) => s2 + (Number(e.amount) || 0), 0);
  return (
    <section aria-labelledby="spend-title" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="spend-title" className="font-display text-xl font-bold tracking-[-0.02em] text-fg">Spending</h2>
        <Link to={`${base}/finance?tab=expenses`} className="text-sm font-semibold text-primary hover:underline">Funds &amp; Expenses</Link>
      </div>
      <div className={cn(card, 'overflow-hidden')}>
        {q.isLoading ? <div className="flex justify-center py-8"><Spinner className="h-5 w-5 text-primary" /></div>
          : list.length === 0 ? <p className="px-4 py-6 text-center text-sm text-muted sm:px-5">No expense is charged to this project yet.</p> : (
            <>
              <ul className="divide-y divide-border">
                {list.map((e) => (
                  <li key={e._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-fg">{e.title || e.description || 'Expense'}</p>
                      <p className="text-xs text-subtle">{new Date(e.dateSpent || e.createdAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}{e.activity?.title ? ` · ${e.activity.title}` : ''}{e.vendor ? ` · ${e.vendor}` : ''}</p>
                    </div>
                    <span className={cn('text-xs font-semibold', e.status === 'approved' ? 'text-success' : e.status === 'rejected' ? 'text-danger' : 'text-warning')}>{e.status === 'approved' ? 'Approved' : e.status === 'rejected' ? 'Rejected' : 'Waiting for approval'}</span>
                    {e.receiptPhoto && <a href={e.receiptPhoto} target="_blank" rel="noreferrer" className="inline-flex min-h-[36px] items-center gap-1 text-sm font-semibold text-primary hover:underline"><Paperclip aria-hidden="true" className="h-3.5 w-3.5" />Receipt</a>}
                    <span className="w-28 text-right font-bold tabular-nums text-fg">{peso(e.amount)}</span>
                  </li>
                ))}
              </ul>
              <p className="flex justify-between border-t border-border bg-surface2/50 px-4 py-2.5 text-sm sm:px-5"><span className="text-muted">Spent (approved)</span><b className="tabular-nums text-fg">{peso(total)}</b></p>
            </>
          )}
      </div>
    </section>
  );
}

export default function ProjectPage() {
  const { id, projectId } = useParams();
  const { user, base, canManage, canContribute, canDraft, canChangeItem, canRemoveItem, editMode } = useProgramAccess();
  const refresh = useProgramRefresh();
  const [projForm, setProjForm] = useState(false);
  const [actForm, setActForm] = useState(null);
  const [attendFor, setAttendFor] = useState(null);
  const [filesFor, setFilesFor] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [now] = useState(() => Date.now());
  const navigate = useNavigate();

  const progQ = useQuery({ queryKey: ['programs'], queryFn: async () => { const { data } = await api.get('/programs'); return data.programs || data; } });
  const raw = (Array.isArray(progQ.data) ? progQ.data : []).find((x) => x._id === id);
  const program = raw && { ...raw, status: stageOf(raw.status) };
  const projQ = useQuery({ queryKey: ['program-projects', id], queryFn: async () => (await api.get(`/programs/${id}/projects`)).data.projects || [] });
  const project = (projQ.data || []).find((x) => x._id === projectId);
  const actQ = useQuery({ queryKey: ['project-activities', projectId], queryFn: async () => (await api.get(`/programs/projects/${projectId}/activities`)).data.activities || [] });
  const activities = (actQ.data || []).filter((a) => a.status !== 'cancelled').sort((x, y) => new Date(x.startDate) - new Date(y.startDate));
  // cancelled ones are listed apart, with why and what was spent on them, so every peso in the
  // project's "spent" can be traced to an activity (team, 2026-11-30)
  const cancelledActs = (actQ.data || []).filter((a) => a.status === 'cancelled').sort((x, y) => new Date(x.startDate) - new Date(y.startDate));

  const delM = useMutation({ mutationFn: (url) => api.delete(url), onSuccess: (r) => { toast.success(r.data.message || 'Moved to the Archive.'); const leave = confirm?.leave; setConfirm(null); refresh(); if (leave) navigate(`${base}/programs/${id}`); }, onError: (e) => toast.error(e.response?.data?.message || 'Could not move it.') });

  if (progQ.isLoading || projQ.isLoading) return <div className="flex justify-center py-20" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div>;
  if (!program || !project) return <EmptyState icon={Layers} title="Project not found" description="It may have been moved to the Archive." action={<Link to={program ? `${base}/programs/${id}` : `${base}/programs`} className="font-semibold text-primary">Back</Link>} />;

  // project → money: the Treasurer and the Chairperson record an expense already charged here
  const canRecordExpense = [ROLES.ADMIN, ROLES.CHAIR, ROLES.TREASURER].includes(user?.role);
  const recordLink = (activityId) => `${base}/finance?record=expense&program=${id}&project=${project._id}${activityId ? `&activity=${activityId}` : ''}`;
  const planned = project.totalActivityCost || 0;
  const allocated = project.allocatedBudget || 0;
  const photo = (project.photos || [])[0]?.url;
  const projFiles = (project.documents || []).filter((d) => d.status !== 'superseded').length;

  return (
    <div className="space-y-5">
      {/* where you are: Programs › the program › this project */}
      <nav aria-label="Path" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <Link to={`${base}/programs/${id}`} className="inline-flex min-h-[40px] items-center gap-1.5 font-semibold text-muted hover:text-fg"><ArrowLeft aria-hidden="true" className="h-4 w-4" /> {program.title}</Link>
      </nav>

      <section className={cn(card, 'p-4 sm:p-6')} aria-labelledby="proj-title">
        <div className="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-4 gap-y-3 sm:grid-cols-[200px_minmax(0,1fr)] sm:items-start sm:gap-x-6">
          {photo ? <img src={photo} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover sm:row-span-2 sm:h-[130px] sm:w-[200px]" /> : <ProgramPicture program={program} className="h-16 w-16 shrink-0 sm:row-span-2 sm:h-[130px] sm:w-[200px]" />}
          <div className="flex min-w-0 flex-wrap items-center gap-2">
              <StagePill stage={asStage(project.status)} />
              <span className="text-sm font-semibold text-subtle">Project of <Link to={`${base}/programs/${id}`} className="text-primary hover:underline">{program.title}</Link></span>
          </div>
          <div className="col-span-2 min-w-0 sm:col-span-1 sm:col-start-2">
            <h1 id="proj-title" className="text-balance font-display text-2xl font-bold tracking-[-0.03em] text-fg sm:text-[1.75rem]">{project.title}</h1>
            {project.description && <p className="mt-1.5 max-w-[72ch] text-muted">{project.description}</p>}
            <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-subtle">
              <span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden="true" className="h-4 w-4" />{range(project.startDate, project.adjustedEndDate || project.endDate)}{project.adjustedEndDate ? ' (extended)' : ''}</span>
              <span className="inline-flex items-center gap-1.5"><Layers aria-hidden="true" className="h-4 w-4" />{plural(activities.length, 'activity', 'activities')}</span>
              {project.coordinator?.firstName && <span>Coordinator: {project.coordinator.firstName} {project.coordinator.lastName}</span>}
              {beneficiaryText(project) && <span className="inline-flex items-center gap-1.5"><Users aria-hidden="true" className="h-4 w-4" />{beneficiaryText(project)}</span>}
            </p>
            <ReviewNote item={project} kind="project" canDecide={canManage} onDone={refresh} className="mt-4 max-w-3xl" />
            <ProjectMeasures project={project} planned={planned} allocated={allocated} />
            <RecordStamp record={project} className="mt-3" />
            <div className="mt-4 flex flex-wrap gap-2">
              {canDraft && !['completed', 'cancelled'].includes(project.status) && <Button onClick={() => setActForm({ data: {} })}><CalendarPlus className="h-4 w-4" /> Add activity</Button>}
              {canRecordExpense && !isDraft(project) && <Button variant="outline" onClick={() => navigate(recordLink())}><Receipt className="h-4 w-4" /> Record an expense</Button>}
              <Button variant="outline" onClick={() => setFilesFor({ type: 'project', owner: project })}><Paperclip className="h-4 w-4" /> Files{projFiles > 0 ? ` (${projFiles})` : ''}</Button>
              {canChangeItem(project) && <Button variant="outline" onClick={() => setProjForm(true)}><Pencil className="h-4 w-4" /> {editMode(project) === 'budget' ? 'Edit budget' : 'Edit'}</Button>}
              {canRemoveItem(project) && <Button variant="outline" onClick={() => setConfirm({ label: `Move project “${project.title}” and its activities to the Archive? The Chairperson can restore them from the Archive.`, url: `/programs/projects/${project._id}`, leave: true })}><ArchiveIcon className="h-4 w-4" /> Move to Archive</Button>}
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="acts-title" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="acts-title" className="font-display text-xl font-bold tracking-[-0.02em] text-fg">Activities</h2>
        </div>
        {actQ.isLoading ? <div className="flex justify-center py-10"><Spinner className="h-6 w-6 text-primary" /></div>
          : !activities.length ? (
            <div className={cn(card, 'flex flex-col items-center gap-2 px-4 py-10 text-center')}>
              <CalendarPlus aria-hidden="true" className="h-8 w-8 text-subtle" />
              <p className="text-sm text-muted">{canManage ? 'No activities yet. Add the activities kabataan attend, with their date, venue and cost.' : canDraft ? 'No activities yet. Add them; the SK Chairperson approves each one you add.' : 'No activities in this project yet.'}</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {activities.map((a) => (
                <ActivityCard key={a._id} activity={a} now={now} canManage={canManage} canChange={canChangeItem(a)} canRemove={canRemoveItem(a)} onRecord={canRecordExpense && !isDraft(a) ? () => navigate(recordLink(a._id)) : undefined} onReviewed={refresh}
                  onAttendance={() => setAttendFor(a)} onFiles={() => setFilesFor({ type: 'activity', owner: a })}
                  onEdit={() => setActForm({ data: a })}
                  onArchive={() => setConfirm({ label: `Move activity “${a.title}” to the Archive? Points already earned stay with the members, and it can be restored from the Archive.`, url: `/programs/activities/${a._id}` })} />
              ))}
            </ul>
          )}
        {cancelledActs.length > 0 && (
          <details className={cn(card, 'group mt-3 overflow-hidden')} open={cancelledActs.some((a) => a.actualCost > 0)}>
            <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-fg sm:px-5">
              <span>Cancelled activities <span className="font-normal text-muted">({cancelledActs.length})</span></span>
              <ChevronDown aria-hidden="true" className="h-4 w-4 text-muted transition-transform group-open:rotate-180" />
            </summary>
            <ul className="divide-y divide-border border-t border-border">
              {cancelledActs.map((a) => {
                const why = [...(a.statusHistory || [])].reverse().find((h) => h.to === 'cancelled')?.reason || '';
                return (
                  <li key={a._id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-fg">{a.title}</p>
                      <p className="text-xs text-subtle">{range(a.startDate, a.endDate)}{a.venue ? ` · ${a.venue}` : ''}</p>
                      {why && <p className="mt-1 text-sm text-muted">Why: {why}</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className={cn('text-sm tabular-nums', a.actualCost > 0 ? 'font-semibold text-fg' : 'text-subtle')}>{a.actualCost > 0 ? `${peso(a.actualCost)} spent` : 'Nothing spent'}</span>
                      <button type="button" onClick={() => setFilesFor({ type: 'activity', owner: a })} aria-label={`Files of ${a.title}`} title="Files" className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-surface2 hover:text-fg"><Paperclip aria-hidden="true" className="h-4 w-4" /></button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </section>

      <ProjectSpending projectId={project._id} base={base} />

      {projForm && <ProjectForm program={program} projects={projQ.data || []} data={project} onClose={() => setProjForm(false)} onDone={() => { setProjForm(false); refresh(); }} />}
      {actForm && <ActivityForm project={project} data={actForm.data} onClose={() => setActForm(null)} onDone={() => { setActForm(null); refresh(); }} />}
      {attendFor && <AttendanceModal activity={attendFor} onClose={() => setAttendFor(null)} onDone={refresh} />}
      {filesFor && (
        <Modal open onClose={() => setFilesFor(null)} size="lg" title={`Files: ${filesFor.owner.title}`} footer={<Button variant="outline" onClick={() => setFilesFor(null)}>Close</Button>}>
          <DocumentsPanel type={filesFor.type} owner={filesFor.owner} canContribute={canContribute(program)} canReview={canManage} userId={user?._id} onChanged={refresh} />
        </Modal>
      )}
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="Move to the Archive?"
        footer={<><Button variant="outline" onClick={() => setConfirm(null)}>Cancel</Button><Button variant="danger" loading={delM.isPending} onClick={() => delM.mutate(confirm.url)}>Move to Archive</Button></>}>
        <p className="text-sm text-muted">{confirm?.label}</p>
      </Modal>
    </div>
  );
}
