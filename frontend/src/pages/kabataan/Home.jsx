// cspell:words kabataan Tawiran Barangay
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Calendar, ShieldAlert, ShieldCheck, ArrowRight, Gift, Landmark, Zap, Link2, CalendarClock, Clock, MapPin, Star, HandHeart, ClipboardList, Activity, QrCode, Pin, ChevronRight, CalendarCheck, Hourglass } from 'lucide-react';
import api from '../../lib/api';
import { Spinner, Badge, Button, EmptyState, Modal, AnimatedNumber } from '../../components/ui';
import GameAvatar from '../../components/gamify/GameAvatar';
import AnnouncementFeed from '../../components/announcements/AnnouncementFeed';
import DateTile from '../../components/events/DateTile';
import { useAuth } from '../../context/auth-store';
import { hasSubmittedId } from '../../lib/residency';
import { cn } from '../../lib/utils';
import { eventTime, isPastEvent } from '../../lib/events';

// The four things members come here to do — white tiles, SK blue icons
const ACTIONS = [
  { to: '/kabataan/events?scan=1', label: 'Scan to check in', hint: 'Scan the QR at the venue', icon: QrCode, main: true },
]

function ActionTile({ to, label, hint, icon, main = false }) {
  const Icon = icon;
  return (
    <Link to={to}
      className={cn('group flex items-center gap-3 rounded-xl border p-3 shadow-card sm:rounded-2xl sm:p-4 transition-colors duration-150',
        main ? 'col-span-3 border-transparent bg-flag-blue text-white hover:brightness-110'
          : 'flex-col items-start border-border bg-surface p-3 hover:border-primary/40 hover:bg-primary/[0.03] sm:flex-row sm:items-center sm:p-4')}>
      <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full sm:h-11 sm:w-11', main ? 'bg-gold text-gold-fg' : 'bg-primary/10 text-primary')}><Icon aria-hidden="true" className="h-4 w-4 sm:h-5 sm:w-5" /></span>
      <span className="min-w-0 flex-1">
        <span className={cn('block text-sm font-bold sm:truncate', main ? 'text-white' : 'text-fg')}>{label}</span>
        <span className={cn('block text-xs sm:truncate', main ? 'text-white/85' : 'text-muted')}>{hint}</span>
      </span>
      <ChevronRight aria-hidden="true" className={cn('h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5', main ? 'text-white' : 'hidden text-subtle sm:block')} />
    </Link>
  );
}

