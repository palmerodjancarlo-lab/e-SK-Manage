// Meetings & Events list pieces shared by the Head Console and the SK Console.
// SectionBar: the navy bar over a list ("Upcoming events", with a link at the right).
// EventRow: one event: the date tile, what and when and where, and at the side the one action that
// fits the day (QR check-in before, minutes after) plus a "⋮" menu with the other tools.
// RecentRow: a finished event in the "Recent events" list, with whether its minutes are written.
import { Clock, MapPin, Star, Users, HandHeart, CheckCircle2, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';
import { eventTypeClass, eventTime } from '../../lib/events';
import { audienceText } from '../../lib/audience';
import DateTile from './DateTile';
import ActionMenu from '../ui/ActionMenu';

export function SectionBar({ title, count, action, id }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-brand px-4 py-2 text-brand-fg sm:px-5">
      <h2 id={id} className="flex items-baseline gap-2 font-display text-base font-bold">
        {title}{count != null && <span className="text-sm font-semibold tabular-nums text-white/60">{count}</span>}
      </h2>
      {action && (
        <button type="button" onClick={action.onClick}
          className="-mr-2 inline-flex min-h-[44px] items-center gap-1 rounded-md px-2 text-sm font-semibold text-gold transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60">
          {action.label}<ChevronRight aria-hidden="true" className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

// Upcoming / Past / Calendar, underlined like the tabs of a page (not a pill group).
// Phones: the tabs share the width equally, without icons or counts (the section bar shows the count),
// and a tab can give a shorter word (short) so all of them fit.
export function ViewTabs({ value, onChange, tabs }) {
  return (
    <div role="tablist" aria-label="Show" className="flex gap-1 overflow-x-auto border-b border-border [scrollbar-width:none]">
      {tabs.map((t) => {
        const on = value === t.key;
        const Icon = t.icon;
        return (
          <button key={t.key} type="button" role="tab" aria-selected={on} onClick={() => onChange(t.key)}
            className={cn('-mb-px inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 sm:flex-none sm:px-4',
              on ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-fg')}>
            {Icon && <Icon aria-hidden="true" className="hidden h-4 w-4 sm:block" />}
            {t.short ? <><span className="sm:hidden">{t.short}</span><span className="hidden sm:inline">{t.label}</span></> : t.label}
            {t.count != null && <span className={cn('hidden rounded-full px-2 py-px text-xs tabular-nums sm:inline', on ? 'bg-primary/10 text-primary' : 'bg-surface2 text-muted')}>{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

function LiveChip() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-success/10 px-2 py-0.5 text-xs font-semibold text-success">
      <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60 motion-reduce:hidden" /><span className="relative inline-flex h-2 w-2 rounded-full bg-success" /></span>
      Check-in open
    </span>
  );
}

// main: { label, icon, onClick, primary } or null; tools: the ActionMenu items (officers);
// chips: more badges after the type; footer: what goes under the event (the kabataan's RSVP and volunteering)
export function EventRow({ m, past, live, main, tools = [], chips, footer }) {
  const venue = [m.venue || m.location, m.municipality].filter(Boolean).join(', ');
  const checked = (m.checkedIn || []).length;
  const Main = main?.icon;
  const hasSide = !!main || tools.some((t) => t && !t.hidden);
  const side = hasSide && (
    <div className="flex shrink-0 items-center gap-2">
      {main && (
        <button type="button" onClick={main.onClick}
          className={cn('inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
            main.primary ? 'bg-primary text-primary-fg hover:brightness-110' : 'border border-border bg-surface text-fg hover:border-primary/40 hover:text-primary')}>
          {Main && <Main aria-hidden="true" className="h-4 w-4" />}{main.label}
        </button>
      )}
      <ActionMenu items={tools} label={`More for ${m.title}`} showLabel={false} size="sm" className="h-11 w-11" />
    </div>
  );
  return (
    <li className="rounded-2xl border border-border/80 bg-surface p-4 shadow-card transition-colors hover:border-primary/30 sm:p-5">
      <div className="flex gap-4">
        <DateTile date={m.date} past={past} />
        <div className="min-w-0 flex-1 md:flex md:items-start md:justify-between md:gap-6">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn('rounded-md px-2 py-0.5 text-xs font-semibold', eventTypeClass(m.type))}>{m.type}</span>
              {live && <LiveChip />}
              {past && <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted"><CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />Done</span>}
              {chips}
            </div>
            <h3 className="mt-1.5 font-display text-base font-bold leading-snug text-fg sm:text-[1.0625rem]">{m.title}</h3>
            <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
              <span className="inline-flex items-center gap-1.5"><Clock aria-hidden="true" className="h-4 w-4 shrink-0 text-subtle" />{eventTime(m)}</span>
              {venue && <span className="inline-flex min-w-0 items-start gap-1.5"><MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-subtle" /><span className="min-w-0 break-words sm:truncate">{venue}</span></span>}
            </p>
            {m.description && <p className="mt-1.5 line-clamp-2 max-w-[68ch] text-sm text-muted">{m.description}</p>}
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[0.8125rem] text-subtle">
              <span className="inline-flex items-center gap-1"><Star aria-hidden="true" className="h-3.5 w-3.5 text-accent" />{m.pointsReward ?? 15} points</span>
              {checked > 0 && <span className="inline-flex items-center gap-1"><Users aria-hidden="true" className="h-3.5 w-3.5" />{checked} checked in</span>}
              {audienceText(m) && <span className="inline-flex items-center gap-1 font-semibold text-primary"><MapPin aria-hidden="true" className="h-3.5 w-3.5" />{audienceText(m)}</span>}
              {m.needsVolunteers && <span className="inline-flex items-center gap-1 font-semibold text-accent"><HandHeart aria-hidden="true" className="h-3.5 w-3.5" />{(m.volunteers || []).length}{m.volunteerSlots ? ` / ${m.volunteerSlots}` : ''} volunteers</span>}
            </p>
          </div>
          {hasSide && <div className="hidden md:flex">{side}</div>}
        </div>
      </div>
      {hasSide && <div className="mt-3 flex justify-end border-t border-border pt-3 md:hidden">{side}</div>}
      {footer && <div className="mt-3 border-t border-border pt-3 sm:ml-20">{footer}</div>}
    </li>
  );
}

// a finished event, smaller. note: a word on it (e.g. whether minutes are written, or "You checked in");
// action: { label, icon, onClick } or null
export function RecentRow({ m, note, action }) {
  const Icon = action?.icon;
  return (
    <li className="flex items-center gap-3.5 px-4 py-3.5 sm:px-5">
      <DateTile date={m.date} past size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-fg">{m.title}</p>
        <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[0.8125rem] text-subtle">
          <span>{m.type}</span>
          <span className="tabular-nums">{(m.checkedIn || []).length} checked in</span>
          {note}
        </p>
      </div>
      {action && (
        <button type="button" onClick={action.onClick}
          className="inline-flex h-11 min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          {Icon && <Icon aria-hidden="true" className="h-4 w-4" />}<span className="hidden sm:inline">{action.label}</span><span className="sr-only sm:hidden">{action.label} for {m.title}</span>
        </button>
      )}
    </li>
  );
}

// whether a finished meeting's minutes are written (other events have none to write)
export function MinutesNote({ m }) {
  if (m.type !== 'Meeting') return null;
  return m.minutes?.text ? <span className="text-success">Minutes written</span> : <span className="text-warning">No minutes yet</span>;
}
