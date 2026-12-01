// One PPA on its own page (Programs & Projects → View details): the program's header and summary, then
// its projects as cards (each opening its own page with its activities), its updates, progress,
// budget, photos and files. The same tools as before, with the same permissions; only the arrangement
// is new. Data: the programs list (GET /programs, with everything the panels need) and the projects.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ArrowLeft, ArrowRight, CalendarDays, Wallet, Layers, UserRound, Users, MapPin, EyeOff, Pencil, Archive as ArchiveIcon, Plus, FolderOpen, MessageSquarePlus } from 'lucide-react';
import api from '../../lib/api';
import { cn, pesoFixed as peso } from '../../lib/utils';
import { stageOf, statusLabel, categoryLabel } from '../../lib/programs';
import { audienceText } from '../../lib/audience';
import { useProgramAccess, useProgramRefresh } from '../../lib/programAccess';
import { Button, Modal, Spinner, EmptyState } from '../../components/ui';
import { ProgramPicture, StagePill } from '../../components/programs/ProgramList';
import AtGlance from '../../components/programs/AtGlance';
import BudgetTrail from '../../components/programs/BudgetTrail';
import ProgressPanel from '../../components/programs/ProgressPanel';
import PhotosPanel from '../../components/programs/PhotosPanel';
import DocumentsPanel from '../../components/programs/DocumentsPanel';
import RecordStamp from '../../components/ui/RecordStamp';
import { DueStage, StageRequest, UpdateForm, RemoveButton } from '../../components/programs/ProgramDetail';
import { ProjectForm } from '../../components/programs/ProjectsPanel';
import ReviewNote from '../../components/programs/ReviewNote';
import { ProgForm } from '../admin/Programs';
import CommitteesModal from '../../components/programs/CommitteesModal';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const range = (a, b) => (a && b ? (fmt(a) === fmt(b) ? fmt(a) : `${fmt(a)} – ${fmt(b)}`) : a ? `From ${fmt(a)}` : 'Dates not set');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const card = 'rounded-2xl border border-border/80 bg-surface shadow-card';

// A project as a card, like a program in the list: picture, status, title, facts, View details
function ProjectCard({ project: p, program, base, canManage, canChange, canRemove, onEdit, onArchive, onReviewed }) {
  // work done and money, from the project list (GET /programs/:id/projects)
  const g = p.progress || { total: 0, completed: 0, pct: 0 };
  const work = g.total ? `${g.completed} of ${plural(g.total, 'activity', 'activities')} done · ${g.pct}%` : 'No activities yet';
  const money = `${peso(p.spent || 0)} spent of ${peso(p.allocatedBudget || 0)}`;
  const to = `${base}/programs/${program._id}/projects/${p._id}`;
  const photo = (p.photos || [])[0]?.url;
  return (
    <li className={cn(card, 'p-4 sm:p-5')}>
      <div className="flex gap-3.5 sm:gap-5">
        <Link to={to} className="shrink-0 self-start rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50" aria-label={`Open ${p.title}`}>
          {photo ? <img src={photo} alt="" className="h-14 w-14 rounded-xl object-cover sm:h-[88px] sm:w-[132px]" /> : <ProgramPicture program={program} className="h-14 w-14 sm:h-[88px] sm:w-[132px]" />}
        </Link>
        <div className="min-w-0 flex-1 md:flex md:items-start md:justify-between md:gap-6">
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-base font-bold leading-snug text-fg sm:text-lg"><Link to={to} className="hover:text-primary">{p.title}</Link></h3>
            {p.description && <p className="mt-0.5 hidden max-w-[68ch] text-sm text-muted sm:line-clamp-2">{p.description}</p>}
            <ReviewNote item={p} kind="project" canDecide={canManage} onDone={onReviewed} className="mt-2 hidden sm:block" />
            <p className="mt-2 hidden flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-subtle sm:flex">
              <span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden="true" className="h-4 w-4" />{range(p.startDate, p.adjustedEndDate || p.endDate)}</span>
              <span className="inline-flex items-center gap-1.5 tabular-nums"><Wallet aria-hidden="true" className="h-4 w-4" />{money}</span>
              <span className="inline-flex items-center gap-1.5 tabular-nums"><Layers aria-hidden="true" className="h-4 w-4" />{work}</span>
            </p>
          </div>
          <div className="hidden shrink-0 flex-col items-end gap-3 md:flex">
            <StagePill stage={p.status === 'planned' ? 'proposed' : p.status === 'completed' ? 'implemented' : p.status} />
            <ProjectTools to={to} canEdit={canChange} canRemove={canRemove} onEdit={onEdit} onArchive={onArchive} title={p.title} />
          </div>
        </div>
      </div>
      <div className="sm:hidden">
        {p.description && <p className="mt-2 line-clamp-2 text-sm text-muted">{p.description}</p>}
        <ReviewNote item={p} kind="project" canDecide={canManage} onDone={onReviewed} className="mt-2" />
        <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-subtle">
          <span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden="true" className="h-4 w-4" />{range(p.startDate, p.adjustedEndDate || p.endDate)}</span>
          <span className="inline-flex items-center gap-1.5 tabular-nums"><Wallet aria-hidden="true" className="h-4 w-4" />{money}</span>
          <span className="inline-flex items-center gap-1.5 tabular-nums"><Layers aria-hidden="true" className="h-4 w-4" />{work}</span>
        </p>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3 md:hidden">
        <StagePill stage={p.status === 'planned' ? 'proposed' : p.status === 'completed' ? 'implemented' : p.status} className="px-2.5 text-[0.8125rem]" />
        <ProjectTools to={to} canEdit={canChange} canRemove={canRemove} onEdit={onEdit} onArchive={onArchive} title={p.title} />
      </div>
    </li>
  );
}

