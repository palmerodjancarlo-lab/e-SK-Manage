// cspell:words kabataan Tawiran Barangay Marinduque
// The KK member's Home, from the references the team picked on 2026-11-30 (concepts only, in the SK's
// own colours): a bento grid of tiles (A2), a royal-blue welcome card with the year's points in big
// figures and a medal drawn for the member's award level (B1), and the next SK event as a card with a
// cover and a date badge, answered right on it (C1). Then the award levels, the events after it, how the
// points were earned, the latest news and the member's pages.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ShieldAlert, ShieldCheck, Star, QrCode, ChevronRight, Hourglass, Clock, MapPin, Users, CalendarCheck, HelpCircle, XCircle, HandHeart, MessageSquareText, Check, ArrowUpRight, Trophy } from 'lucide-react';
import api from '../../lib/api';
import { Button } from '../../components/ui';
import GameAvatar from '../../components/gamify/GameAvatar';
import AnnouncementFeed from '../../components/announcements/AnnouncementFeed';
import DateTile from '../../components/events/DateTile';
import FeedbackModal from '../../components/events/FeedbackModal';
import { useAuth } from '../../context/auth-store';
import { hasSubmittedId } from '../../lib/residency';
import { eventTime, eventTypeClass } from '../../lib/events';
import { useMemberMeetings, answerOf, isMine } from '../../lib/memberEvents';
import { greeting } from '../../components/dashboard/format';
import { useMatrix } from '../../lib/awards';
import { cn } from '../../lib/utils';

// the SK's award levels (backend/config/awardMatrix.js), lowest first, with the colour of each medal
const LEVELS = [
  { key: 'bronze', name: 'Bronze', min: 30, face: '#C98A55', edge: '#8A5427' },
  { key: 'silver', name: 'Silver', min: 50, face: '#D9DEE7', edge: '#8E99AB' },
  { key: 'gold', name: 'Gold', min: 75, face: '#FCD116', edge: '#B98A00' },
  { key: 'platinum', name: 'Platinum', min: 100, face: '#EEF3FB', edge: '#8FA3C8' },
];
const NONE = { face: '#AFC0E6', edge: '#6F86BE' };
const levelOf = (key) => LEVELS.find((l) => l.key === key) || null;

