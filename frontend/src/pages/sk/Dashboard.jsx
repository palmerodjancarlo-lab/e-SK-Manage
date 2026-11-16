// src/pages/sk/Dashboard.jsx — role-aware SK officer dashboard, built from the same pieces as the
// Head Console (components/dashboard/kit): key figures across the top, the officer's charts, what is
// waiting on them, their quick actions, then the lists they work from.
// Chairperson → overview · Secretary → records · Treasurer → finances · SK Member → programs & attendance
// cspell:words kabataan kagawad Tawiran Barangay
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Wallet, Megaphone, Users, FileText, PenSquare, FolderPlus, ArrowUpRight, UserCheck, Receipt, CalendarClock,
  Sparkles, ScanLine, PieChart as PieIcon, Hourglass,
} from 'lucide-react';
import api from '../../lib/api';
import { useAuth } from '../../context/auth-store';
import {
  DashHeader, Panel, KpiStrip, MonthlySpend, HBars, PpaRings, TaskList, Leaderboard, EventList, AttendanceChart, Empty,
} from '../../components/dashboard/kit';
import { peso, num, greeting } from '../../components/dashboard/format';

const asArray = (d) => (Array.isArray(d) ? d : d?.meetings || d?.programs || d?.announcements || d?.projects || d?.users || d?.expenses || []);
const safeGet = (url, params) => api.get(url, params ? { params } : undefined).then((r) => r.data).catch(() => null);
// List endpoints share their cache keys with the full pages (Programs, Meetings, Announcements),
// which store plain arrays — so store arrays here too, or those pages get the wrong shape.
const safeList = (url) => safeGet(url).then(asArray);
const dateOf = (x) => new Date(x.date || x.scheduledAt || x.startsAt || 0);
const shortDay = (d) => d.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });
const YEAR = new Date().getFullYear();
const SOURCE = { barangay_allocation: 'Barangay allocation (SK Fund)', donation: 'Donations', grant: 'Grants', other: 'Other sources' };

const ROLE_META = {
  sk_chairperson: { title: 'SK Chairperson', sub: 'Council overview' },
  sk_secretary:   { title: 'SK Secretary', sub: 'Records and documentation' },
  sk_treasurer:   { title: 'SK Treasurer', sub: 'Financial custodian' },
  sk_kagawad:     { title: 'SK Member', sub: 'Programs and committees' },
};

