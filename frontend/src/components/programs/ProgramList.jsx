// The PPA list: one row per program, like a list of posts. Picture (the program's own first photo, or
// a category tile in the SK colours, never a stock photo), category, title, a short description, the
// facts that matter (dates, budget, projects and activities, who is responsible), the stage, and one
// "View details". Everything shown comes from the program record.
import { createElement } from 'react';
import { ArrowRight, CalendarDays, Wallet, Layers, UserRound, MapPin, EyeOff, ChevronLeft, ChevronRight, Pencil, Archive as ArchiveIcon } from 'lucide-react';
import { cn, pesoFixed as peso } from '../../lib/utils';
import { programIcon, statusLabel, STATUS_DOT, categoryLabel } from '../../lib/programs';
import { audienceText } from '../../lib/audience';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// the four SK tile colours (DESIGN.md "Programs without a photo"), chosen by category so a category
// keeps its colour everywhere
const TILES = [
  'bg-primary text-white',
  'bg-gold text-gold-fg',
  'bg-sidebar text-white',
  'border border-border bg-surface text-primary dark:text-white',
];
const CATS = ['Youth Development', 'Health', 'Livelihood', 'Education', 'Environment', 'Sports', 'Peace and Order', 'Other'];
const tileOf = (category) => TILES[Math.max(0, CATS.indexOf(category)) % TILES.length];

// category chip tint, by category (the word is always written, so colour is never the only cue)
const CHIP = {
  'Youth Development': 'bg-primary/10 text-primary',
  Health: 'bg-success/12 text-success',
  Livelihood: 'bg-warning/12 text-warning',
  Education: 'bg-info/12 text-info',
  Environment: 'bg-success/12 text-success',
  Sports: 'bg-warning/12 text-warning',
  'Peace and Order': 'bg-danger/10 text-danger',
};

const PILL = {
  proposed: 'bg-info/12 text-info',
  ongoing: 'bg-warning/12 text-warning',
  implemented: 'bg-success/12 text-success',
  liquidated: 'bg-primary/12 text-primary',
  cancelled: 'bg-danger/10 text-danger',
};

// labelOf: the words to use (the member portal passes memberStageLabel)
export function StagePill({ stage, className, labelOf = statusLabel }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-sm font-semibold', PILL[stage] || 'bg-surface2 text-muted', className)}>
      <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', STATUS_DOT[stage] || 'bg-subtle')} />{labelOf(stage)}
    </span>
  );
}

// The program's own first photo; without one, a tile with the category's icon and name
export function ProgramPicture({ program: p, className }) {
  const photo = (p.photos || [])[0]?.url;
  if (photo) return <img src={photo} alt="" loading="lazy" className={cn('rounded-xl object-cover', className)} />;
  const word = categoryLabel(p) || 'Program';
  return (
    <div aria-hidden="true" className={cn('flex flex-col items-center justify-center overflow-hidden rounded-xl p-3 sm:items-start sm:justify-between', tileOf(p.category), className)}>
      {createElement(programIcon(p.category), { className: 'h-6 w-6 opacity-90' })}
      {/* the word only where the tile is wide enough; on phones the category chip beside it names it */}
      <span className="hidden font-display text-[0.95rem] font-extrabold uppercase leading-[1.05] tracking-[-0.01em] sm:block">{word}</span>
    </div>
  );
}

