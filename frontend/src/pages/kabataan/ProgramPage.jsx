// One program for KK members (Programs → View details): what it is, its stage, money used, then its
// projects (each opening its own page with its activities), its updates and its photos. Read-only;
// only what GET /programs/public sends (approved spending, budgets when the SK shows them).
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMemberBase } from '../../lib/memberBase';
import { PreviewNote } from '../shared/Transparency';
import { ArrowLeft, ArrowRight, CalendarDays, Wallet, Layers, UserRound, Users, MapPin, HandHeart, FolderOpen, Megaphone, FileText, ExternalLink } from 'lucide-react';
import { cn, peso } from '../../lib/utils';
import { memberStageLabel } from '../../lib/programs';
import { usePublicPrograms, usedText, datesText, dayText, asStage } from '../../lib/publicPrograms';
import { Spinner, EmptyState } from '../../components/ui';
import { ProgramPicture, StagePill } from '../../components/programs/ProgramList';

const card = 'rounded-2xl border border-border/80 bg-surface shadow-card';
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function UsedBar({ spent, budget }) {
  if (!(budget > 0)) return null;
  const pct = Math.min(100, (spent / budget) * 100);
  return (
    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface2" role="img" aria-label={`${Math.round(pct)}% of the budget used`}>
      <div className={cn('h-full rounded-full', spent > budget ? 'bg-danger' : 'bg-primary')} style={{ width: `${pct}%` }} />
    </div>
  );
}

function ProjectCard({ project: p, program }) {
  const { base } = useMemberBase();
  const to = `${base}/programs/${program._id}/projects/${p._id}`;
  const photo = (p.photos || [])[0]?.url;
  const n = (p.activities || []).length;
  const facts = (cls) => (
    <p className={cn('flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-subtle', cls)}>
      <span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0" />{datesText(p.startDate, p.endDate)}</span>
      <span className="inline-flex items-center gap-1.5 tabular-nums"><Wallet aria-hidden="true" className="h-4 w-4 shrink-0" />{usedText(p.spent, p.budget)}</span>
      <span className="inline-flex items-center gap-1.5"><Layers aria-hidden="true" className="h-4 w-4 shrink-0" />{plural(n, 'activity', 'activities')}</span>
    </p>
  );
  const view = (
    <Link to={to} className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-surface px-3.5 text-sm font-semibold text-fg transition-colors hover:border-primary/40 hover:text-primary sm:px-4">
      View details <ArrowRight aria-hidden="true" className="h-4 w-4" />
    </Link>
  );
  return (
    <li className={cn(card, 'p-4 sm:p-5')}>
      <div className="flex gap-3.5 sm:gap-5">
        <Link to={to} className="shrink-0 self-start rounded-xl" aria-label={`Open ${p.title}`}>
          {photo ? <img src={photo} alt="" className="h-14 w-14 rounded-xl object-cover sm:h-[88px] sm:w-[132px]" /> : <ProgramPicture program={program} className="h-14 w-14 sm:h-[88px] sm:w-[132px]" />}
        </Link>
        <div className="min-w-0 flex-1 md:flex md:items-start md:justify-between md:gap-6">
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-base font-bold leading-snug text-fg sm:text-lg"><Link to={to} className="hover:text-primary">{p.title}</Link></h3>
            {p.description && <p className="mt-0.5 hidden max-w-[68ch] text-sm text-muted sm:line-clamp-2">{p.description}</p>}
            {facts('mt-2 hidden sm:flex')}
          </div>
          <div className="hidden shrink-0 flex-col items-end gap-3 md:flex">
            <StagePill stage={asStage(p.status)} labelOf={memberStageLabel} />
            {view}
          </div>
        </div>
      </div>
      <div className="sm:hidden">
        {p.description && <p className="mt-2 line-clamp-2 text-sm text-muted">{p.description}</p>}
        {facts('mt-3 flex')}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3 md:hidden">
        <StagePill stage={asStage(p.status)} labelOf={memberStageLabel} className="min-w-0 truncate px-2.5 text-[0.8125rem]" />
        {view}
      </div>
    </li>
  );
}

const DOC_WORD = { proposal: 'Proposal', activity_design: 'Activity design', resolution: 'SK Resolution', budget: 'Budget', attendance: 'Attendance sheet', report: 'Report', quotation: 'Quotation', contract: 'Contract', photo: 'Photo' };

export function PhotoGrid({ photos = [], empty }) {
  if (!photos.length) return <p className="py-6 text-center text-sm text-muted">{empty}</p>;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {photos.map((ph, i) => (
        <li key={ph.url + i}>
          <a href={ph.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl">
            <img src={ph.url} alt={ph.caption || ''} loading="lazy" className="aspect-[4/3] w-full object-cover transition-transform hover:scale-[1.02]" />
          </a>
          {ph.caption && <p className="mt-1 line-clamp-2 text-xs text-muted">{ph.caption}</p>}
        </li>
      ))}
    </ul>
  );
}

