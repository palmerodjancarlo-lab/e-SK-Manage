// src/pages/kabataan/Rewards.jsx — the member's points for the year, and the rewards they can redeem.
// Points follow the SK's award matrix: the year's total — plus attending at least one KK Assembly —
// decides the recognition level. Members can also spend points on rewards from the SK's catalog;
// spending never lowers the yearly total or the level.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Star, Trophy, TrendingUp, Crown, History as HistoryIcon, CalendarCheck, CalendarX, Hourglass, ListChecks, BookOpen, Check, Gift, Award } from 'lucide-react';
import RewardShop from '../../components/rewards/RewardShop';
import api from '../../lib/api';
import HeldPointsNote from '../../components/points/HeldPointsNote';
import { CriteriaTable, LevelsTable, LevelBadge, AssemblyRule } from '../../components/points/MatrixTables';
import { Card, CardContent, Spinner, EmptyState, PageHeader, AnimatedNumber } from '../../components/ui';
import GameAvatar from '../../components/gamify/GameAvatar';
import BadgesGrid from '../../components/gamify/BadgesGrid';
import { useAuth } from '../../context/auth-store';
import { useMatrix, criterionLabel } from '../../lib/awards';
import { cn } from '../../lib/utils';

const fmt = (d) => new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });

const TABS = [
  { k: 'scorecard', label: 'My scorecard', short: 'Scorecard', icon: ListChecks },
  { k: 'rewards', label: 'Rewards', short: 'Rewards', icon: Gift },
  { k: 'rules', label: 'How to earn', short: 'Rules', icon: BookOpen },
  { k: 'leaderboard', label: 'Leaderboard', short: 'Ranks', icon: Trophy },
  { k: 'badges', label: 'Badges', short: 'Badges', icon: Award },
];
const OLD_TABS = { history: 'rewards' }; // reward notifications link to ?tab=history

function Center() { return <div className="flex justify-center py-12" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div>; }

function HeroStat({ icon, label, value, tone }) {
  const Icon = icon;
  return (
    <div className="rounded-xl border border-border bg-surface2/50 p-3">
      <p className="flex items-center gap-1.5 text-xs text-muted"><Icon aria-hidden="true" className="h-3.5 w-3.5 text-primary" />{label}</p>
      <p className={cn('mt-0.5 text-xl font-extrabold tabular-nums text-fg', tone)}>{value}</p>
    </div>
  );
}

// Podium place: medal colour + the number, never colour alone
const PLACE = {
  1: { ring: 'border-primary/40 bg-surface shadow-card', medal: 'bg-gold text-gold-fg', lift: 'sm:-translate-y-3' },
  2: { ring: 'border-border bg-surface', medal: 'bg-slate-300 text-slate-900', lift: '' },
  3: { ring: 'border-border bg-surface', medal: 'bg-orange-300 text-orange-950', lift: '' },
};