// due: the stage the system suggests (from useStageSuggestions); canEdit / canArchive: the row's tools
export function ProgramRow({ program: p, due, onOpen, onEdit, onArchive }) {
  const stage = p.status;
  const dates = p.startDate && p.endDate ? `${fmt(p.startDate)} – ${fmt(p.endDate)}` : p.startDate ? `From ${fmt(p.startDate)}` : 'Dates not set';
  const inside = [p.projectCount ? plural(p.projectCount, 'project') : '', p.activityCount ? plural(p.activityCount, 'activity', 'activities') : ''].filter(Boolean).join(' · ');
  const tools = (
    <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
      {onEdit && <button type="button" onClick={onEdit} aria-label={`Edit ${p.title}`} title="Edit" className="inline-flex h-10 w-9 items-center sm:w-10 justify-center rounded-lg text-muted transition-colors hover:bg-surface2 hover:text-fg"><Pencil aria-hidden="true" className="h-4 w-4" /></button>}
      {onArchive && <button type="button" onClick={onArchive} aria-label={`Move ${p.title} to the Archive`} title="Move to the Archive" className="inline-flex h-10 w-9 items-center sm:w-10 justify-center rounded-lg text-muted transition-colors hover:bg-danger/10 hover:text-danger"><ArchiveIcon aria-hidden="true" className="h-4 w-4" /></button>}
      <button type="button" onClick={onOpen} className="ml-1 inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-fg transition-colors hover:border-primary/40 hover:text-primary sm:px-4">
        View details <ArrowRight aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
  // each program is its own card; on phones: picture beside the title, facts below, and one bottom
  // line with the stage on the left and the buttons on the right
  return (
    <li className="rounded-2xl border border-border/80 bg-surface p-4 shadow-card transition-colors hover:border-primary/30 sm:p-5">
      <div className="flex gap-3.5 sm:gap-5">
        <button type="button" onClick={onOpen} className="shrink-0 self-start rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50" aria-label={`Open ${p.title}`}>
          <ProgramPicture program={p} className="h-14 w-14 sm:h-[104px] sm:w-[164px]" />
        </button>

        <div className="min-w-0 flex-1 md:flex md:items-start md:justify-between md:gap-6">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={cn('rounded-md px-2 py-0.5 text-xs font-bold', CHIP[p.category] || 'bg-surface2 text-muted')}>{categoryLabel(p) || 'Program'}</span>
              {p.fiscalYear && <span className="text-xs font-semibold text-subtle">FY {p.fiscalYear}</span>}
              {due && <span className={cn('hidden rounded-md px-2 py-0.5 text-xs font-bold sm:inline', due.to ? 'bg-primary/10 text-primary' : 'bg-warning/12 text-warning')}>{due.to ? `Ready for ${due.toLabel}` : 'Needs attention'}</span>}
              {p.stageRequest?.to && <span className="hidden rounded-md bg-warning/12 px-2 py-0.5 text-xs font-bold text-warning sm:inline">Stage change waiting</span>}
            </div>
            <h3 className="mt-1 font-display text-base font-bold leading-snug tracking-[-0.01em] text-fg sm:mt-1.5 sm:text-lg">
              <button type="button" onClick={onOpen} className="text-left [overflow-wrap:anywhere] hover:text-primary focus-visible:outline-none focus-visible:underline">{p.title}</button>
            </h3>
            {p.description && <p className="mt-0.5 hidden max-w-[68ch] text-sm text-muted sm:line-clamp-2">{p.description}</p>}
            <Facts p={p} dates={dates} inside={inside} className="mt-2 hidden sm:flex" />
          </div>
          <div className="hidden shrink-0 flex-col items-end gap-3 md:flex">
            <StagePill stage={stage} />
            {tools}
          </div>
        </div>
      </div>

      {/* phones (and small tablets): notices, description and facts across the full width */}
      <div className="sm:hidden">
        {(due || p.stageRequest?.to) && (
          <p className="mt-3 flex flex-wrap gap-1.5">
            {due && <span className={cn('rounded-md px-2 py-0.5 text-xs font-bold', due.to ? 'bg-primary/10 text-primary' : 'bg-warning/12 text-warning')}>{due.to ? `Ready for ${due.toLabel}` : 'Needs attention'}</span>}
            {p.stageRequest?.to && <span className="rounded-md bg-warning/12 px-2 py-0.5 text-xs font-bold text-warning">Stage change waiting</span>}
          </p>
        )}
        {p.description && <p className="mt-2 line-clamp-2 text-sm text-muted">{p.description}</p>}
        <Facts p={p} dates={dates} inside={inside} className="mt-3 flex" />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3 md:hidden">
        <StagePill stage={stage} className="min-w-0 truncate px-2.5 text-[0.8125rem]" />
        {tools}
      </div>
    </li>
  );
}

function Facts({ p, dates, inside, className }) {
  return (
    <p className={cn('flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-subtle', className)}>
      <span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0" />{dates}</span>
      <span className="inline-flex items-center gap-1.5 tabular-nums"><Wallet aria-hidden="true" className="h-4 w-4 shrink-0" />{peso(p.totalBudget || 0)} budget</span>
      {inside && <span className="inline-flex items-center gap-1.5"><Layers aria-hidden="true" className="h-4 w-4 shrink-0" />{inside}</span>}
      {p.personResponsible && <span className="inline-flex items-center gap-1.5"><UserRound aria-hidden="true" className="h-4 w-4 shrink-0" />{p.personResponsible}</span>}
      {audienceText(p) && <span className="inline-flex items-center gap-1.5"><MapPin aria-hidden="true" className="h-4 w-4 shrink-0" />{audienceText(p)}</span>}
      {p.showToKabataan === false && <span className="inline-flex items-center gap-1.5"><EyeOff aria-hidden="true" className="h-4 w-4 shrink-0" />Hidden from kabataan</span>}
    </p>
  );
}

// "Showing 1–10 of 24 programs" and page numbers (with … when there are many)
export function Pager({ page, pages, total, size, onPage, noun = 'programs' }) {
  if (!total) return null;
  const from = (page - 1) * size + 1;
  const to = Math.min(total, page * size);
  const nums = pages <= 7 ? Array.from({ length: pages }, (_, i) => i + 1)
    : [...new Set([1, 2, page - 1, page, page + 1, pages - 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const btn = 'inline-flex h-11 min-w-[44px] items-center justify-center rounded-lg border border-border bg-surface px-2 text-sm font-semibold text-fg transition-colors hover:bg-surface2 disabled:opacity-40';
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 px-1 py-2">
      <p className="text-sm text-muted">Showing <b className="text-fg">{from}–{to}</b> of <b className="text-fg">{total}</b> {noun}</p>
      {pages > 1 && (
        <div className="flex items-center gap-1.5">
          <button type="button" className={btn} onClick={() => onPage(page - 1)} disabled={page === 1} aria-label="Previous page"><ChevronLeft aria-hidden="true" className="h-4 w-4" /></button>
          {nums.map((n, i) => (
            <span key={n} className="flex items-center gap-1.5">
              {i > 0 && n - nums[i - 1] > 1 && <span className="px-1 text-muted">…</span>}
              <button type="button" aria-current={n === page ? 'page' : undefined} onClick={() => onPage(n)}
                className={cn(btn, n === page && 'border-primary bg-primary text-primary-fg hover:bg-primary')}>{n}</button>
            </span>
          ))}
          <button type="button" className={btn} onClick={() => onPage(page + 1)} disabled={page === pages} aria-label="Next page"><ChevronRight aria-hidden="true" className="h-4 w-4" /></button>
        </div>
      )}
    </nav>
  );
}
