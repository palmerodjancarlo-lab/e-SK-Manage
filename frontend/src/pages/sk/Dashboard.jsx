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
  ScanLine, PieChart as PieIcon, Hourglass, Gift,
} from 'lucide-react';
import api from '../../lib/api';
import { useAuth } from '../../context/auth-store';
import {
  DashHeader, Panel, KpiStrip, MonthlySpend, HBars, PpaRings, TaskList, Leaderboard, EventList, AttendanceChart, Empty,
} from '../../components/dashboard/kit';
import { Ledger, BudgetUse, MonthlyTrend, SpentByProgram, ProgramFinanceTable, StageBreakdown, PhysicalProgress, YearPicker } from '../../components/dashboard/charts';
import { useMoneyFlow, useTermYears } from '../../lib/moneyFlow';
import MoneyFlow from '../../components/dashboard/MoneyFlow';
import ReportTasks from '../../components/reports/ReportTasks';
import KkPoints from '../../components/dashboard/KkPoints';
import { useMoneyTodo } from '../../lib/moneyTodo';
import { useCommittees } from '../../lib/budget';
import { stageOf } from '../../lib/programs';
import { roleLabel } from '../../lib/roles';
import { timeRange } from '../../lib/events';
import { peso, num } from '../../components/dashboard/format';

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

const eventMeta = (m) => [shortDay(dateOf(m)), timeRange(m), m.venue || m.location].filter(Boolean).join(' · ');

/* ─────────────── WHAT EVERY SK OFFICIAL'S DASHBOARD SHOWS (SRS M7 a) ───────────────
   Programs and projects by stage, the year's money with what waits for approval, upcoming events,
   a To Do list and the KK Members' points. Each role's dashboard adds the pieces it did not have. */
const useYearPrograms = () => useQuery({ queryKey: ['budget-overview', YEAR], retry: false, queryFn: async () => (await safeGet('/budget/overview', { year: YEAR }))?.programs || [] });

function ProgramsAndProjects() {
  const progQ = useYearPrograms();
  const pcQ = useQuery({ queryKey: ['project-counts', YEAR], retry: false, queryFn: () => safeGet('/programs/project-counts', { year: YEAR }) });
  const pc = pcQ.data?.counts;
  return (
    <Panel title={`${YEAR} programs and projects by stage`} to="/sk/programs" linkLabel="Programs">
      <StageBreakdown programs={progQ.data || []} loading={progQ.isLoading} error={progQ.isError} />
      {pc && (
        <p className="mt-4 border-t border-border pt-3 text-sm text-muted">
          <b className="text-fg">{num(pcQ.data.total)} projects</b>: {num(pc.planned)} proposed · {num(pc.ongoing)} ongoing · {num(pc.completed)} completed{pc.cancelled ? ` · ${num(pc.cancelled)} cancelled` : ''}
        </p>
      )}
    </Panel>
  );
}

// The year's money in five figures, the same for every official (each opens the page behind it)
function MoneySummary() {
  const flowQ = useMoneyFlow(YEAR);
  const f = useFinance();
  const ft = flowQ.data?.total || {};
  const fb = flowQ.data?.budget || {};
  const busy = flowQ.isLoading;
  const fig = (v) => (busy ? '…' : peso(v));
  const remaining = fb.approved == null ? null : Math.max(0, (fb.approved || 0) - (ft.obligated || 0));
  return (
    <Ledger label={`The ${YEAR} money`} items={[
      { label: 'Annual Budget', value: busy ? '…' : fb.approved == null ? 'Not approved' : peso(fb.approved), note: fb.approved == null ? `The ${YEAR} Annual Budget is still a draft` : `The SK Fund for ${YEAR}`, to: '/sk/budget' },
      { label: 'Allocated Budget', value: fig(ft.allocated), note: fb.unallocated == null ? 'Given to programs' : `${peso(fb.unallocated)} not allocated yet`, to: '/sk/budget' },
      { label: 'Spent', value: fig(ft.obligated), note: 'Approved expenses', to: '/sk/finance?tab=expenses' },
      { label: 'Remaining', value: busy ? '…' : remaining == null ? '—' : peso(remaining), note: 'Annual Budget less what was spent', to: '/sk/registers' },
      { label: 'Waiting for approval', value: f.loading ? '…' : num(f.pending.count), note: f.pending.count ? `${peso(f.pending.total)} in expenses` : 'Nothing waiting', to: '/sk/finance?tab=expenses' },
    ]} />
  );
}