function ProjectTools({ to, canEdit, canRemove, onEdit, onArchive, title }) {
  return (
    <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
      {canEdit && <button type="button" onClick={onEdit} aria-label={`Edit ${title}`} title="Edit" className="inline-flex h-10 w-9 items-center justify-center rounded-lg text-muted hover:bg-surface2 hover:text-fg sm:w-10"><Pencil aria-hidden="true" className="h-4 w-4" /></button>}
      {canRemove && <button type="button" onClick={onArchive} aria-label={`Move ${title} to the Archive`} title="Move to the Archive" className="inline-flex h-10 w-9 items-center justify-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger sm:w-10"><ArchiveIcon aria-hidden="true" className="h-4 w-4" /></button>}
      <Link to={to} className="ml-1 inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-fg transition-colors hover:border-primary/40 hover:text-primary sm:px-4">
        View details <ArrowRight aria-hidden="true" className="h-4 w-4" />
      </Link>
    </div>
  );
}

const TABS = [['projects', 'Projects'], ['updates', 'Updates'], ['progress', 'Progress'], ['budget', 'Budget & funding'], ['photos', 'Photos'], ['files', 'Files']];

export default function ProgramPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, base, canManage, canEdit, canContribute, canDraft, canChangeItem, canRemoveItem, canEditBudget } = useProgramAccess();
  const [budgetOnly, setBudgetOnly] = useState(false);
  const refresh = useProgramRefresh();
  const [tab, setTab] = useState('projects');
  const [editing, setEditing] = useState(false);
  const [posting, setPosting] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [committees, setCommittees] = useState(false);
  const [projForm, setProjForm] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const progQ = useQuery({ queryKey: ['programs'], queryFn: async () => { const { data } = await api.get('/programs'); return data.programs || data; } });
  const raw = (Array.isArray(progQ.data) ? progQ.data : []).find((x) => x._id === id);
  const p = raw && { ...raw, status: stageOf(raw.status) };
  const projQ = useQuery({ queryKey: ['program-projects', id], enabled: !!p, queryFn: async () => (await api.get(`/programs/${id}/projects`)).data.projects || [] });
  const projects = (projQ.data || []).filter((x) => x.status !== 'cancelled');

  const archiveM = useMutation({ mutationFn: () => api.delete(`/programs/${id}`), onSuccess: () => { toast.success('Program moved to the Archive.'); refresh(); navigate(`${base}/programs`); }, onError: (e) => toast.error(e.response?.data?.message || 'Could not move it.') });
  const delM = useMutation({ mutationFn: (url) => api.delete(url), onSuccess: (r) => { toast.success(r.data.message || 'Moved to the Archive.'); setConfirm(null); refresh(); }, onError: (e) => toast.error(e.response?.data?.message || 'Could not move it.') });

  if (progQ.isLoading) return <div className="flex justify-center py-20" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div>;
  if (!p) return <EmptyState icon={FolderOpen} title="Program not found" description="It may have been moved to the Archive." action={<Link to={`${base}/programs`} className="font-semibold text-primary">Back to all programs</Link>} />;

  const contribute = canContribute(p);
  const updates = [...(p.progressUpdates || [])].reverse();
  const docs = (p.documents || []).filter((d) => d.status !== 'superseded');
  const counts = { projects: projects.length, updates: updates.length, photos: (p.photos || []).length, files: docs.length };
  const who = [p.beneficiaryCount != null ? `${p.beneficiaryCount.toLocaleString()} people` : '', (p.beneficiaryGroups || []).join(', '), p.openAge ? 'open age' : '', p.targetBeneficiaries].filter(Boolean).join(' · ');
  const mine = (by) => canManage || (contribute && by && String(by._id || by) === String(user?._id));

  return (
    <div className="space-y-5">
      <Link to={`${base}/programs`} className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-muted hover:text-fg"><ArrowLeft aria-hidden="true" className="h-4 w-4" /> All programs</Link>

      {/* the program: picture, what it is, and its main actions */}
      <section className={cn(card, 'p-4 sm:p-6')} aria-labelledby="prog-title">
        {/* phones: a small picture beside the category and stage; wider screens: a large picture beside everything */}
        <div className="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-4 gap-y-3 sm:grid-cols-[230px_minmax(0,1fr)] sm:items-start sm:gap-x-6">
          <ProgramPicture program={p} className="h-16 w-16 shrink-0 sm:row-span-2 sm:h-[150px] sm:w-[230px]" />
          <div className="flex min-w-0 flex-wrap items-center gap-2">
              <StagePill stage={p.status} />
              <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">{categoryLabel(p) || 'Program'}</span>
              {p.fiscalYear && <span className="text-xs font-semibold text-subtle">FY {p.fiscalYear}</span>}
              {p.referenceCode && <span className="text-xs font-semibold text-subtle">· {p.referenceCode}</span>}
          </div>
          <div className="col-span-2 min-w-0 sm:col-span-1 sm:col-start-2">
            <h1 id="prog-title" className="text-balance font-display text-2xl font-bold tracking-[-0.03em] text-fg sm:text-[1.75rem]">{p.title}</h1>
            {p.description && <p className="mt-1.5 max-w-[72ch] text-muted">{p.description}</p>}
            <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-subtle">
              <span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden="true" className="h-4 w-4" />{range(p.startDate, p.endDate)}</span>
              <span className="inline-flex items-center gap-1.5 tabular-nums"><Wallet aria-hidden="true" className="h-4 w-4" />{peso(p.totalBudget || 0)} budget</span>
              {p.personResponsible && <span className="inline-flex items-center gap-1.5"><UserRound aria-hidden="true" className="h-4 w-4" />{p.personResponsible}</span>}
              {who && <span className="inline-flex items-center gap-1.5"><Users aria-hidden="true" className="h-4 w-4" />{who}</span>}
              {audienceText(p) && <span className="inline-flex items-center gap-1.5"><MapPin aria-hidden="true" className="h-4 w-4" />{audienceText(p)}</span>}
              {p.showToKabataan === false && <span className="inline-flex items-center gap-1.5"><EyeOff aria-hidden="true" className="h-4 w-4" />Hidden from kabataan</span>}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {contribute && <Button onClick={() => { setTab('updates'); setPosting(true); }}><MessageSquarePlus className="h-4 w-4" /> Post update</Button>}
              {canEdit(p) && <Button variant="outline" onClick={() => { setBudgetOnly(false); setEditing(true); }}><Pencil className="h-4 w-4" /> Edit</Button>}
              {!canEdit(p) && canEditBudget && stageOf(p.status) !== 'cancelled' && <Button variant="outline" onClick={() => { setBudgetOnly(true); setEditing(true); }}><Pencil className="h-4 w-4" /> Edit budget</Button>}
              {canManage && <Button variant="outline" onClick={() => setArchiving(true)}><ArchiveIcon className="h-4 w-4" /> Move to Archive</Button>}
            </div>
          </div>
        </div>
        {/* the stage shows once, at the top; the next step (e.g. Mark Liquidated) stays here */}
        {canManage && <div className="mt-5"><DueStage id={p._id} /></div>}
        {p.status === 'cancelled' && p.cancelReason && <p className="mt-4 rounded-xl border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-fg"><span className="font-semibold text-danger">Cancelled:</span> {p.cancelReason}</p>}
        {p.stageRequest?.to && <div className="mt-4"><StageRequest program={p} canDecide={canManage} onDone={refresh} /></div>}
      </section>

      {/* money, work done and dates, at a glance */}
      <AtGlance program={p} />

      {/* the program's parts */}
      <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-surface2 p-1 [scrollbar-width:thin] [&>*]:shrink-0" role="tablist" aria-label="Program sections">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cn('inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-colors', tab === k ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>
            {label}{counts[k] > 0 && <span className="rounded bg-surface2 px-1.5 text-xs tabular-nums text-muted">{counts[k]}</span>}
          </button>
        ))}
      </div>

      {tab === 'projects' && (
        <section aria-label="Projects" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted">{projects.length ? `${plural(projects.length, 'project')} in this program. Open one to see its activities.` : 'No projects yet.'}</p>
            {canDraft && <Button size="sm" onClick={() => setProjForm({ data: {} })}><Plus className="h-4 w-4" /> Add project</Button>}
          </div>
          {projQ.isLoading ? <div className="flex justify-center py-10"><Spinner className="h-6 w-6 text-primary" /></div>
            : !projects.length ? (
              <div className={cn(card, 'flex flex-col items-center gap-2 px-4 py-10 text-center')}>
                <FolderOpen aria-hidden="true" className="h-8 w-8 text-subtle" />
                <p className="text-sm text-muted">{canManage ? 'Break this program into projects, then add the activities kabataan attend.' : canDraft ? 'Add its projects. The SK Chairperson approves each one you add.' : 'The Chairperson hasn’t added projects to this program yet.'}</p>
              </div>
            ) : (
              <ul className="space-y-3">
                {projects.map((x) => (
                  <ProjectCard key={x._id} project={x} program={p} base={base} canManage={canManage} canChange={canChangeItem(x)} canRemove={canRemoveItem(x)} onReviewed={refresh}
                    onEdit={() => setProjForm({ data: x })}
                    onArchive={() => setConfirm({ label: `Move project “${x.title}” and its activities to the Archive? The Chairperson can restore them from the Archive.`, url: `/programs/projects/${x._id}` })} />
                ))}
              </ul>
            )}
        </section>
      )}

      {tab === 'updates' && (
        <section aria-label="Updates" className={cn(card, 'space-y-4 p-4 sm:p-6')}>
          {contribute && (posting
            ? <UpdateForm program={p} canStage={canManage} onDone={() => { setPosting(false); refresh(); }} />
            : <div className="flex justify-end"><Button size="sm" onClick={() => setPosting(true)}><MessageSquarePlus className="h-4 w-4" /> Post update</Button></div>)}
          {!updates.length ? <p className="py-4 text-center text-sm text-muted">No progress updates yet.</p> : (
            <ol className="relative space-y-4 border-l-2 border-border pl-5">
              {updates.map((u) => (
                <li key={u._id} className="relative">
                  <span aria-hidden="true" className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-surface bg-primary" />
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-subtle">{fmt(u.postedAt)}{u.postedBy?.firstName ? ` · ${u.postedBy.firstName} ${u.postedBy.lastName}` : ''}{u.status ? ` · moved to ${statusLabel(stageOf(u.status))}` : ''}</p>
                      <p className="mt-0.5 whitespace-pre-line text-sm text-fg">{u.note}</p>
                    </div>
                    {mine(u.postedBy) && (canManage || !u.status) && <RemoveButton label="Remove this update" url={`/programs/${p._id}/updates/${u._id}`} onDone={refresh} />}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {tab === 'progress' && <section aria-label="Progress" className={cn(card, 'p-4 sm:p-6')}><ProgressPanel program={p} projects={projQ.data || []} canManage={canManage} canPlan={canEdit(p)} canContribute={contribute} onChanged={refresh} /></section>}
      {tab === 'budget' && <section aria-label="Budget and funding" className={cn(card, 'p-4 sm:p-6')}><BudgetTrail program={p} /></section>}
      {tab === 'photos' && <section aria-label="Photos" className={cn(card, 'p-4 sm:p-6')}><PhotosPanel program={p} canManage={canManage} onChanged={refresh} /></section>}
      {tab === 'files' && <section aria-label="Files" className={cn(card, 'p-4 sm:p-6')}><DocumentsPanel key={p._id} type="program" owner={p} canContribute={contribute} canReview={canManage} userId={user?._id} onChanged={refresh} /></section>}

      <RecordStamp record={p} />

      {editing && <ProgForm modal={{ mode: 'edit', data: p }} limited={!canManage} budgetOnly={budgetOnly} onClose={() => setEditing(false)} onDone={() => { setEditing(false); refresh(); }} onCommittees={() => setCommittees(true)} />}
      {committees && <CommitteesModal onClose={() => setCommittees(false)} />}
      {projForm && <ProjectForm program={p} projects={projQ.data || []} data={projForm.data} onClose={() => setProjForm(null)} onDone={() => { setProjForm(null); refresh(); }} />}
      <Modal open={archiving} onClose={() => setArchiving(false)} title="Remove this program?"
        footer={<><Button variant="ghost" onClick={() => setArchiving(false)}>Cancel</Button><Button variant="danger" loading={archiveM.isPending} onClick={() => archiveM.mutate()}>Move to Archive</Button></>}>
        <p className="text-sm text-muted">“{p.title}” moves to the Archive with its projects, activities and announcements. Expenses recorded against it stay in the finance records. You can restore it from the Archive.</p>
      </Modal>
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="Move to the Archive?"
        footer={<><Button variant="outline" onClick={() => setConfirm(null)}>Cancel</Button><Button variant="danger" loading={delM.isPending} onClick={() => delM.mutate(confirm.url)}>Move to Archive</Button></>}>
        <p className="text-sm text-muted">{confirm?.label}</p>
      </Modal>
    </div>
  );
}

