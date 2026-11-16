// src/pages/admin/Dashboard.jsx — Head Console overview
// cspell:words kabataan kagawad Tawiran Marinduque
// The night-blue command view (AdminLayout darkRoutes): stat cards with trend lines, spending
// against the even pace for the year's funds, what needs the Chairperson and what is coming,
// then the PPAs, the Top KK members and the kabataan profile.
// Red is kept for over-budget PPAs only.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Megaphone, CalendarPlus, UserPlus, IdCard, Receipt, CalendarClock, Wallet, Users, FolderKanban, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../../lib/api';
import { Spinner } from '../../components/ui';
import { DashHeader, Panel, KpiStrip, MonthlySpend, PpaRings, Donut, TaskList, Leaderboard, EventList } from '../../components/dashboard/kit';
import { useAuth } from '../../context/auth-store';
import { eventTime, isPastEvent } from '../../lib/events';

const peso = (n) =>
  `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n) => Number(n || 0).toLocaleString('en-PH');
const WEEK_MS = 7 * 864e5;

function greeting(h) {
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

const ACTIONS = [
  { to: '/admin/announcements', label: 'Post announcement', icon: Megaphone },
  { to: '/admin/meetings', label: 'New event', icon: CalendarPlus },
  { to: '/admin/create-sk', label: 'Add SK officer', icon: UserPlus, primary: true },
];

export default function AdminDashboard() {
  const { user } = useAuth();
  const [now] = useState(() => Date.now());

  // Same keys as the console layout, so the numbers come from one shared fetch
  const statsQ = useQuery({ queryKey: ['admin', 'stats'], queryFn: async () => (await api.get('/admin/stats')).data.stats });
  const finQ = useQuery({ queryKey: ['fin-summary'], queryFn: async () => (await api.get('/finance/summary')).data, retry: false });
  const sysQ = useQuery({ queryKey: ['system-info'], queryFn: async () => (await api.get('/settings/system')).data, retry: false });
  const meetQ = useQuery({ queryKey: ['meetings'], queryFn: async () => (await api.get('/meetings')).data.meetings });
  const boardQ = useQuery({ queryKey: ['leaderboard'], retry: false, queryFn: async () => (await api.get('/points/leaderboard')).data.leaderboard || [] });
  const YEAR = new Date().getFullYear();
  const ppaQ = useQuery({ queryKey: ['budget-overview', YEAR], retry: false, queryFn: async () => (await api.get('/budget/overview', { params: { year: YEAR } })).data.programs || [] });

  const s = statsQ.data || {};
  const fin = finQ.data || {};
  const today = new Date(now);

  const upcoming = (Array.isArray(meetQ.data) ? meetQ.data : [])
    .filter((m) => !isPastEvent(m, now))
    .sort((a, b) => new Date(a.date) - new Date(b.date));
  const thisWeek = upcoming.filter((m) => new Date(m.date).getTime() - now < WEEK_MS).length;
  const pendingIds = sysQ.data?.counts?.pendingVerification ?? Math.max(0, (s.kabataanCount || 0) - (s.verifiedCount || 0));
  const pendingExp = fin.pendingExpenses?.count || 0;

  const ppas = (ppaQ.data || []).filter((p) => p.status !== 'cancelled');
  const underWay = ppas.filter((p) => p.status === 'ongoing').length;
  const topPpas = [...ppas].sort((a, b) => (b.totalBudget || 0) - (a.totalBudget || 0)).slice(0, 5);
  const funds = fin.totalFunds ?? 0;
  const spent = fin.totalExpenses ?? 0;
  const balance = fin.balance ?? funds - spent;
  const usedPct = funds > 0 ? Math.round((spent / funds) * 100) : 0;
  // spending dated in the current year; the rest (other years) still counts in the balance
  const spentYear = (fin.spendingByMonth || []).reduce((a, m) => a + m.total, 0);
  const age = s.ageGroups || {};

  if (statsQ.isLoading) return <div className="flex justify-center py-20" role="status"><Spinner className="h-8 w-8 text-primary" /><span className="sr-only">Loading…</span></div>;

  // Trend lines for the stat cards, from this year's months up to now (no invented history)
  const monthsSoFar = (fin.spendingByMonth || []).slice(0, Number(fin.year || YEAR) === YEAR ? new Date().getMonth() + 1 : 12);
  const runningSpent = monthsSoFar.map((_, i) => monthsSoFar.slice(0, i + 1).reduce((a, m) => a + m.total, 0));
  const thisMonth = monthsSoFar.length ? monthsSoFar[monthsSoFar.length - 1].total : 0;
  const verifiedPct = s.kabataanCount ? Math.round(((s.verifiedCount || 0) / s.kabataanCount) * 100) : 0;
  const underWayPct = ppas.length ? Math.round((underWay / ppas.length) * 100) : 0;

  return (
    <div className="space-y-4">
      <DashHeader title={`${greeting(today.getHours())}, ${user?.firstName || 'Chairperson'}`} actions={ACTIONS} />

      <KpiStrip items={[
        { icon: Wallet, label: 'Balance', value: finQ.isLoading ? '…' : peso(balance), tone: balance < 0 ? 'text-danger' : undefined, sub: `${usedPct}% of ${peso(funds)} used`, to: '/admin/finance',
          spark: { values: [0, ...runningSpent].map((r) => funds - (spent - spentYear) - r), color: 'rgb(var(--chart-1))' } },
        { icon: Receipt, label: 'Total spent', value: finQ.isLoading ? '…' : peso(spent), sub: `${peso(thisMonth)} this month${pendingExp ? ` · ${pendingExp} waiting` : ''}`, to: '/admin/finance?tab=expenses',
          spark: { values: monthsSoFar.map((m) => m.total), color: 'rgb(var(--gold))' } },
        { icon: Users, label: 'Kabataan', value: num(s.kabataanCount), sub: `${num(s.verifiedCount)} verified${pendingIds ? ` · ${num(pendingIds)} waiting` : ''}`, to: '/admin/users?tab=kabataan',
          ring: { pct: verifiedPct, color: 'rgb(var(--series-3))' } },
        { icon: FolderKanban, label: 'PPAs under way', value: `${num(underWay)} of ${num(ppas.length)}`, sub: `FY ${YEAR} · ${num(s.skOfficialCount)} officials serving`, to: '/admin/programs',
          ring: { pct: underWayPct, color: 'rgb(var(--chart-1))' } },
      ]} />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        <Panel title="Spending this year" note="Approved expenses, running total" to="/admin/finance" linkLabel="Funds & Expenses">
          <MonthlySpend data={fin.spendingByMonth} year={fin.year || YEAR} funds={funds} otherYears={spent - spentYear} checkTo="/admin/finance?tab=expenses" height="h-72" />
        </Panel>
        <Panel title="Needs you" note="Waiting on the Chairperson">
          <TaskList tasks={[
            { icon: IdCard, title: 'Residency IDs to review', detail: pendingIds ? 'Kabataan waiting to be verified' : 'No IDs waiting', count: pendingIds, to: '/admin/users?tab=pending' },
            { icon: Receipt, title: 'Expenses to approve', detail: pendingExp ? `${peso(fin.pendingExpenses?.total)} waiting` : 'Nothing waiting', count: pendingExp, to: '/admin/finance?tab=expenses' },
            { icon: CalendarClock, title: 'Events this week', detail: thisWeek ? 'Open QR check-in on the day' : 'Nothing scheduled', count: thisWeek, to: '/admin/meetings' },
          ]} />
          <div className="mt-4 flex items-center justify-between border-t border-border pt-4">
            <h3 className="text-[15px] font-bold text-fg">Coming up</h3>
            <Link to="/admin/meetings" className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-semibold text-primary hover:bg-primary/10">All events <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" /></Link>
          </div>
          <EventList events={upcoming.slice(0, 3)} empty="No events scheduled."
            meta={(m) => [eventTime(m), m.venue || m.location].filter(Boolean).join(' · ')} />
        </Panel>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Panel title={`FY ${YEAR} PPAs`} note="Spent of appropriation" to="/admin/budget" linkLabel="Budget">
          {ppaQ.isLoading ? <div className="h-32 animate-pulse rounded-lg bg-surface2" />
            : <PpaRings ppas={topPpas} empty={<>No PPAs for FY {YEAR} yet. <Link to="/admin/programs" className="font-semibold text-primary hover:underline">Add the first program</Link></>} />}
        </Panel>
        <Panel title="Top KK members" note={`Points earned in ${YEAR}`} to="/admin/rewards" linkLabel="Standings">
          <Leaderboard rows={(boardQ.data || []).slice(0, 10)} loading={boardQ.isLoading} />
        </Panel>
        <Panel title="Kabataan profile" note={`${num(s.pwdCount)} PWD${age.unknown ? ` · ${num(age.unknown)} without a birthday` : ''}`} to="/admin/users?tab=kabataan" linkLabel="Registry" className="md:col-span-2 xl:col-span-1">
          <Donut centerLabel="members"
            slices={[
              { name: 'Male', value: s.maleCount || 0 },
              { name: 'Female', value: s.femaleCount || 0 },
              { name: 'Not stated', value: s.sexUndisclosedCount || 0 },
            ]}
            extra={[
              { name: 'Child Youth · 15–17', value: age.child || 0 },
              { name: 'Core Youth · 18–24', value: age.core || 0 },
              { name: 'Young Adult · 25–30', value: age.young || 0 },
            ]} />
        </Panel>
      </div>
    </div>
  );
}
