// src/pages/kabataan/Programs.jsx — what the SK is doing, as a list of programs (the same card list
// the officers have, read-only): picture, category, title, a short description, dates, money used,
// projects and activities, and "View details", which opens the program's own page.
import { Link } from 'react-router-dom';
import { useMemberBase } from '../../lib/memberBase';
import { useState } from 'react';
import { ArrowRight, CalendarDays, Wallet, Layers, UserRound, MapPin, FolderKanban, Lightbulb, Search } from 'lucide-react';
import { cn } from '../../lib/utils';
import { usePublicPrograms, usedText, datesText } from '../../lib/publicPrograms';
import { Spinner, EmptyState, PageHeader, Input } from '../../components/ui';
import { memberStageLabel } from '../../lib/programs';
import { ProgramPicture, StagePill, Pager } from '../../components/programs/ProgramList';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// Kabataan only see programs that are under way (the SK: not while they are still a plan)
const FILTERS = ['all', 'ongoing', 'implemented', 'liquidated'];
const PAGE = 10;
const filterCls = 'min-h-[48px] w-full rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-fg focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:w-48';

function MemberRow({ program: g }) {
  const { base } = useMemberBase();
  const to = `${base}/programs/${g._id}`;
  const projects = g.projects || [];
  const acts = projects.reduce((n, p) => n + (p.activities?.length || 0), 0);
  const inside = [projects.length ? plural(projects.length, 'project') : '', acts ? plural(acts, 'activity', 'activities') : ''].filter(Boolean).join(' · ');
  const view = (
    <Link to={to} className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-surface px-3.5 text-sm font-semibold text-fg transition-colors hover:border-primary/40 hover:text-primary sm:px-4">
      View details <ArrowRight aria-hidden="true" className="h-4 w-4" />
    </Link>
  );
  const facts = (cls) => (
    <p className={cn('flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-subtle', cls)}>
      <span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0" />{datesText(g.startDate, g.endDate)}</span>
      <span className="inline-flex items-center gap-1.5 tabular-nums"><Wallet aria-hidden="true" className="h-4 w-4 shrink-0" />{usedText(g.spent, g.budget)}</span>
      {inside && <span className="inline-flex items-center gap-1.5"><Layers aria-hidden="true" className="h-4 w-4 shrink-0" />{inside}</span>}
      {g.organizer && <span className="inline-flex items-center gap-1.5"><UserRound aria-hidden="true" className="h-4 w-4 shrink-0" />Led by {g.organizer}</span>}
      {g.audience && <span className="inline-flex items-center gap-1.5"><MapPin aria-hidden="true" className="h-4 w-4 shrink-0" />{g.audience}</span>}
    </p>
  );
  return (
    <li className="rounded-2xl border border-border/80 bg-surface p-4 shadow-card transition-colors hover:border-primary/30 sm:p-5">
      <div className="flex gap-3.5 sm:gap-5">
        <Link to={to} className="shrink-0 self-start rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50" aria-label={`Open ${g.title}`}>
          <ProgramPicture program={g} className="h-14 w-14 sm:h-[104px] sm:w-[164px]" />
        </Link>
        <div className="min-w-0 flex-1 md:flex md:items-start md:justify-between md:gap-6">
          <div className="min-w-0 flex-1">
            <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">{g.category || 'Program'}</span>
            <h3 className="mt-1 font-display text-base font-bold leading-snug tracking-[-0.01em] text-fg sm:mt-1.5 sm:text-lg"><Link to={to} className="hover:text-primary">{g.title}</Link></h3>
            {g.description && <p className="mt-0.5 hidden max-w-[68ch] text-sm text-muted sm:line-clamp-2">{g.description}</p>}
            {facts('mt-2 hidden sm:flex')}
          </div>
          <div className="hidden shrink-0 flex-col items-end gap-3 md:flex">
            <StagePill stage={g.status} labelOf={memberStageLabel} />
            {view}
          </div>
        </div>
      </div>
      <div className="sm:hidden">
        {g.description && <p className="mt-2 line-clamp-2 text-sm text-muted">{g.description}</p>}
        {facts('mt-3 flex')}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3 md:hidden">
        <StagePill stage={g.status} labelOf={memberStageLabel} className="min-w-0 truncate px-2.5 text-[0.8125rem]" />
        {view}
      </div>
    </li>
  );
}

export default function KabPrograms() {
  const { preview } = useMemberBase();
  const { data: programs = [], isLoading } = usePublicPrograms();
  const [filter, setFilter] = useState('all');
  const [cat, setCat] = useState('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const count = (f) => (f === 'all' ? programs.length : programs.filter((g) => g.status === f).length);
  const term = q.trim().toLowerCase();
  const list = programs
    .filter((g) => filter === 'all' || g.status === filter)
    .filter((g) => cat === 'all' || g.category === cat)
    .filter((g) => !term || `${g.title} ${g.description || ''} ${g.category || ''} ${g.organizer || ''}`.toLowerCase().includes(term));
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const safePage = Math.min(page, pages);
  const shown = list.slice((safePage - 1) * PAGE, safePage * PAGE);
  const cats = [...new Set(programs.map((g) => g.category).filter(Boolean))].sort();

  return (
    <div className="space-y-5">
      <PageHeader className="mb-0" title="Programs & Projects" description="What your SK is doing for Barangay Tawiran."
        actions={preview ? undefined : <Link to="/kabataan/suggestions" className="inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-fg hover:bg-surface2"><Lightbulb aria-hidden="true" className="h-4 w-4 text-primary" /> Suggest a project</Link>} />

      {isLoading ? <div className="flex justify-center py-16" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div>
        : programs.length === 0 ? <EmptyState icon={FolderKanban} title="No programs yet" description="SK programs and projects will appear here." />
        : (
          <section aria-label="Programs" className="space-y-4">
            <div className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-surface p-4 shadow-card sm:flex-row sm:items-center sm:p-5">
              <div className="min-w-0 sm:flex-1">
                <Input type="search" aria-label="Search programs" placeholder="Search programs…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} leftIcon={<Search className="h-4 w-4" />} />
              </div>
              <div className="grid grid-cols-2 gap-3 sm:flex sm:shrink-0">
                <select aria-label="Category" value={cat} onChange={(e) => { setCat(e.target.value); setPage(1); }} className={filterCls}>
                  <option value="all">All categories</option>
                  {cats.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <select aria-label="Stage" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }} className={filterCls}>
                  {FILTERS.map((f) => <option key={f} value={f}>{f === 'all' ? `All stages (${count('all')})` : `${memberStageLabel(f)} (${count(f)})`}</option>)}
                </select>
              </div>
            </div>

            {list.length === 0 ? (
              <div className="rounded-2xl border border-border/80 bg-surface p-6"><EmptyState icon={FolderKanban} title="No programs match" description="Try another category, stage or search term." /></div>
            ) : (
              <>
                <ul className="space-y-3">{shown.map((g) => <MemberRow key={g._id} program={g} />)}</ul>
                <Pager page={safePage} pages={pages} total={list.length} size={PAGE} onPage={setPage} />
              </>
            )}
          </section>
        )}
    </div>
  );
}