export default function KabProgramPage() {
  const { preview, programs: allPrograms } = useMemberBase();
  const { id } = useParams();
  const { data: programs = [], isLoading } = usePublicPrograms();
  const [tab, setTab] = useState('projects');
  const g = programs.find((x) => x._id === id);

  if (isLoading) return <div className="flex justify-center py-20" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div>;
  if (!g) return <EmptyState icon={FolderOpen} title="Program not found" description="It may not be shown to members yet." action={<Link to={allPrograms} className="font-semibold text-primary">Back to all programs</Link>} />;

  const projects = g.projects || [];
  const who = [g.beneficiaryCount != null ? `${g.beneficiaryCount.toLocaleString()} people` : '', (g.beneficiaryGroups || []).join(', '), g.openAge ? 'open to all ages' : '', g.targetBeneficiaries].filter(Boolean).join(' · ');
  const docs = g.documents || [];
  // the Documents tab shows only when the SK shared a document with members (e.g. the activity design)
  const tabs = [['projects', 'Projects', projects.length], ['updates', 'Updates', (g.updates || []).length], ['photos', 'Photos', (g.photos || []).length], ...(docs.length ? [['documents', 'Documents', docs.length]] : [])];

  return (
    <div className="space-y-5">
      {preview && <PreviewNote />}
      <Link to={allPrograms} className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-muted hover:text-fg"><ArrowLeft aria-hidden="true" className="h-4 w-4" /> All programs</Link>

      <section className={cn(card, 'p-4 sm:p-6')} aria-labelledby="kprog-title">
        <div className="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-4 gap-y-3 sm:grid-cols-[230px_minmax(0,1fr)] sm:items-start sm:gap-x-6">
          <ProgramPicture program={g} className="h-16 w-16 shrink-0 sm:row-span-2 sm:h-[150px] sm:w-[230px]" />
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <StagePill stage={g.status} labelOf={memberStageLabel} />
            <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">{g.category || 'Program'}</span>
          </div>
          <div className="col-span-2 min-w-0 sm:col-span-1 sm:col-start-2">
            <h1 id="kprog-title" className="text-balance font-display text-2xl font-bold tracking-[-0.03em] text-fg sm:text-[1.75rem]">{g.title}</h1>
            {g.description && <p className="mt-1.5 max-w-[72ch] text-muted">{g.description}</p>}
            <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-subtle">
              <span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden="true" className="h-4 w-4" />{datesText(g.startDate, g.endDate)}</span>
              {g.organizer && <span className="inline-flex items-center gap-1.5"><UserRound aria-hidden="true" className="h-4 w-4" />Led by {g.organizer}</span>}
              {who && <span className="inline-flex items-center gap-1.5"><Users aria-hidden="true" className="h-4 w-4" />For {who}</span>}
              {g.audience && <span className="inline-flex items-center gap-1.5"><MapPin aria-hidden="true" className="h-4 w-4" />{g.audience}</span>}
            </p>
            <div className="mt-4 max-w-md">
              <p className="flex items-baseline justify-between gap-3 text-sm tabular-nums">
                <span><b className="text-fg">{peso(g.spent || 0)}</b> <span className="text-muted">used</span></span>
                {g.budget > 0 && <span className="text-muted">of {peso(g.budget)} budget</span>}
              </p>
              <UsedBar spent={g.spent || 0} budget={g.budget} />
            </div>
          </div>
        </div>
      </section>

      {(g.supporters || []).length > 0 && (
        <section className={cn(card, 'flex items-start gap-3 p-4 sm:p-5')} aria-label="Supporters">
          <HandHeart aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-success" />
          <p className="text-sm text-muted"><span className="font-semibold text-fg">Thank you to our supporters: </span>{g.supporters.map((x) => `${x.source}${x.amount != null ? ` (${peso(x.amount)})` : ''}`).join(', ')}</p>
        </section>
      )}

      <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-surface2 p-1 [&>*]:shrink-0" role="tablist" aria-label="Program sections">
        {tabs.map(([k, label, n]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cn('inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-colors', tab === k ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>
            {label}{n > 0 && <span className="rounded bg-surface2 px-1.5 text-xs tabular-nums text-muted">{n}</span>}
          </button>
        ))}
      </div>

      {tab === 'projects' && (!projects.length
        ? <div className={cn(card, 'px-4 py-10 text-center text-sm text-muted')}>No projects in this program yet.</div>
        : <ul className="space-y-3">{projects.map((p) => <ProjectCard key={p._id} project={p} program={g} />)}</ul>)}

      {tab === 'updates' && (
        <section aria-label="Updates" className={cn(card, 'p-4 sm:p-6')}>
          {!(g.updates || []).length ? <p className="py-4 text-center text-sm text-muted">No updates yet.</p> : (
            <ol className="relative space-y-4 border-l-2 border-border pl-5">
              {g.updates.map((u) => (
                <li key={u._id} className="relative">
                  <span aria-hidden="true" className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-surface bg-primary" />
                  <p className="flex items-center gap-1.5 text-xs text-subtle"><Megaphone aria-hidden="true" className="h-3.5 w-3.5" />{dayText(u.postedAt)}{u.status ? ` · now ${memberStageLabel(u.status)}` : ''}</p>
                  <p className="mt-0.5 whitespace-pre-line text-sm text-fg">{u.note}</p>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {tab === 'photos' && <section aria-label="Photos" className={cn(card, 'p-4 sm:p-6')}><PhotoGrid photos={g.photos} empty="No photos yet." /></section>}

      {tab === 'documents' && (
        <section aria-label="Documents" className={cn(card, 'divide-y divide-border')}>
          {docs.map((d) => (
            <a key={d._id} href={d.url} target="_blank" rel="noreferrer" className="flex min-h-[56px] items-center gap-3 px-4 py-3 hover:bg-surface2/60 sm:px-6">
              <FileText aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-fg">{d.name}</span>
                <span className="block text-xs text-subtle">{DOC_WORD[d.docType] || 'Document'}{d.docDate ? ` · ${dayText(d.docDate)}` : ''}</span>
              </span>
              <ExternalLink aria-hidden="true" className="h-4 w-4 shrink-0 text-muted" />
            </a>
          ))}
        </section>
      )}
    </div>
  );
}
