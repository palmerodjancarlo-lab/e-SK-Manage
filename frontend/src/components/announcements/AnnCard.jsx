// One announcement as a card, shared by the officers' Announcements page and the kabataan's
// Announcements tab: a tile that says what the post is about, badges, title, first lines, "Read more",
// and at the side when it was posted, by whom, and sign-ups. Officers get a "⋮" menu (tools).
// AnnToolbar: search, category and order over the list.
import { Pin, Link2, Calendar, MapPin, CalendarDays, UserPlus, Users, ArrowRight, CheckCircle2, Search, Megaphone, Trophy, Lightbulb, FolderKanban, Briefcase, BellRing, History as HistoryIcon } from 'lucide-react';
import { cn, timeAgo } from '../../lib/utils';
import { statusLabel, stageOf, STATUS_DOT } from '../../lib/programs';
import { Avatar, Input } from '../ui';
import ActionMenu from '../ui/ActionMenu';

const takesSignUps = (a) => !!(a.registration?.open || a.registration?.closesAt || a.registeredCount);
const sourceLabel = (t) => (t === 'meeting' ? 'Event' : t === 'program' ? 'Program' : null);
const fmt = (d) => new Date(d).toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' });
const fmtShort = (d) => new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
const fmtTime = (d) => new Date(d).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
const filterCls = 'min-h-[48px] w-full rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-fg focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 lg:w-52';

// each category keeps one icon, tile colour and chip tint everywhere (the word is always written too)
const CAT_ICON = { General: Megaphone, Sports: Trophy, Suggestion: Lightbulb, Events: CalendarDays, Programs: FolderKanban, Opportunities: Briefcase, Reminder: BellRing, History: HistoryIcon };
const BLUE = 'bg-primary text-white', GOLD = 'bg-gold text-gold-fg', NIGHT = 'bg-sidebar text-white';
const TILE = { General: BLUE, Sports: GOLD, Suggestion: NIGHT, Events: BLUE, Programs: NIGHT, Opportunities: GOLD, Reminder: BLUE, History: NIGHT };
const tileOf = (c) => TILE[c] || BLUE;
const CAT_TINT = {
  General: 'bg-primary/10 text-primary', Sports: 'bg-warning/12 text-warning', Suggestion: 'bg-info/12 text-info',
  Events: 'bg-success/12 text-success', Programs: 'bg-primary/10 text-primary', Opportunities: 'bg-accent/15 text-accent',
  Reminder: 'bg-danger/10 text-danger', History: 'bg-surface2 text-muted',
};