export default function KabRewards() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [tab, setTab] = useState(() => {
    const t = OLD_TABS[params.get('tab')] || params.get('tab');
    return TABS.some((x) => x.k === t) ? t : 'scorecard';
  });

  const matrixQ = useMatrix();
  const points = useQuery({ queryKey: ['my-points'], queryFn: async () => (await api.get('/points/my')).data });
  const year = points.data?.year;
  const board = useQuery({ queryKey: ['leaderboard'], queryFn: async () => (await api.get('/points/leaderboard')).data.leaderboard });
  const profile = useQuery({ queryKey: ['profile'], queryFn: async () => (await api.get('/auth/profile')).data.user });
  const historyQ = useQuery({
    queryKey: ['points-history', year],
    enabled: !!year,
    queryFn: async () => (await api.get('/points/history', { params: { year } })).data.history || [],
  });

  const p = profile.data;
  const me = points.data;
  const total = me?.total ?? 0;
  const list = board.data || [];
  const history = (historyQ.data || []).filter((h) => h.type !== 'redeemed');
  const now = new Date();
  const thisMonth = history
    .filter((h) => h.type !== 'held' && (() => { const d = new Date(h.createdAt); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); })())
    .reduce((s, h) => s + (h.pointsEarned || 0), 0);

  const myRank = list.findIndex((u) => u._id === user?._id);
  const next = me?.next;
  const prevMin = (matrixQ.data?.levels || []).find((l) => l.key === me?.level)?.min || 0;
  const progress = next ? Math.max(0, Math.min(100, Math.round(((total - prevMin) / (next.min - prevMin)) * 100))) : 100;

  const fullName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || 'Kabataan';
  const podium = list.length >= 3 ? [{ u: list[1], place: 2 }, { u: list[0], place: 1 }, { u: list[2], place: 3 }] : null;
  const rows = list.length >= 3 ? list.slice(3) : list;
  const rowStart = list.length >= 3 ? 4 : 1;

  return (
    <div className="space-y-6">
      <PageHeader className="mb-0" title="Points & Rewards"
        description={`Join SK activities to earn points. Your total for ${year || 'the year'} decides your recognition, and you can redeem points for rewards.`} />

      {/* You — level + stats */}
      <Card>
        <CardContent className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:items-center">
          <div className="flex items-center gap-4">
            <GameAvatar name={fullName} photo={p?.photo} avatar={p?.avatar} size="xl" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xl font-bold text-fg">{fullName}</p>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                <LevelBadge level={me?.level} label={me?.levelLabel} />
                <span className="text-muted">{next ? `${next.need} more point${next.need === 1 ? '' : 's'} to ${next.label}` : 'Highest level reached'}</span>
              </p>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}
                aria-label={next ? `Progress to ${next.label}` : 'Highest level reached'}>
                <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            <HeroStat icon={Star} label={`Points in ${year || '—'}`} value={<AnimatedNumber value={total} />} />
            {/* the points still in hand to spend on rewards; spending never lowers the year's points */}
            <HeroStat icon={Gift} label="Points left" value={<AnimatedNumber value={me?.redeemable ?? 0} />} />
            <HeroStat icon={Trophy} label="Your rank" value={myRank >= 0 ? `#${myRank + 1}` : '—'} />
            <HeroStat icon={me?.attendedAssembly ? CalendarCheck : CalendarX} label="KK Assembly" value={me?.attendedAssembly ? 'Attended' : 'Not yet'} tone={cn('text-base', !me?.attendedAssembly && 'text-warning')} />
            <div className="col-span-2 sm:col-span-1"><HeroStat icon={TrendingUp} label="This month" value={`+${thisMonth}`} /></div>
          </div>
        </CardContent>
      </Card>

      {me && !me.attendedAssembly && (
        <p className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm">
          <CalendarX aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <span className="min-w-0 flex-1">
            <span className="font-semibold text-fg">{me.level ? `You have the points for ${me.levelLabel}, but you haven’t attended a KK Assembly yet` : 'Attend a KK Assembly to qualify for recognition'}</span>
            <span className="block text-muted">At least one KK Assembly in {year} is required for any recognition, whatever your points. <Link to="/kabataan/events" className="font-semibold text-primary hover:underline">See upcoming events</Link></span>
          </span>
        </p>
      )}

      <HeldPointsNote held={me?.held} />

      <div className="flex max-w-full gap-1 overflow-x-auto rounded-full bg-surface2 p-1 [scrollbar-width:none] sm:inline-flex" role="tablist" aria-label="Points and rewards">
        {TABS.map((t) => (
          <button key={t.k} type="button" role="tab" aria-selected={tab === t.k} onClick={() => setTab(t.k)}
            className={cn('inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm font-semibold transition-colors sm:px-4',
              tab === t.k ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>
            <t.icon aria-hidden="true" className="hidden h-4 w-4 shrink-0 sm:block" />
            <span className="sm:hidden">{t.short || t.label}</span>
            <span className="hidden sm:inline">{t.label}</span>
          </button>
        ))}
      </div>

      {tab === 'rewards' && <RewardShop spendable={me?.redeemable ?? 0} verified={!!p?.idVerified} />}

      {/* SCORECARD — every entry that makes up the total */}
      {tab === 'scorecard' && (
        historyQ.isLoading || points.isLoading ? <Center />
          : history.length === 0 ? <EmptyState icon={HistoryIcon} title={`No points in ${year} yet`} description="Check in at an SK event to start earning points." />
          : (
            <Card className="mx-auto max-w-3xl"><CardContent className="p-2 sm:p-3">
              <ul className="divide-y divide-border">
                {history.map((h) => {
                  const waiting = h.type === 'held';
                  // "Criterion: what it was for" → the activity first, the criterion under it
                  const label = criterionLabel(matrixQ.data, h.criterion);
                  const text = h.reason || h.meeting?.title || h.activity?.title || 'Points';
                  const what = label && text.startsWith(`${label}: `) ? text.slice(label.length + 2) : text;
                  return (
                    <li key={h._id} className="flex items-center gap-3 px-3 py-3">
                      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', waiting ? 'bg-warning/10 text-warning' : 'bg-success/10 text-success')}>
                        {waiting ? <Hourglass aria-hidden="true" className="h-5 w-5" /> : <Check aria-hidden="true" className="h-5 w-5" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-fg">{what}</p>
                        <p className="text-xs text-subtle">{[label, fmt(h.createdAt), waiting && 'Waiting for residency verification'].filter(Boolean).join(' · ')}</p>
                      </div>
                      <span className={cn('shrink-0 text-base font-bold tabular-nums', waiting ? 'text-warning' : 'text-success')}>+{h.pointsEarned}</span>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-1 flex items-center justify-between gap-3 border-t border-border px-3 py-3">
                <div>
                  <p className="text-sm font-bold text-fg">Total for {year}</p>
                  <p className="text-xs text-muted">{me?.qualified ? `Qualified: ${me.levelLabel}` : me?.level ? 'KK Assembly still needed' : 'Below 30 points'}</p>
                </div>
                <span className="text-xl font-extrabold tabular-nums text-fg">{total}</span>
              </div>
            </CardContent></Card>
          )
      )}

      {/* RULES — the SK's matrix */}
      {tab === 'rules' && (
        matrixQ.isLoading ? <Center /> : (
          <div className="mx-auto max-w-3xl space-y-5">
            <section aria-labelledby="earn-h" className="space-y-2">
              <h2 id="earn-h" className="font-bold text-fg">How you earn points</h2>
              <p className="text-sm text-muted">Every member earns the same points for the same activity. Check in with the QR code at the venue so your attendance is recorded.</p>
              <CriteriaTable criteria={matrixQ.data?.criteria} />
            </section>
            <section aria-labelledby="levels-h" className="space-y-2">
              <h2 id="levels-h" className="font-bold text-fg">What your points get you</h2>
              <p className="text-sm text-muted">Points add up from January to December and are never deducted. Recognition is given by the SK at its office.</p>
              <LevelsTable levels={matrixQ.data?.levels} current={me?.level} />
              <AssemblyRule text={matrixQ.data?.assemblyRule} />
            </section>
          </div>
        )
      )}

      {/* LEADERBOARD */}
      {tab === 'badges' && <BadgesGrid />}
      {tab === 'leaderboard' && (
        board.isLoading ? <Center />
          : list.length === 0 ? <EmptyState icon={Trophy} title="No rankings yet" description="Once verified members earn points, they'll appear here." />
          : (
            <div className="mx-auto max-w-3xl space-y-4">
              {podium && (
                <ol className="grid grid-cols-3 items-end gap-2 sm:gap-4" aria-label="Top three">
                  {podium.map(({ u, place }) => {
                    const st = PLACE[place];
                    const isMe = u._id === user?._id;
                    return (
                      <li key={u._id} className={cn('flex flex-col items-center rounded-2xl border p-3 text-center sm:p-4', st.ring, st.lift)}>
                        <span className="mb-2 flex items-center gap-1">
                          {place === 1 && <Crown aria-hidden="true" className="h-4 w-4 text-accent" />}
                          <span className={cn('flex h-6 min-w-[1.5rem] items-center justify-center rounded-full px-1.5 text-xs font-extrabold', st.medal)}>
                            <span className="sr-only">Place </span>{place}
                          </span>
                        </span>
                        <GameAvatar name={`${u.firstName} ${u.lastName}`} avatar={u.avatar} size={place === 1 ? 'xl' : 'lg'} />
                        <p className="mt-2 w-full truncate text-sm font-bold text-fg">{isMe ? 'You' : u.firstName}</p>
                        <p className="inline-flex items-center gap-1 text-xs font-bold text-accent"><Star aria-hidden="true" className="h-3 w-3" />{(u.points ?? 0).toLocaleString()}</p>
                      </li>
                    );
                  })}
                </ol>
              )}

              {rows.length > 0 && (
                <Card><CardContent className="p-2 sm:p-3">
                  <ol start={rowStart} className="divide-y divide-border">
                    {rows.map((u, i) => {
                      const isMe = u._id === user?._id;
                      return (
                        <li key={u._id} className={cn('flex items-center gap-3 rounded-lg px-3 py-2.5', isMe && 'bg-primary/10')}>
                          <span className="w-8 text-center text-sm font-bold tabular-nums text-subtle">#{rowStart + i}</span>
                          <GameAvatar name={`${u.firstName} ${u.lastName}`} avatar={u.avatar} size="sm" />
                          <span className={cn('flex-1 truncate text-sm font-semibold', isMe ? 'text-primary' : 'text-fg')}>{isMe ? 'You' : `${u.firstName} ${u.lastName}`}</span>
                          <span className="inline-flex items-center gap-1 text-sm font-bold tabular-nums text-accent"><Star aria-hidden="true" className="h-3.5 w-3.5" />{(u.points ?? 0).toLocaleString()}</span>
                        </li>
                      );
                    })}
                  </ol>
                </CardContent></Card>
              )}
              {myRank < 0 && <p className="text-center text-sm text-muted">You're not on the board yet. Check in at an event to get on it.</p>}
            </div>
          )
      )}
    </div>
  );
}