// A tile of the bento grid: title and link on top, then its content
function Tile({ title, to, label, className, children, id }) {
  return (
    <section aria-labelledby={id} className={cn('flex min-w-0 flex-col rounded-2xl border border-border bg-surface p-5 shadow-card', className)}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id={id} className="font-display text-base font-bold text-fg">{title}</h2>
        {to && <Link to={to} className="inline-flex min-h-[36px] shrink-0 items-center gap-0.5 text-sm font-semibold text-primary hover:underline">{label}<ChevronRight aria-hidden="true" className="h-4 w-4" /></Link>}
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
}

// The medal for the member's level, hanging from a ribbon in the flag's red and white
function Medal({ level, className }) {
  const c = levelOf(level) || NONE;
  return (
    <svg viewBox="0 0 200 230" className={className} aria-hidden="true">
      <circle cx="100" cy="150" r="98" fill="#fff" opacity=".06" />
      <circle cx="100" cy="150" r="74" fill="#fff" opacity=".06" />
      <path d="M58 0h40l22 96-32 6z" fill="#CE1126" />
      <path d="M58 0h12l26 99-8 3z" fill="#000" opacity=".12" />
      <path d="M102 0h40l-30 102-30-6z" fill="#F4F6FB" />
      <path d="M130 0h12l-30 102-8-2z" fill="#000" opacity=".1" />
      <ellipse cx="104" cy="226" rx="60" ry="6" fill="#000" opacity=".18" />
      <circle cx="100" cy="152" r="62" fill={c.edge} />
      <circle cx="100" cy="148" r="60" fill={c.face} />
      <circle cx="100" cy="148" r="45" fill="none" stroke={c.edge} strokeWidth="4" opacity=".55" />
      <path d="M100 116l9.4 19 21 3-15.2 14.8 3.6 20.9L100 164l-18.8 9.7 3.6-20.9L69.6 138l21-3z" fill={c.edge} />
      <path d="M58 118a60 60 0 0 1 52-30" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" opacity=".45" />
    </svg>
  );
}

// The cover of an event card: the island's hills under the sun (no photo of people is ever used)
function EventCover({ seed = 0, className }) {
  const sx = 70 + (seed % 5) * 60;
  return (
    <svg viewBox="0 0 400 170" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="kk-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1D5BD6" /><stop offset="1" stopColor="#8FB7FF" /></linearGradient>
      </defs>
      <rect width="400" height="170" fill="url(#kk-sky)" />
      <circle cx={sx} cy="62" r="26" fill="#FCD116" />
      <circle cx={sx} cy="62" r="40" fill="#FCD116" opacity=".18" />
      <path d="M0 112 C60 82 120 92 170 104 S290 74 400 96 V170 H0Z" fill="#7FB98A" />
      <path d="M0 132 C80 106 150 120 220 128 S340 108 400 120 V170 H0Z" fill="#4E9A5E" />
      <path d="M0 150 C90 134 180 146 250 150 S350 140 400 146 V170 H0Z" fill="#2F7444" />
    </svg>
  );
}

const RSVP = [
  { key: 'going', label: "I'm going", icon: CalendarCheck },
  { key: 'maybe', label: 'Maybe', icon: HelpCircle },
  { key: 'notgoing', label: "Can't go", icon: XCircle },
];

// The next event as a card: cover with the date badge, what and where, who is going, and the answer
function NextEvent({ m, userId, onFeedback }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['sk-meetings-all'] });
  const rsvp = useMutation({
    mutationFn: (status) => api.put(`/meetings/${m._id}/rsvp`, { status }),
    onSuccess: (r) => { toast.success(r.data.message || 'Updated.'); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });
  const vol = useMutation({
    mutationFn: () => api.put(`/meetings/${m._id}/volunteer`),
    onSuccess: (r) => { toast.success(r.data.message || 'Updated.'); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });
  const d = new Date(m.date);
  const answer = answerOf(m, userId);
  const checkedIn = isMine(m.checkedIn, userId);
  const going = (m.rsvp || []).filter((x) => x.status === 'going').length;
  const volunteering = isMine(m.volunteers, userId);
  const full = m.volunteerSlots > 0 && (m.volunteers || []).length >= m.volunteerSlots && !volunteering;
  const venue = [m.venue || m.location, m.municipality].filter(Boolean).join(', ');
  return (
    <article className="flex h-full flex-col">
      <div className="relative -mx-5 -mt-5 mb-4 h-40 overflow-hidden rounded-t-2xl sm:h-44">
        <EventCover seed={d.getDate()} className="h-full w-full" />
        <Link to="/kabataan/events" className="absolute bottom-3 right-3 inline-flex min-h-[36px] items-center gap-0.5 rounded-full bg-white/95 px-3 text-xs font-bold text-[#0F1424] shadow hover:bg-white">All events<ChevronRight aria-hidden="true" className="h-3.5 w-3.5" /></Link>
        <span className="absolute left-4 top-4 flex w-14 flex-col overflow-hidden rounded-xl bg-white text-center shadow-md">
          <span className="bg-flag-red py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">{d.toLocaleDateString('en-PH', { month: 'short' })}</span>
          <span className="py-1 font-display text-2xl font-bold leading-none text-[#0F1424]">{d.getDate()}</span>
        </span>
        {checkedIn && <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-success shadow"><Check aria-hidden="true" className="h-3.5 w-3.5" />Checked in</span>}
      </div>
      <p className="text-xs font-semibold text-muted">Your next event</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <span className={cn('rounded-md px-2 py-0.5 text-xs font-semibold', eventTypeClass(m.type))}>{m.type}</span>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent"><Star aria-hidden="true" className="h-3.5 w-3.5 fill-gold text-gold" />+{m.pointsReward ?? 15} points</span>
      </div>
      <h3 className="mt-2 font-display text-lg font-bold leading-snug text-fg">{m.title}</h3>
      {m.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{m.description}</p>}
      <p className="mt-3 flex items-center gap-2 text-sm text-fg"><Clock aria-hidden="true" className="h-4 w-4 shrink-0 text-subtle" />{d.toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric' })}, {eventTime(m)}</p>
      {venue && <p className="mt-1.5 flex items-start gap-2 text-sm text-fg"><MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-subtle" /><span className="min-w-0 break-words">{venue}</span></p>}
      <p className="mt-1.5 flex items-center gap-2 text-sm text-muted"><Users aria-hidden="true" className="h-4 w-4 shrink-0 text-subtle" />{going ? `${going} going` : 'Be the first to say you’re going'}</p>

      <div className="mt-auto pt-4">
        {m.needsVolunteers && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-surface2/70 px-3 py-2">
            <span className="min-w-0 text-xs"><b className="flex items-center gap-1 text-primary"><HandHeart aria-hidden="true" className="h-3.5 w-3.5" />Volunteers needed</b><span className="block truncate text-muted">{m.volunteerRole || `${(m.volunteers || []).length}${m.volunteerSlots ? ` of ${m.volunteerSlots}` : ''} signed up`}</span></span>
            <Button size="sm" variant={volunteering ? 'ghost' : 'outline'} loading={vol.isPending} disabled={full} onClick={() => vol.mutate()}>{volunteering ? 'Volunteering' : full ? 'Full' : 'Volunteer'}</Button>
          </div>
        )}
        {m._started ? (
          <Button variant="outline" className="h-11 w-full" onClick={() => onFeedback(m)}><MessageSquareText className="h-4 w-4" /> Give feedback</Button>
        ) : (
          <div className="border-t border-border pt-3">
            <p className="mb-2 text-xs font-semibold text-muted">Will you attend?</p>
            <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Will you attend?">
              {RSVP.map(({ key, label, icon }) => { const Icon = icon; return (
                <button key={key} type="button" aria-pressed={answer === key} disabled={rsvp.isPending}
                  onClick={() => rsvp.mutate(key)}
                  className={cn('inline-flex h-11 items-center justify-center gap-1 rounded-lg px-1 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                    answer === key ? 'bg-primary text-primary-fg' : 'border border-border text-fg hover:border-primary/40 hover:text-primary')}>
                  <Icon aria-hidden="true" className="hidden h-4 w-4 shrink-0 sm:block xl:hidden 2xl:block" />{label}
                </button>
              ); })}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

export default function KabHome() {
  const { user } = useAuth();
  const [now] = useState(() => Date.now());
  const [feedbackFor, setFeedbackFor] = useState(null);

  const profile = useQuery({ queryKey: ['profile'], queryFn: async () => (await api.get('/auth/profile')).data.user });
  const points = useQuery({ queryKey: ['my-points'], queryFn: async () => (await api.get('/points/my')).data });
  const meetings = useMemberMeetings();

  const p = profile.data;
  const pts = points.data;
  const total = pts?.total ?? 0;
  const next = pts?.next;
  const level = levelOf(pts?.level);
  const upcoming = (meetings.data || []).filter((m) => !m._past);
  const first = upcoming[0];
  const later = upcoming.slice(1, 4);
  const goingTo = upcoming.filter((m) => answerOf(m, user?._id) === 'going').length;
  const name = `${user?.firstName || ''} ${user?.lastName || ''}`.trim();
  const today = new Date(now).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric' });
  const earned = pts?.byCriterion || [];
  const most = Math.max(1, ...earned.map((x) => x.total));
  const toNext = next ? Math.min(100, Math.round((total / next.min) * 100)) : 100;
  const matrix = useMatrix();
  const recognition = (key) => (matrix.data?.levels || []).find((l) => l.key === key)?.recognition;
  const track = Math.min(100, (total / LEVELS[LEVELS.length - 1].min) * 100);

  return (
    <div className="space-y-4">
      {/* verifying residency, only while it still needs doing */}
      {p && !p.idVerified && (
        <div className="flex flex-col gap-3 rounded-2xl border border-warning/30 bg-warning/10 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-start gap-3">
            <ShieldAlert aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
            <div>
              <p className="font-semibold text-fg">{hasSubmittedId(p) ? 'Verification pending' : 'Verify your residency'}</p>
              <p className="text-sm text-muted">{hasSubmittedId(p) ? 'Your ID is with the SK Chairperson. You’ll get a notification once it’s reviewed.' : 'Upload any valid ID or proof of residency so the SK can confirm you live in the barangay.'}</p>
              {pts?.held > 0 && <p className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold text-fg"><Hourglass aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warning" /><span>{pts.held} points from your check-ins are waiting. They are added once you are verified.</span></p>}
            </div>
          </div>
          {!hasSubmittedId(p) && <Link to="/kabataan/profile?tab=residency" className="self-start sm:self-center"><Button className="h-11">Upload ID</Button></Link>}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
        {/* welcome: the year's points in big figures, and the medal of the member's level */}
        <section aria-labelledby="home-hello" className="relative overflow-hidden rounded-2xl bg-flag-blue p-5 text-white shadow-card sm:p-7 md:col-span-2 xl:col-span-4">
          <Medal level={pts?.level} className="pointer-events-none absolute -bottom-8 right-0 hidden h-[300px] w-auto md:block xl:right-4" />
          <div className="relative md:max-w-[60%]">
            <div className="flex items-center gap-4">
              <Link to="/kabataan/avatar" aria-label="Your avatar and badges" className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
                <GameAvatar name={name} photo={p?.photo || user?.photo} avatar={p?.avatar} size="lg" className="ring-0" />
              </Link>
              <div className="min-w-0">
                <h1 id="home-hello" className="text-balance font-display text-2xl font-bold leading-tight sm:text-[1.75rem]">{greeting(new Date(now).getHours())}, {user?.firstName || 'Kabataan'}</h1>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-white/80">
                  <span>{today}</span>
                  {p?.idVerified && <span className="inline-flex items-center gap-1"><ShieldCheck aria-hidden="true" className="h-4 w-4" />Verified resident</span>}
                </p>
              </div>
            </div>

            <dl className="mt-7 flex flex-wrap gap-y-3 divide-x divide-white/20">
              <div className="pr-4 sm:pr-6">
                <dt className="text-sm text-white/75">Points in {pts?.year || new Date(now).getFullYear()}</dt>
                <dd className="mt-1 font-display text-2xl font-bold tabular-nums md:text-3xl 2xl:text-4xl">{points.isLoading ? '…' : total}</dd>
              </div>
              {/* the points still in hand: earned in all years, less what was spent on rewards (the team, 2026-11-30) */}
              <div className="px-4 sm:px-6">
                <dt className="text-sm text-white/75">Points left</dt>
                <dd className="mt-1 flex items-center gap-1.5 font-display text-2xl font-bold tabular-nums md:text-3xl 2xl:text-4xl"><Star aria-hidden="true" className="h-5 w-5 fill-gold text-gold md:h-6 md:w-6" />{points.isLoading ? '…' : (pts?.redeemable ?? 0)}</dd>
              </div>
              <div className="pl-4 sm:pl-6">
                <dt className="text-sm text-white/75">Award level</dt>
                <dd className="mt-1 font-display text-2xl font-bold md:text-3xl 2xl:text-4xl">{level ? level.name : 'None'}</dd>
              </div>
            </dl>
            {next && (
              <>
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-valuenow={toNext} aria-valuemin={0} aria-valuemax={100} aria-label={`Progress to ${next.label}`}>
                  <div className="h-full rounded-full bg-gold" style={{ width: `${toNext}%` }} />
                </div>
                <p className="mt-1.5 text-xs text-white/75">{next.need} more {next.need === 1 ? 'point' : 'points'} this year to reach {next.label}</p>
              </>
            )}
            <p className="mt-2 text-xs text-white/75">Points left are what you can still spend on rewards. Spending them never lowers your points for the year.</p>

            <div className="mt-6 flex flex-wrap gap-2">
              <Link to="/kabataan/events?scan=1" className="inline-flex h-11 items-center gap-2 rounded-xl bg-gold px-4 text-sm font-bold text-gold-fg transition hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                <QrCode aria-hidden="true" className="h-4 w-4" /> Scan to check in
              </Link>
              <Link to="/kabataan/rewards" className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-white/15 px-4 text-sm font-semibold text-white transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                Points &amp; rewards <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>

        {/* the next SK event */}
        <section aria-label="Your next event" className="flex min-w-0 flex-col rounded-2xl border border-border bg-surface p-5 shadow-card md:row-span-2 xl:col-span-2">
          {meetings.isLoading ? <div className="h-72 animate-pulse rounded-xl bg-surface2" /> : first ? (
            <NextEvent m={first} userId={user?._id} onFeedback={setFeedbackFor} />
          ) : (
            <div className="flex h-full flex-col">
              <div className="relative -mx-5 -mt-5 mb-4 h-40 overflow-hidden rounded-t-2xl"><EventCover className="h-full w-full" /></div>
              <p className="text-xs font-semibold text-muted">Your next event</p>
              <p className="mt-1 font-display text-lg font-bold text-fg">No upcoming events yet</p>
              <p className="mt-1 text-sm text-muted">New SK events show up here, and you can answer “Will you attend?” right on this card.</p>
              <Link to="/kabataan/events" className="mt-auto inline-flex min-h-[44px] items-center gap-1 pt-4 text-sm font-semibold text-primary hover:underline">See past events<ChevronRight aria-hidden="true" className="h-4 w-4" /></Link>
            </div>
          )}
        </section>

        {/* the four award levels, with the member's place on them */}
        <Tile id="home-levels" title="Award levels" to="/kabataan/rewards" label="Details" className="xl:col-span-2">
          <div className="relative">
          {/* the line from Bronze to Platinum, filled to the member's points */}
          <div aria-hidden="true" className="absolute left-[12.5%] right-[12.5%] top-6 h-1 -translate-y-1/2 rounded-full bg-surface2">
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(0, Math.min(100, ((total - LEVELS[0].min) / (LEVELS[3].min - LEVELS[0].min)) * 100))}%` }} />
          </div>
          <ol className="relative grid grid-cols-4 gap-2" aria-label={`${total} points of ${LEVELS[3].min} for Platinum (${Math.round(track)}%)`}>
            {LEVELS.map((l) => {
              const reached = total >= l.min;
              const current = pts?.level === l.key;
              return (
                <li key={l.key} className="flex flex-col items-center text-center">
                  <span className={cn('flex h-12 w-12 items-center justify-center rounded-full border-4 bg-surface', current && 'ring-2 ring-primary ring-offset-2 ring-offset-surface')}
                    style={{ background: reached ? l.face : undefined, borderColor: reached ? l.edge : 'rgb(var(--border))' }}>
                    <Star aria-hidden="true" className="h-5 w-5" style={{ color: reached ? l.edge : 'rgb(var(--subtle))', fill: reached ? l.edge : 'none' }} />
                  </span>
                  <span className={cn('mt-1.5 text-xs font-bold', reached ? 'text-fg' : 'text-subtle')}>{l.name}</span>
                  <span className="text-[11px] tabular-nums text-subtle">{l.min} pts</span>
                </li>
              );
            })}
          </ol>
          </div>
          <div className="mt-4 rounded-xl bg-surface2/70 p-3 text-sm">
            {next ? (
              <><p className="text-fg"><b>{next.need} more points</b> to reach {next.label}.</p>
                {recognition(next.key) && <p className="mt-0.5 text-muted">{next.label.replace(' KK Member', '')} members receive: {recognition(next.key)}.</p>}</>
            ) : pts?.level ? (
              <><p className="text-fg"><b>You reached the highest level</b> this year.</p>{recognition(pts.level) && <p className="mt-0.5 text-muted">You receive: {recognition(pts.level)}.</p>}</>
            ) : <p className="text-muted">Check in at SK events to earn points.</p>}
          </div>
          {pts?.level && !pts.qualified && <p className="mt-auto flex items-start gap-1.5 pt-3 text-xs text-muted"><ShieldAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />Attend a KK Assembly this year to qualify for your award.</p>}
        </Tile>

        {/* the events after the next one */}
        <Tile id="home-later" title="Also coming up" to="/kabataan/events" label="Calendar" className="xl:col-span-2">
          {later.length === 0 ? <p className="text-sm text-muted">{first ? 'Nothing else scheduled yet.' : 'No events scheduled yet.'}</p> : (
            <ul className="-my-1 divide-y divide-border">
              {later.map((m) => (
                <li key={m._id}>
                  <Link to="/kabataan/events" className="group flex items-center gap-3 py-2">
                    <DateTile date={m.date} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-fg group-hover:text-primary">{m.title}</span>
                      <span className="block truncate text-xs text-muted">{eventTime(m)}{(m.venue || m.location) ? ` · ${m.venue || m.location}` : ''}</span>
                    </span>
                    {answerOf(m, user?._id) === 'going' && <span className="shrink-0 rounded-md bg-primary/10 px-1.5 py-0.5 text-[11px] font-bold text-primary">Going</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {goingTo > 0 && <p className="mt-auto pt-3 text-xs text-subtle">You said you’re going to {goingTo} {goingTo === 1 ? 'event' : 'events'}.</p>}
        </Tile>

        {/* the latest news */}
        <Tile id="home-news" title="Announcements" to="/kabataan/events?tab=news" label="View all" className="md:col-span-2 xl:col-span-4">
          <div className="-my-3"><AnnouncementFeed compact={3} /></div>
        </Tile>

        {/* how this year's points were earned */}
        <Tile id="home-earned" title="How you earned your points" to="/kabataan/rewards" label="History" className="md:col-span-2 xl:col-span-2">
          {earned.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-4 text-center">
              <Trophy aria-hidden="true" className="h-7 w-7 text-subtle" />
              <p className="mt-2 text-sm text-muted">Check in at SK events and your points show up here, by what you did.</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {earned.map((x) => (
                <li key={x.criterion || x.label}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate text-fg">{x.label}<span className="text-subtle"> · {x.count}×</span></span>
                    <span className="shrink-0 font-bold tabular-nums text-fg">{x.total}</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface2"><div className="h-full rounded-full bg-primary" style={{ width: `${(x.total / most) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
          {pts && (
            <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-4">
              <span className="min-w-0 text-sm text-muted">Points left to spend<b className="mt-0.5 flex items-center gap-1 font-display text-2xl font-bold tabular-nums text-fg"><Star aria-hidden="true" className="h-5 w-5 fill-gold text-gold" />{pts.redeemable ?? 0}</b></span>
              <Link to="/kabataan/rewards" className="inline-flex h-10 shrink-0 items-center rounded-lg border border-border px-3 text-sm font-semibold text-fg hover:border-primary/40 hover:text-primary">See rewards</Link>
            </div>
          )}
        </Tile>

        {/* the member's pages */}
        <nav aria-label="Your pages" className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-surface shadow-card sm:grid-cols-3 md:col-span-2 xl:col-span-6 xl:grid-cols-6">
          {[['Programs', '/kabataan/programs'], ['Budget', '/kabataan/budget'], ['Events', '/kabataan/events'], ['Points & rewards', '/kabataan/rewards'], ['My avatar', '/kabataan/avatar'], ['Our SK officials', '/kabataan/sk']].map(([label, to]) => (
            <Link key={to} to={to} className="group flex min-h-[56px] items-center justify-between gap-2 border-b border-r border-border px-4 text-sm font-semibold text-fg transition-colors hover:bg-surface2/60 hover:text-primary xl:border-b-0 [&:nth-child(6)]:border-r-0">
              {label}<ArrowUpRight aria-hidden="true" className="h-4 w-4 text-subtle group-hover:text-primary" />
            </Link>
          ))}
        </nav>
      </div>

      <FeedbackModal meetingId={feedbackFor?._id} meetingTitle={feedbackFor?.title} startsAt={feedbackFor?.date}
        open={!!feedbackFor} onClose={() => setFeedbackFor(null)} />
    </div>
  );
}