function QuickActions({ items }) {
  return (
    <Panel title="Quick actions">
      <ul>
        {items.map(([to, icon, label]) => {
          const Icon = icon;
          return (
            <li key={label}>
              <Link to={to} className="group flex min-h-[44px] items-center gap-3 border-b border-border text-sm font-medium text-fg last:border-b-0 hover:text-primary">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon aria-hidden="true" className="h-4 w-4" /></span>
                <span className="flex-1">{label}</span>
                <ArrowUpRight aria-hidden="true" className="h-4 w-4 text-subtle group-hover:text-primary" />
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

const useMeetings = (now) => {
  const q = useQuery({ queryKey: ['meetings'], queryFn: () => safeList('/meetings') });
  return useMemo(() => {
    const all = asArray(q.data);
    const upcoming = all.filter((m) => dateOf(m).getTime() >= now).sort((a, b) => dateOf(a) - dateOf(b));
    const past = all.filter((m) => dateOf(m).getTime() < now).sort((a, b) => dateOf(b) - dateOf(a));
    // kabataan check-ins at the last six events, oldest first (officials' check-ins don't count)
    const attendance = past.slice(0, 6).reverse().map((m) => ({
      id: m._id, title: m.title || 'Event',
      short: dateOf(m).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }),
      count: (m.checkedIn || []).filter((c) => !c.official).length,
    }));
    return { all, upcoming, past, attendance, loading: q.isLoading };
  }, [q.data, q.isLoading, now]);
};

const useFinance = () => {
  const finQ = useQuery({ queryKey: ['finance', 'summary'], queryFn: () => safeGet('/finance/summary') });
  const ppaQ = useQuery({ queryKey: ['budget-overview', YEAR], retry: false, queryFn: async () => (await safeGet('/budget/overview', { year: YEAR }))?.programs || [] });
  const fin = finQ.data || {};
  const funds = fin.totalFunds ?? 0;
  const spent = fin.totalExpenses ?? 0;
  const balance = fin.balance ?? funds - spent;
  const ppas = (ppaQ.data || []).filter((p) => p.status !== 'cancelled');
  return {
    fin, funds, spent, balance, loading: finQ.isLoading, ppaLoading: ppaQ.isLoading,
    usedPct: funds > 0 ? Math.round((spent / funds) * 100) : 0,
    pending: fin.pendingExpenses || { count: 0, total: 0 },
    spentYear: (fin.spendingByMonth || []).reduce((a, m) => a + m.total, 0),
    categories: (fin.expensesByCategory || []).map((c) => ({ label: c._id || 'Other', value: c.total || 0, sub: `${num(c.count)} expense${c.count === 1 ? '' : 's'}` }))
      .sort((a, b) => b.value - a.value).slice(0, 6),
    sources: (fin.fundsBySource || []).map((f) => ({ label: SOURCE[f._id] || f._id || 'Other', value: f.total || 0 })).sort((a, b) => b.value - a.value),
    ppas, topPpas: [...ppas].sort((a, b) => (b.totalBudget || 0) - (a.totalBudget || 0)).slice(0, 5),
  };
};

const eventMeta = (m) => [shortDay(dateOf(m)), m.time, m.venue || m.location].filter(Boolean).join(' · ');

/* ─────────────── TREASURER ─────────────── */
function TreasurerDash() {
  const f = useFinance();
  const expQ = useQuery({ queryKey: ['dash-expenses'], queryFn: () => safeList('/finance/expenses') });
  const recent = useMemo(() => asArray(expQ.data).sort((a, b) => new Date(b.dateSpent || b.createdAt) - new Date(a.dateSpent || a.createdAt)).slice(0, 5), [expQ.data]);
  const STATUS = { approved: 'text-success', pending: 'text-warning', rejected: 'text-danger' };

  return (
    <>
      <KpiStrip items={[
        { icon: Wallet, label: 'Total funds', value: f.loading ? '…' : peso(f.funds), sub: `${f.sources.length} source${f.sources.length === 1 ? '' : 's'} on record`, to: '/sk/finance' },
        { icon: Receipt, label: 'Total spent', value: f.loading ? '…' : peso(f.spent), sub: `${peso(f.spentYear)} dated in ${f.fin.year || YEAR}`, to: '/sk/finance?tab=expenses' },
        { icon: PieIcon, label: 'Balance', value: peso(f.balance), tone: f.balance < 0 ? 'text-danger' : undefined, ring: { pct: f.usedPct, color: 'rgb(var(--chart-1))' }, sub: `${f.usedPct}% of funds used`, to: '/sk/finance' },
        { icon: Hourglass, label: 'Awaiting approval', value: num(f.pending.count), sub: f.pending.count ? `${peso(f.pending.total)} with the Chairperson` : 'Nothing waiting', to: '/sk/finance?tab=expenses' },
      ]} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title="Spending this year" note="Running total of approved expenses" to="/sk/finance" linkLabel="Ledger">
          <MonthlySpend data={f.fin.spendingByMonth} year={f.fin.year || YEAR} funds={f.funds} height="h-72" otherYears={f.spent - f.spentYear} checkTo="/sk/finance?tab=expenses" />
        </Panel>
        <QuickActions items={[
          ['/sk/finance?record=expense', ScanLine, 'Record an expense'],
          ['/sk/finance?tab=expenses', Receipt, 'Review expenses'],
          ['/sk/reports/annual-budget', PieIcon, 'Annual Budget'],
          ['/sk/reports/abyip', FileText, 'Generate ABYIP report'],
        ]} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title={`FY ${YEAR} PPAs: spent of appropriation`} to="/sk/reports/annual-budget" linkLabel="Annual Budget">
          {f.ppaLoading ? <div className="h-32 animate-pulse rounded-2xl bg-surface2" /> : <PpaRings ppas={f.topPpas} empty={`No PPAs for FY ${YEAR} yet.`} />}
        </Panel>
        <Panel title="Spending by category" to="/sk/finance" linkLabel="Ledger">
          <HBars rows={f.categories} format={peso} empty="No approved expenses yet." />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Funds by source" to="/sk/finance" linkLabel="Funds">
          <HBars rows={f.sources} format={peso} empty="No funds recorded yet." />
        </Panel>
        <Panel className="lg:col-span-2" title="Latest expenses" to="/sk/finance?tab=expenses" linkLabel="All expenses">
          {recent.length === 0 ? <Empty>Recorded expenses will be listed here.</Empty> : (
            <ul className="divide-y divide-border">
              {recent.map((e) => (
                <li key={e._id} className="flex items-center gap-3 py-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface2 text-muted"><Receipt aria-hidden="true" className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-fg">{e.description || e.title || e.category}</p>
                    <p className="truncate text-xs text-subtle">
                      {[e.category && e.category.charAt(0).toUpperCase() + e.category.slice(1), new Date(e.dateSpent || e.createdAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })].filter(Boolean).join(' · ')}
                      {' · '}<span className={STATUS[e.status] || ''}>{e.status}</span>
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-bold tabular-nums text-fg">{peso(e.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

/* ─────────────── SECRETARY ─────────────── */
function SecretaryDash({ now }) {
  const ev = useMeetings(now);
  const annQ = useQuery({ queryKey: ['announcements'], queryFn: () => safeList('/announcements') });
  const boardQ = useQuery({ queryKey: ['leaderboard'], retry: false, queryFn: async () => (await safeGet('/points/leaderboard'))?.leaderboard || [] });
  const announcements = useMemo(() => asArray(annQ.data), [annQ.data]);
  const recentAnn = useMemo(() => [...announcements].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)).slice(0, 4), [announcements]);
  // Meetings that already happened and still have no minutes, newest first
  const needMinutes = ev.past.filter((m) => !m.minutes?.text);
  const thisMonth = announcements.filter((a) => { const d = new Date(a.createdAt); const n = new Date(now); return d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear(); }).length;
  const avg = ev.attendance.length ? Math.round(ev.attendance.reduce((a, r) => a + r.count, 0) / ev.attendance.length) : 0;
  const next = ev.upcoming[0];

  return (
    <>
      <KpiStrip items={[
        { icon: CalendarClock, label: 'Upcoming events', value: num(ev.upcoming.length), sub: next ? `Next: ${next.title}, ${shortDay(dateOf(next))}` : 'None scheduled', to: '/sk/meetings' },
        { icon: PenSquare, label: 'Minutes to write', value: num(needMinutes.length), tone: needMinutes.length ? 'text-warning' : undefined, sub: `${num(ev.past.length)} past meetings on file`, to: needMinutes[0] ? `/sk/meetings?minutes=${needMinutes[0]._id}` : '/sk/meetings' },
        { icon: Megaphone, label: 'Announcements', value: num(announcements.length), sub: `${num(thisMonth)} posted this month`, to: '/sk/announcements' },
        { icon: UserCheck, label: 'Average check-ins', value: num(avg), sub: `Kabataan at the last ${num(ev.attendance.length)} events`, to: '/sk/attendance' },
      ]} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title="Check-ins at recent events" note="Kabataan who checked in by QR or were marked present" to="/sk/attendance" linkLabel="Attendance">
          <AttendanceChart rows={ev.attendance} />
        </Panel>
        <Panel title="Needs you">
          <TaskList tasks={[
            { icon: PenSquare, title: 'Minutes to write', detail: needMinutes[0] ? `Oldest waiting: ${needMinutes[needMinutes.length - 1].title}` : 'Every meeting has its minutes', count: needMinutes.length, to: needMinutes[0] ? `/sk/meetings?minutes=${needMinutes[0]._id}` : '/sk/meetings' },
            { icon: CalendarClock, title: 'Events this week', detail: 'Open QR check-in on the day', count: ev.upcoming.filter((m) => dateOf(m).getTime() - now < 7 * 864e5).length, to: '/sk/meetings' },
          ]} />
          <div className="mt-4 border-t border-border pt-4">
            <QuickLinks items={[['/sk/announcements', Megaphone, 'Post an announcement'], ['/sk/members', Users, 'Open KK member roster']]} />
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Panel title="Minutes to write" note="Meetings held without minutes" to="/sk/meetings" linkLabel="Meetings">
          <EventList events={needMinutes.slice(0, 4)} meta={eventMeta} empty="All minutes are written."
            action={(m) => <Link to={`/sk/meetings?minutes=${m._id}`} className="inline-flex min-h-[36px] items-center rounded-md px-2.5 text-sm font-semibold text-primary hover:bg-primary/10">Write</Link>} />
        </Panel>
        <Panel title="Coming up" to="/sk/meetings" linkLabel="All events">
          <EventList events={ev.upcoming.slice(0, 4)} meta={eventMeta} empty="No events scheduled." />
        </Panel>
        <Panel title="Top 10 KK members" note={`Points earned in ${YEAR}`} to="/sk/rewards" linkLabel="Standings" className="md:col-span-2 xl:col-span-1">
          <Leaderboard rows={(boardQ.data || []).slice(0, 10)} loading={boardQ.isLoading} />
        </Panel>
      </div>

      <Panel title="Recent announcements" to="/sk/announcements" linkLabel="Manage">
        {recentAnn.length === 0 ? <Empty>Posted announcements will appear here.</Empty> : (
          <ul className="grid gap-x-8 sm:grid-cols-2">
            {recentAnn.map((a) => (
              <li key={a._id} className="border-b border-border py-3">
                <p className="truncate text-sm font-bold text-fg">{a.title}</p>
                <p className="text-xs text-subtle">{a.category || 'General'}{a.createdAt ? ` · ${new Date(a.createdAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })}` : ''}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

function QuickLinks({ items }) {
  return (
    <ul className="space-y-1">
      {items.map(([to, icon, label]) => {
        const Icon = icon;
        return (
          <li key={label}>
            <Link to={to} className="flex min-h-[40px] items-center gap-2.5 rounded-lg px-2 text-sm font-semibold text-primary hover:bg-primary/10">
              <Icon aria-hidden="true" className="h-4 w-4" /> {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/* ─────────────── CHAIRPERSON / OVERVIEW ─────────────── */
function OverviewDash({ now }) {
  const f = useFinance();
  const ev = useMeetings(now);
  const membersQ = useQuery({ queryKey: ['members'], queryFn: () => safeList('/auth/members') });
  const boardQ = useQuery({ queryKey: ['leaderboard'], retry: false, queryFn: async () => (await safeGet('/points/leaderboard'))?.leaderboard || [] });
  const members = asArray(membersQ.data);
  const kab = members.filter((m) => m.role === 'kabataan');

  return (
    <>
      <KpiStrip items={[
        { icon: PieIcon, label: 'Balance', value: f.loading ? '…' : peso(f.balance), ring: { pct: f.usedPct, color: 'rgb(var(--chart-1))' }, sub: `${f.usedPct}% of ${peso(f.funds)} used`, to: '/sk/finance' },
        { icon: Hourglass, label: 'Awaiting approval', value: num(f.pending.count), sub: f.pending.count ? peso(f.pending.total) : 'Nothing waiting', to: '/sk/finance?tab=expenses' },
        { icon: Users, label: 'Kabataan', value: num(kab.length), sub: `${num(members.length)} members in all`, to: '/sk/members' },
        { icon: CalendarClock, label: 'Upcoming events', value: num(ev.upcoming.length), sub: ev.upcoming[0] ? `Next: ${ev.upcoming[0].title}` : 'None scheduled', to: '/sk/meetings' },
      ]} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title="Spending this year" note="Running total of approved expenses" to="/sk/finance" linkLabel="Ledger">
          <MonthlySpend data={f.fin.spendingByMonth} year={f.fin.year || YEAR} funds={f.funds} height="h-72" otherYears={f.spent - f.spentYear} checkTo="/sk/finance?tab=expenses" />
        </Panel>
        <Panel title="Top 10 KK members" note={`Points earned in ${YEAR}`} to="/sk/rewards" linkLabel="Standings">
          <Leaderboard rows={(boardQ.data || []).slice(0, 10)} loading={boardQ.isLoading} />
        </Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title="Check-ins at recent events" to="/sk/attendance" linkLabel="Attendance">
          <AttendanceChart rows={ev.attendance} />
        </Panel>
        <Panel title="Coming up" to="/sk/meetings" linkLabel="All events">
          <EventList events={ev.upcoming.slice(0, 4)} meta={eventMeta} empty="No events scheduled." />
        </Panel>
      </div>
    </>
  );
}

/* ─────────────── SK MEMBER ─────────────── */
function KagawadDash({ now }) {
  const progQ = useQuery({ queryKey: ['programs'], queryFn: () => safeList('/programs') });
  const ev = useMeetings(now);
  const programs = useMemo(() => asArray(progQ.data), [progQ.data]);
  const active = programs.filter((p) => ['ongoing', 'active', 'approved', 'in progress'].some((k) => (p.status || '').toLowerCase().includes(k)));
  const byStage = ['proposed', 'ongoing', 'implemented', 'liquidated'].map((k) => ({ label: k === 'liquidated' ? 'Accounts closed' : k === 'implemented' ? 'Carried out' : k, value: programs.filter((p) => p.status === k).length }));

  return (
    <>
      <KpiStrip items={[
        { icon: FolderPlus, label: 'Programs in progress', value: num(active.length), sub: `${num(programs.length)} on record`, to: '/sk/programs' },
        { icon: CalendarClock, label: 'Upcoming sessions', value: num(ev.upcoming.length), sub: ev.upcoming[0] ? `Next: ${ev.upcoming[0].title}` : 'None scheduled', to: '/sk/meetings' },
        { icon: FileText, label: 'Meetings logged', value: num(ev.all.length), sub: `${num(ev.past.length)} already held`, to: '/sk/meetings' },
        { icon: UserCheck, label: 'Average check-ins', value: num(ev.attendance.length ? Math.round(ev.attendance.reduce((a, r) => a + r.count, 0) / ev.attendance.length) : 0), sub: 'At the last events', to: '/sk/attendance' },
      ]} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title="Check-ins at recent events" to="/sk/attendance" linkLabel="Attendance">
          <AttendanceChart rows={ev.attendance} />
        </Panel>
        <QuickActions items={[['/sk/meetings', UserCheck, 'Record attendance'], ['/sk/programs', FolderPlus, 'Manage programs and projects'], ['/sk/members', Users, 'View KK members']]} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Programs by stage" to="/sk/programs" linkLabel="Programs">
          <HBars rows={byStage} max={Math.max(1, programs.length)} empty="Programs will be counted here by stage." />
        </Panel>
        <Panel className="lg:col-span-2" title="Upcoming sessions to record" to="/sk/meetings" linkLabel="All events">
          <EventList events={ev.upcoming.slice(0, 5)} meta={eventMeta} empty="Nothing scheduled to record."
            action={() => <Link to="/sk/meetings" className="inline-flex min-h-[36px] items-center rounded-md px-2.5 text-sm font-semibold text-primary hover:bg-primary/10">Attendance</Link>} />
        </Panel>
      </div>
    </>
  );
}

export default function SKDashboard() {
  const { user } = useAuth();
  const [today] = useState(() => new Date());
  const role = user?.role;
  const nowMs = today.getTime();
  const meta = ROLE_META[role] || { title: 'SK Officer', sub: 'Dashboard' };
  const known = ['sk_treasurer', 'sk_secretary', 'sk_kagawad', 'sk_chairperson', 'admin'].includes(role);

  return (
    <div className="space-y-4">
      <DashHeader title={`${greeting(today.getHours())}, ${user?.firstName || 'Officer'}`} chip={meta.title}
        sub={meta.sub}
        actions={role === 'sk_treasurer' ? [{ to: '/sk/finance?record=expense', label: 'Record an expense', icon: Wallet, primary: true }]
          : role === 'sk_secretary' ? [{ to: '/sk/announcements', label: 'Post announcement', icon: Megaphone }, { to: '/sk/meetings', label: 'Meetings', icon: CalendarClock, primary: true }]
            : []} />
      {role === 'sk_treasurer' && <TreasurerDash />}
      {role === 'sk_secretary' && <SecretaryDash now={nowMs} />}
      {role === 'sk_kagawad' && <KagawadDash now={nowMs} />}
      {(role === 'sk_chairperson' || role === 'admin') && <OverviewDash now={nowMs} />}
      {!known && (
        <div className="flex flex-col items-center gap-3 py-16 text-center text-muted">
          <Sparkles aria-hidden="true" className="h-8 w-8 text-primary" />
          <p className="text-sm">Welcome to the SK console.</p>
        </div>
      )}
    </div>
  );
}