// Announcements carry no photo, so each tile shows what the post is about:
// a post about an event → that event's date (the SK date tile); about a program → the program's stage;
// anything else → its category, with the category's icon large in the corner
function AnnPicture({ a, now, labelOf, className }) {
  const m = a.meta || {};
  if (m.kind === 'meeting' && m.date) {
    const d = new Date(m.date);
    const past = d.getTime() < now - 864e5;
    return (
      <div aria-hidden="true" className={cn('flex flex-col overflow-hidden rounded-xl border border-border bg-surface text-center', className)}>
        <span className={cn('py-0.5 text-xs font-bold uppercase tracking-wider sm:py-1', past ? 'bg-surface2 text-muted' : 'bg-flag-red text-white')}>
          {d.toLocaleDateString('en-PH', { month: 'short' })}
        </span>
        <span className="flex flex-1 flex-col items-center justify-center">
          <span className={cn('font-display text-xl font-bold leading-none tabular-nums sm:text-[2.5rem]', past ? 'text-muted' : 'text-fg')}>{d.getDate()}</span>
          <span className="mt-1.5 hidden text-xs font-semibold text-muted sm:block">{d.toLocaleDateString('en-PH', { weekday: 'long' })}{m.time ? ` · ${m.time}` : ''}</span>
        </span>
      </div>
    );
  }
  const Icon = CAT_ICON[a.category] || Megaphone;
  const program = m.kind === 'program' && m.status;
  return (
    <div aria-hidden="true" className={cn('relative flex flex-col items-center justify-center overflow-hidden rounded-xl p-3 sm:items-start sm:justify-between', program ? NIGHT : tileOf(a.category), className)}>
      <Icon className="absolute -bottom-5 -right-4 hidden h-24 w-24 opacity-[0.14] sm:block" strokeWidth={1.5} />
      <Icon className="relative h-6 w-6" />
      <span className="relative hidden sm:block">
        <span className="block font-display text-[0.95rem] font-extrabold uppercase leading-[1.05] tracking-[-0.01em]">{program ? 'Program' : a.category}</span>
        {program && <span className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-white/80"><span className={cn('h-2 w-2 rounded-full', STATUS_DOT[stageOf(m.status)] || 'bg-white/60')} />{labelOf(m.status)}</span>}
      </span>
    </div>
  );
}

// One announcement: picture, badges, title and first lines; at the side when and by whom, and sign-ups
export function AnnRow({ a, now, summary, onOpen, tools = [], onSignUps, member = false, labelOf = statusLabel }) {
  const src = sourceLabel(a.sourceType);
  // a post about an event: its tile already shows the date (and on wider screens the weekday and time)
  const m = a.meta || {};
  const dated = m.kind === 'meeting' && !!m.date;
  const desk = dated ? m.venue : summary;
  const phone = dated ? [m.time, m.venue].filter(Boolean).join(' · ') : summary;
  const author = `${a.author?.firstName || ''} ${a.author?.lastName || ''}`.trim() || 'SK';
  const signUps = takesSignUps(a) && (
    <span className="tabular-nums">{a.registeredCount || 0} registered{a.registration?.limit ? ` of ${a.registration.limit}` : ''}</span>
  );
  return (
    <li className={cn('relative rounded-2xl border border-border/80 bg-surface p-4 shadow-card transition-colors hover:border-primary/30 sm:p-5', a.isPinned && 'border-l-4 border-l-gold')}>
      <div className="flex gap-3.5 sm:gap-5">
        <AnnPicture a={a} now={now} labelOf={labelOf} className="h-14 w-14 shrink-0 self-start sm:h-[104px] sm:w-[164px]" />

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={cn('rounded-md px-2 py-0.5 text-xs font-bold', CAT_TINT[a.category] || 'bg-surface2 text-muted')}>{a.category}</span>
              {a.isPinned && <span className="inline-flex items-center gap-1 text-xs font-bold text-accent"><Pin aria-hidden="true" className="h-3.5 w-3.5" />Pinned</span>}
              {src && <span className="inline-flex items-center gap-1 text-xs font-semibold text-info"><Link2 aria-hidden="true" className="h-3.5 w-3.5" />From {src.toLowerCase()}</span>}
              {member && a.registered ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-success"><CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />You are registered</span>
                : takesSignUps(a) && <span className={cn('inline-flex items-center gap-1 text-xs font-semibold', a.registrationClosed ? 'text-muted' : 'text-success')}><UserPlus aria-hidden="true" className="h-3.5 w-3.5" />{a.registrationClosed ? (member ? 'Registration closed' : 'Sign-ups closed') : (member ? 'Registration open' : 'Taking sign-ups')}</span>}
            </div>
            <span className="relative z-10 -mr-1 -mt-1"><ActionMenu items={tools} label={`More for ${a.title}`} showLabel={false} size="sm" className="h-11 w-11" /></span>
          </div>

          <div className="md:flex md:items-start md:gap-6">
            <div className="min-w-0 flex-1">
              <h3 className="mt-1 font-display text-base font-bold leading-snug tracking-[-0.01em] text-fg sm:text-lg">
                <button type="button" onClick={onOpen} className="text-left after:absolute after:inset-0 after:rounded-2xl after:content-[''] hover:text-primary focus-visible:outline-none focus-visible:underline">{a.title}</button>
              </h3>
              <p className="mt-0.5 hidden max-w-[68ch] text-sm leading-relaxed text-muted sm:line-clamp-2">{a.content}</p>
              {desk && <p className="mt-1.5 hidden items-center gap-1.5 text-sm font-semibold text-primary sm:flex">{dated ? <MapPin aria-hidden="true" className="h-4 w-4 shrink-0" /> : <Calendar aria-hidden="true" className="h-4 w-4 shrink-0" />}{desk}</p>}
              <span aria-hidden="true" className="mt-2 hidden items-center gap-1 text-sm font-semibold text-primary sm:inline-flex">
                Read more <ArrowRight className="h-4 w-4" />
              </span>
            </div>

            {/* when, by whom and sign-ups, in a column at the side */}
            <dl className="hidden w-52 shrink-0 space-y-2.5 border-l border-border pl-5 text-[0.8125rem] md:block">
              <div className="flex items-start gap-2 text-muted"><dt className="sr-only">Posted</dt><CalendarDays aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-subtle" />
                <dd><span className="text-subtle">Posted </span><time dateTime={a.createdAt} className="font-semibold text-fg">{fmtShort(a.createdAt)}</time><br />{fmtTime(a.createdAt)} · {timeAgo(a.createdAt)}</dd></div>
              <div className="flex items-center gap-2 text-muted"><dt className="sr-only">Posted by</dt>
                <Avatar name={author} src={a.author?.photo} size="sm" className="h-6 w-6 shrink-0 text-xs" /><dd className="min-w-0 truncate font-semibold text-fg">{author}</dd></div>
              {/* officers: who last changed it, and when (the pre-defense panel) */}
              {!member && a.updatedBy?.firstName && a.updatedAt && new Date(a.updatedAt) - new Date(a.createdAt) > 1000 && (
                <div className="text-xs text-subtle"><dt className="sr-only">Last updated</dt><dd>Last updated by {a.updatedBy.firstName} {a.updatedBy.lastName} · {fmtShort(a.updatedAt)}, {fmtTime(a.updatedAt)}</dd></div>
              )}
              {signUps && (
                <div className="flex items-center gap-2 text-muted"><dt className="sr-only">Sign-ups</dt><Users aria-hidden="true" className="h-4 w-4 shrink-0 text-subtle" />
                  <dd>{onSignUps ? <button type="button" onClick={onSignUps} className="relative z-10 -my-2 min-h-[44px] font-semibold text-primary hover:underline">{signUps}</button> : signUps}</dd></div>
              )}
            </dl>
          </div>
        </div>
      </div>

      {/* phones: first lines across the full width, then who and when */}
      <div className="sm:hidden">
        <p className="mt-2 line-clamp-2 text-sm text-muted">{a.content}</p>
        {phone && <p className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold text-primary"><Calendar aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />{phone}</p>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border pt-3 text-[0.8125rem] text-subtle md:hidden">
        <Avatar name={author} src={a.author?.photo} size="sm" className="h-6 w-6 text-xs" />
        <span className="font-semibold text-muted">{author}</span><span aria-hidden="true">·</span>
        <span>posted <time dateTime={a.createdAt} title={fmt(a.createdAt)}>{timeAgo(a.createdAt)}</time></span>
        {signUps && onSignUps && <button type="button" onClick={onSignUps} className="relative z-10 ml-auto inline-flex min-h-[44px] items-center gap-1 font-semibold text-primary"><Users aria-hidden="true" className="h-4 w-4" />{signUps}</button>}
      </div>
    </li>
  );
}

// cats: [[category, count], ...] (only the categories that have posts)
export function AnnToolbar({ q, onQ, cat, onCat, cats, sort, onSort }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-surface p-4 shadow-card sm:p-5 lg:flex-row lg:items-center">
      <div className="min-w-0 lg:flex-1">
        <Input type="search" aria-label="Search announcements" placeholder="Search announcements…" value={q}
          onChange={(e) => onQ(e.target.value)} leftIcon={<Search className="h-4 w-4" />} />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:flex lg:shrink-0">
        <select aria-label="Category" value={cat} onChange={(e) => onCat(e.target.value)} className={filterCls}>
          <option value="All">All categories</option>
          {cats.map(([c, n]) => <option key={c} value={c}>{c} ({n})</option>)}
        </select>
        <select aria-label="Order" value={sort} onChange={(e) => onSort(e.target.value)} className={filterCls}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
      </div>
    </div>
  );
}