// What needs this official's action: their money steps, the work the SK Chairperson assigned them,
// the minutes to write (SK Secretary) and the events they take the attendance at (SK Member)
function MyTodo({ role, now }) {
  const { user } = useAuth();
  const todoQ = useMoneyTodo();
  const tasksQ = useQuery({ queryKey: ['report-tasks'], retry: false, queryFn: () => safeGet('/finance/report-tasks') });
  const ev = useMeetings(now);
  const t = todoQ.data || {};
  const me = String(user?._id || '');
  const open = (tasksQ.data?.tasks || []).filter((x) => x.status === 'open' && String(x.assignedTo?._id || x.assignedTo) === me);
  const items = [];
  if (role === 'sk_treasurer') {
    items.push(
      { title: 'Funds to verify', detail: 'Money the SK Chairperson recorded', count: t.fundsToVerify, to: '/sk/finance' },
      { title: 'Expenses to approve', detail: 'The SK Chairperson’s own expenses', count: t.expensesToApprove, to: '/sk/finance?tab=expenses' },
      { title: 'Members’ budget questions', detail: 'Waiting for an answer', count: t.questionsOpen, to: '/sk/suggestions' },
    );
  }
  if (role === 'sk_secretary') {
    items.push({ title: 'Minutes to write', detail: 'Meetings that already happened', count: ev.past.filter((m) => !m.minutes?.text).length, to: '/sk/meetings' });
  }
  if (role === 'sk_kagawad') {
    items.push({ title: 'Attendance to take', detail: 'Upcoming events you were asked to keep', count: ev.upcoming.filter((m) => (m.attendanceTakers || []).some((x) => String(x?._id || x) === me)).length, to: '/sk/meetings' });
  }
  items.push({ title: 'Assigned to you', detail: open[0] ? open[0].note || 'From the SK Chairperson' : 'Reports and tasks from the SK Chairperson', count: open.length, to: role === 'sk_kagawad' ? '/sk/dashboard' : '/sk/reports' });
  return (
    <Panel title="To Do" note="What needs your action">
      {todoQ.isLoading || tasksQ.isLoading ? <div className="h-32 animate-pulse rounded-lg bg-surface2" /> : <TaskList tasks={items} />}
    </Panel>
  );
}

function PointsSummary() {
  const q = useQuery({ queryKey: ['leaderboard', YEAR], retry: false, queryFn: () => safeGet('/points/leaderboard') });
  return (
    <Panel title={`KK points, ${YEAR}`} note="Members per award level, and the top five" to="/sk/attendance" linkLabel="Participation">
      <KkPoints data={q.data} loading={q.isLoading} />
    </Panel>
  );
}