function NextEvent({ m, userId }) {
  const going = (m.rsvp || []).some((x) => (x.user?._id || x.user || x) === userId && (x.status || 'going') === 'going');
  const venue = m.venue || m.location;
  return (
    <div className="flex gap-3 sm:gap-4">
      <DateTile date={m.date} size="sm" className="sm:hidden" />
      <DateTile date={m.date} className="hidden sm:flex" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-surface2 px-2 py-0.5 text-xs font-semibold text-muted">{m.type}</span>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-accent"><Star aria-hidden="true" className="h-3.5 w-3.5 fill-current" /> +{m.pointsReward ?? 15} pts</span>
          {going && <Badge variant="primary"><CalendarCheck className="h-3 w-3" /> You're going</Badge>}
        </div>
        <h3 className="mt-1.5 text-base font-bold text-fg sm:text-lg">{m.title}</h3>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted sm:text-sm">
          <span className="inline-flex items-center gap-1.5"><Clock aria-hidden="true" className="h-4 w-4 text-subtle" />{eventTime(m)}</span>
          {venue && <span className="inline-flex min-w-0 items-center gap-1.5"><MapPin aria-hidden="true" className="h-4 w-4 shrink-0 text-subtle" /><span className="truncate">{venue}</span></span>}
        </div>
        {m.description && <p className="mt-2 line-clamp-1 text-[13px] text-muted sm:line-clamp-2 sm:text-sm">{m.description}</p>}
        {m.needsVolunteers && <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-primary"><HandHeart aria-hidden="true" className="h-3.5 w-3.5" /> Volunteers needed</p>}
      </div>
    </div>
  );
}

export default function KabHome() {
  const { user } = useAuth();

  const profile = useQuery({ queryKey: ['profile'], queryFn: async () => (await api.get('/auth/profile')).data.user });
  const points = useQuery({ queryKey: ['my-points'], queryFn: async () => (await api.get('/points/my')).data });
  const meetings = useQuery({
    queryKey: ['sk-meetings'],
    queryFn: async () => {
      const list = (await api.get('/meetings')).data.meetings || [];
      const now = Date.now();
      return list.filter((m) => !isPastEvent(m, now)).sort((x, y) => new Date(x.date) - new Date(y.date)).slice(0, 4);
    },
  });

  const p = profile.data;
  // Points for the year and the next recognition level (the SK's award matrix)
  const balance = points.data?.total ?? 0;
  const next = points.data?.next;
  const pct = next ? Math.min(100, Math.round((balance / next.min) * 100)) : 100;
  const events = meetings.data || [];


  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Welcome + points */}
      <section className="overflow-hidden rounded-3xl bg-brand text-white sm:rounded-4xl">
        <div className="grid gap-4 p-4 sm:gap-5 sm:p-8 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:items-center">
          <div className="flex items-center gap-4">
            <Link to="/kabataan/avatar" aria-label="Your avatar and badges" className="hidden shrink-0 sm:inline-flex">
              <GameAvatar name={`${user?.firstName || ''} ${user?.lastName || ''}`} photo={p?.photo || user?.photo} avatar={p?.avatar} size="lg" />
            </Link>
            <div className="min-w-0">
              <h1 className="font-display text-xl font-bold sm:text-3xl">Hi, {user?.firstName || 'Kabataan'}</h1>
              <p className="mt-1 text-[13px] text-white/85 sm:text-sm">
                {events.length ? `${events.length} upcoming SK ${events.length === 1 ? 'event' : 'events'}. Attend to earn points.` : 'No SK event is scheduled yet.'}
              </p>
              {p?.idVerified && (
                <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2 py-0.5 text-[11px] sm:px-2.5 sm:py-1 sm:text-xs font-bold text-white ring-1 ring-white/30">
                  <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" /> Verified resident
                </span>
              )}
            </div>
          </div>

          <div className="min-w-0 rounded-xl bg-gold p-3.5 text-gold-fg sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold sm:text-sm">Your points{points.data?.year ? ` in ${points.data.year}` : ''}</p>
                <p className="mt-0.5 flex items-center gap-1.5">
                  <Star aria-hidden="true" className="h-5 w-5 fill-current sm:h-6 sm:w-6" />
                  <span className="text-3xl font-extrabold leading-none tabular-nums sm:text-4xl">{balance}</span>
                </p>
              </div>
              <Link to="/kabataan/rewards" className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-gold-fg px-3 text-xs font-bold sm:min-h-[40px] sm:px-3.5 sm:text-sm text-gold hover:opacity-90">
                Award level <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </div>
            <div className="mt-2.5 sm:mt-3">
              <p className="mb-1.5 flex items-start gap-1 text-xs font-semibold sm:text-sm">
                <Zap aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{next ? `${points.data?.level ? points.data.levelLabel : 'No award level yet'}: ${next.need} more points to reach ${next.label}` : points.data ? `${points.data.levelLabel}, the highest level` : 'Join events to earn points'}</span>
              </p>
              <div className="h-2 w-full overflow-hidden rounded-full bg-gold-fg/15 sm:h-3" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress to the next recognition level">
                <div className="h-full rounded-full bg-gold-fg" style={{ width: `${pct}%` }} />
              </div>
              <p className="mt-2 hidden text-xs sm:block">Attend SK events to earn points. Your total for the year sets your award level.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Verification call to action (only when it still needs doing) */}
      {p && !p.idVerified && (
        <div className="flex flex-col gap-3 rounded-2xl border border-warning/30 bg-warning/10 p-4 sm:flex-row sm:p-5 sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-warning/15 text-warning sm:h-10 sm:w-10 sm:rounded-xl"><ShieldAlert aria-hidden="true" className="h-4 w-4 sm:h-5 sm:w-5" /></span>
            <div>
              <p className="text-sm font-semibold text-fg sm:text-base">{hasSubmittedId(p) ? 'Verification pending' : 'Verify your residency'}</p>
              <p className="text-[13px] text-muted sm:text-sm">{hasSubmittedId(p) ? 'Your ID is with the SK Chairperson. You’ll get a notification once it’s reviewed.' : 'Upload any valid ID or proof of residency so the SK can confirm you live in the barangay.'}</p>
              {points.data?.held > 0 && (
                <p className="mt-1.5 flex items-start gap-1.5 text-[13px] font-semibold text-fg sm:text-sm">
                  <Hourglass aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warning" /> <span>{points.data.held} points from your check-ins are waiting. They are added once you are verified.</span>
                </p>
              )}
            </div>
          </div>
          {!hasSubmittedId(p) && <Link to="/kabataan/profile?tab=residency" className="self-start sm:self-center"><Button size="sm" className="sm:h-10 sm:px-4 sm:text-sm">Upload ID</Button></Link>}
        </div>
      )}

      {/* Shortcuts */}
      <div className="grid grid-cols-3">
        {ACTIONS.map((a) => <ActionTile key={a.label} {...a} />)}
      </div>

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-5 [&>*]:min-w-0">
        {/* Events */}
        <section className="border-t border-border pt-4 lg:col-span-3">
          <div>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="font-display text-lg font-bold tracking-[-0.02em] text-fg">Next up</h2>
              <Link to="/kabataan/events" className="inline-flex min-h-[32px] items-center gap-1 rounded-md px-1.5 text-sm font-semibold text-primary hover:bg-primary/5">All events <ChevronRight aria-hidden="true" className="h-4 w-4" /></Link>
            </div>
            {meetings.isLoading ? <div className="flex justify-center py-8"><Spinner className="h-6 w-6 text-primary" /></div>
              : events.length === 0 ? <EmptyState icon={Calendar} title="No upcoming events yet" description="New SK events will show up here." />
              : (
                <>
                  <Link to="/kabataan/events" className="-mx-2 block rounded-lg px-2 pb-4 transition-colors hover:bg-surface2/60">
                    <NextEvent m={events[0]} userId={user?._id} />
                  </Link>
                  {events.length > 1 && (
                    <ul className="divide-y divide-border border-t border-border">
                      {events.slice(1).map((m) => (
                        <li key={m._id}>
                          <Link to="/kabataan/events" className="flex items-center gap-3 rounded-lg py-3 transition-colors hover:bg-surface2/60">
                            <DateTile date={m.date} size="sm" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold text-fg">{m.title}</p>
                              <p className="truncate text-xs text-muted">{eventTime(m)}{(m.venue || m.location) ? ` · ${m.venue || m.location}` : ''}</p>
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-accent"><Star aria-hidden="true" className="h-3.5 w-3.5 fill-current" />+{m.pointsReward ?? 15}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
          </div>
        </section>

        {/* Announcements */}
        <section className="border-t border-border pt-4 lg:col-span-2">
          <h2 className="mb-3 font-display text-lg font-bold tracking-[-0.02em] text-fg">Announcements</h2>
          <AnnouncementFeed limit={5} />
        </section>
      </div>

    </div>
  );
}