/* ─────────────── TREASURER ─────────────── */
// What is waiting on the Treasurer, three money figures, each program's budget, the latest expenses
function TreasurerDash({ now }) {
  const ev = useMeetings(now);
  const expQ = useQuery({ queryKey: ['dash-expenses'], queryFn: () => safeList('/finance/expenses') });
  const all = useMemo(() => asArray(expQ.data), [expQ.data]);
  const recent = useMemo(() => [...all].sort((a, b) => new Date(b.dateSpent || b.createdAt) - new Date(a.dateSpent || a.createdAt)).slice(0, 5), [all]);
  const f = useFinance();
  const termYears = useTermYears();
  const [fy, setFy] = useState(YEAR);
  const flowQ = useMoneyFlow(fy);
  const flow = flowQ.data;
  const ft = flow?.total || {};
  const fb = flow?.budget || {};
  const busy = flowQ.isLoading;
  const fig = (v) => (busy ? '…' : peso(v));
  const STATUS = { approved: 'text-success', pending: 'text-warning', rejected: 'text-danger' };

  return (
    <>

      <YearPicker value={fy} onChange={setFy} years={termYears.years.includes(YEAR) ? termYears.years : [...termYears.years, YEAR]} term={termYears.term} />
      {/* the four figures the Treasurer needs, in plain words (groupmate review, 2026-11-29) */}
      <Ledger label="The year's money" cols={4} items={[
        { label: 'Annual Budget', value: busy ? '…' : fb.approved == null ? 'Not approved' : peso(fb.approved), note: fb.approved == null ? `The ${fy} Annual Budget is still a draft` : `The SK Fund for ${fy}`, to: '/sk/budget' },
        { label: 'Allocated Budget', value: fig(ft.allocated), note: fb.unallocated == null ? 'Given to programs' : `${peso(fb.unallocated)} not allocated yet`, to: '/sk/budget' },
        { label: 'Spent', value: fig(ft.obligated), note: 'Approved expenses', to: '/sk/finance?tab=expenses' },
        { label: 'Cash on hand', value: f.loading ? '…' : peso(f.balance), tone: f.balance < 0 ? 'text-danger' : undefined, note: 'Money received, less approved expenses', to: '/sk/finance' },
      ]} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <div className="space-y-4">
          <Panel title={`${fy} budget use`} to="/sk/budget" linkLabel="Annual Budget">
            <BudgetUse flow={flow} loading={busy} error={flowQ.isError} />
          </Panel>
          <Panel title="Latest expenses" to="/sk/finance?tab=expenses" linkLabel="All expenses">
            {recent.length === 0 ? <Empty>Expenses you record are listed here.</Empty> : (
              <ul className="divide-y divide-border">
                {recent.map((e) => (
                  <li key={e._id} className="flex items-center gap-3 py-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface2 text-muted"><Receipt aria-hidden="true" className="h-4 w-4" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-fg">{e.title || e.description || e.category}</p>
                      <p className="truncate text-xs text-subtle">
                        {new Date(e.dateSpent || e.createdAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })}
                        {' · '}<span className={STATUS[e.status] || ''}>{e.isVoided ? 'voided' : e.status === 'pending' ? 'waiting for approval' : e.status}</span>
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-bold tabular-nums text-fg">{peso(e.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Spent per month" to="/sk/registers" linkLabel="Fund utilization">
            <MonthlyTrend flow={flow} loading={busy} error={flowQ.isError} checkTo="/sk/finance?tab=expenses" />
          </Panel>
          <Panel title="Budget and spending by program" to="/sk/budget" linkLabel="Annual Budget">
            <SpentByProgram flow={flow} loading={busy} error={flowQ.isError} />
          </Panel>
        </div>
      </div>

      <Panel title="Budget per program" to="/sk/registers" linkLabel="Fund utilization">
        <ProgramFinanceTable flow={flow} loading={busy} error={flowQ.isError} />
      </Panel>

      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <MyTodo role="sk_treasurer" now={now} />
        <ProgramsAndProjects />
      </div>
      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <Panel title="Coming up" to="/sk/meetings" linkLabel="All events">
          <EventList events={ev.upcoming.slice(0, 4)} meta={eventMeta} empty="No events scheduled." />
        </Panel>
        <PointsSummary />
      </div>
    </>
  );
}

/* ─────────────── SECRETARY ─────────────── */
// Minutes to write, events this week, rewards to hand over, reports to prepare; then what is coming
function SecretaryDash({ now }) {
  const ev = useMeetings(now);
  const annQ = useQuery({ queryKey: ['announcements'], queryFn: () => safeList('/announcements') });
  const announcements = useMemo(() => asArray(annQ.data), [annQ.data]);
  const recentAnn = useMemo(() => [...announcements].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)).slice(0, 4), [announcements]);
  // Meetings that already happened and still have no minutes, oldest first
  const needMinutes = ev.past.filter((m) => !m.minutes?.text).reverse();
  const thisMonth = announcements.filter((a) => { const d = new Date(a.createdAt); const n = new Date(now); return d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear(); }).length;

  return (
    <>
      <Panel title="Coming up" to="/sk/meetings" linkLabel="All events">
        <EventList events={ev.upcoming.slice(0, 3)} meta={eventMeta} empty="No events scheduled." />
      </Panel>

      <KpiStrip items={[
        { icon: CalendarClock, label: 'Upcoming events', value: num(ev.upcoming.length), sub: ev.upcoming[0] ? `Next: ${ev.upcoming[0].title}` : 'None scheduled', to: '/sk/meetings' },
        { icon: PenSquare, label: 'Minutes to write', value: num(needMinutes.length), sub: `${num(ev.past.length)} past meetings on file`, to: '/sk/meetings' },
        { icon: Megaphone, label: 'Announcements this month', value: num(thisMonth), sub: `${num(announcements.length)} posted in all`, to: '/sk/announcements' },
      ]} />

      <MoneySummary />
      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <MyTodo role="sk_secretary" now={now} />
        <ProgramsAndProjects />
      </div>

      <Panel title="Recent announcements" to="/sk/announcements" linkLabel="Manage">
        {recentAnn.length === 0 ? <Empty>Posted announcements appear here.</Empty> : (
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
      <PointsSummary />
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
        <Panel title={`Top 10 KK members, ${YEAR}`} to="/sk/rewards" linkLabel="Leaderboard">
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
// Events to run this week, then what is coming and how the programs stand
function KagawadDash({ now }) {
  const progQ = useQuery({ queryKey: ['programs'], queryFn: () => safeList('/programs') });
  const ev = useMeetings(now);
  const programs = useMemo(() => asArray(progQ.data), [progQ.data]);
  const count = (k) => programs.filter((p) => stageOf(p.status) === k).length;
  const yearProgs = programs.filter((p) => Number(p.fiscalYear) === YEAR);
  // work done on the PPAs this SK Member answers for (committee they head, or "SK Member" named responsible)
  const { user } = useAuth();
  const committeesQ = useCommittees();
  const mine = new Set((committeesQ.data || []).filter((c) => c.head && String(c.head._id) === String(user?._id)).map((c) => c.name));
  const flowQ = useMoneyFlow(YEAR);
  const minePrograms = new Set(yearProgs.filter((p) => mine.has(p.personResponsible) || p.personResponsible === roleLabel(user?.role)).map((p) => String(p._id)));
  const myFlow = flowQ.data && { ...flowQ.data, programs: flowQ.data.programs.filter((p) => minePrograms.has(String(p._id))) };

  return (
    <>
      {/* work the SK Chairperson assigned to this SK Member (Meetings & Events, Announcements); hidden when there is none.
          SK Members have no Plans & Reports page, so this is where they see it and mark it done */}
      <ReportTasks head={false} userId={user?._id} className="" />
      <Panel title="Coming up" to="/sk/meetings" linkLabel="All events">
        <EventList events={ev.upcoming.slice(0, 3)} meta={eventMeta} empty="No events scheduled." />
      </Panel>

      <KpiStrip items={[
        { icon: CalendarClock, label: 'Upcoming events', value: num(ev.upcoming.length), sub: ev.upcoming[0] ? `Next: ${ev.upcoming[0].title}` : 'None scheduled', to: '/sk/meetings' },
        { icon: FolderPlus, label: 'Programs ongoing', value: num(count('ongoing')), sub: `${num(programs.length)} programs in all`, to: '/sk/programs' },
      ]} />

      <MoneySummary />
      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <MyTodo role="sk_kagawad" now={now} />
        <PointsSummary />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ProgramsAndProjects />
        <Panel title="Work done on your programs" note="The programs your committee or position is responsible for" to="/sk/programs" linkLabel="Programs">
          <PhysicalProgress flow={myFlow} loading={flowQ.isLoading || progQ.isLoading || committeesQ.isLoading} error={flowQ.isError} />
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
      <DashHeader title="Dashboard" chip={meta.title}
        sub={today.toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
        actions={role === 'sk_treasurer' ? [{ to: '/sk/finance?record=expense', label: 'Record an expense', icon: Wallet, primary: true }]
          : role === 'sk_secretary' ? [{ to: '/sk/announcements', label: 'Post announcement', icon: Megaphone }, { to: '/sk/meetings', label: 'Meetings', icon: CalendarClock, primary: true }]
            : []} />
      {role === 'sk_treasurer' && <TreasurerDash now={nowMs} />}
      {role === 'sk_secretary' && <SecretaryDash now={nowMs} />}
      {role === 'sk_kagawad' && <KagawadDash now={nowMs} />}
      {(role === 'sk_chairperson' || role === 'admin') && <OverviewDash now={nowMs} />}
      {!known && (
        <div className="flex flex-col items-center gap-3 py-16 text-center text-muted">
          <p className="text-sm">Your position has no dashboard yet. Use the menu to open a page.</p>
        </div>
      )}
    </div>
  );
}
