// src/pages/admin/Dashboard.jsx — Head Console home for the SK Chairperson.
// cspell:words kabataan kagawad Tawiran Marinduque
// Built to be read in seconds: what is waiting on the Chairperson (To Do, each with one action) and
// what is coming, three figures, then each program's budget (the ISO evaluators asked to see the
// share of the budget each PPA got, clickable to its summary) and the kabataan profile.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Megaphone, CalendarPlus, UserPlus, IdCard, Receipt, CalendarClock, Wallet, Users, Lightbulb, Gift, PieChart, Landmark, FolderPlus } from 'lucide-react';
import { useAnnualBudget } from '../../lib/budget';
import api from '../../lib/api';
import { Spinner } from '../../components/ui';
import { DashHeader, Panel, Donut, ActivityList } from '../../components/dashboard/kit';
import { Ledger, BudgetUse, ProgramBudgets, StageBreakdown, PhysicalProgress, NeedsAttention, YearPicker } from '../../components/dashboard/charts';
import { useMoneyFlow, pendingApprovals, useTermYears } from '../../lib/moneyFlow';
import { stageOf } from '../../lib/programs';
import ToDo from '../../components/dashboard/ToDo';
import { useMoneyTodo, moneyTodoItems } from '../../lib/moneyTodo';
import StageSuggestion from '../../components/programs/StageSuggestion';
import { useStageSuggestions } from '../../lib/stageSuggestions';
import { isPastEvent } from '../../lib/events';

const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n) => Number(n || 0).toLocaleString('en-PH');
const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const WEEK_MS = 7 * 864e5;
const today = (t) => new Date(t).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

const ACTIONS = [
  { to: '/admin/announcements', label: 'Post announcement', icon: Megaphone },
  { to: '/admin/meetings', label: 'New event', icon: CalendarPlus },
  { to: '/admin/create-sk', label: 'Add SK officer', icon: UserPlus, primary: true },
];

export default function AdminDashboard() {
  const [now] = useState(() => Date.now());
  const YEAR = new Date().getFullYear();

  const statsQ = useQuery({ queryKey: ['admin', 'stats'], queryFn: async () => (await api.get('/admin/stats')).data.stats });
  const finQ = useQuery({ queryKey: ['fin-summary'], queryFn: async () => (await api.get('/finance/summary')).data, retry: false });
  const sysQ = useQuery({ queryKey: ['system-info'], queryFn: async () => (await api.get('/settings/system')).data, retry: false });
  const meetQ = useQuery({ queryKey: ['meetings'], queryFn: async () => (await api.get('/meetings')).data.meetings });
  const ppaQ = useQuery({ queryKey: ['budget-overview', YEAR], retry: false, queryFn: async () => (await api.get('/budget/overview', { params: { year: YEAR } })).data.programs || [] });
  const sugQ = useQuery({ queryKey: ['suggestions', 'counts'], retry: false, queryFn: async () => (await api.get('/suggestions', { params: { status: 'pending' } })).data.counts || {} });
  const pickQ = useQuery({ queryKey: ['redemptions', 'pending'], retry: false, queryFn: async () => (await api.get('/rewards/redemptions', { params: { status: 'pending' } })).data.redemptions || [] });
  const dueQ = useStageSuggestions();
  const logQ = useQuery({ queryKey: ['admin', 'logs'], retry: false, queryFn: async () => (await api.get('/admin/logs')).data.logs || [] });
  const termYears = useTermYears();
  const [fy, setFy] = useState(YEAR);
  const flowQ = useMoneyFlow(fy);
  const fyProgQ = useQuery({ queryKey: ['budget-overview', fy], retry: false, queryFn: async () => (await api.get('/budget/overview', { params: { year: fy } })).data.programs || [] });
  const abQ = useAnnualBudget(YEAR);
  const todoQ = useMoneyTodo();

  const s = statsQ.data || {};
  if (statsQ.isLoading) return <div className="flex justify-center py-20" role="status"><Spinner className="h-8 w-8 text-primary" /><span className="sr-only">Loading…</span></div>;

  const upcoming = (Array.isArray(meetQ.data) ? meetQ.data : []).filter((m) => !isPastEvent(m, now)).sort((a, b) => new Date(a.date) - new Date(b.date));
  const thisWeek = upcoming.filter((m) => new Date(m.date).getTime() - now < WEEK_MS);
  const pendingIds = sysQ.data?.counts?.pendingVerification ?? Math.max(0, (s.kabataanCount || 0) - (s.verifiedCount || 0));
  const ideas = sugQ.data?.pending || 0;
  const pickups = (pickQ.data || []).length;
  const due = dueQ.data || [];

  const ppas = (ppaQ.data || []).filter((p) => p.status !== 'cancelled');
  const flow = flowQ.data;
  const ft = flow?.total || {};
  const fb = flow?.budget || {};
  const busy = flowQ.isLoading;
  const fig = (v) => (busy ? '…' : peso(v));
  const age = s.ageGroups || {};


  const todoItems = [
    // Setting up the year (first days of the system, or a new year): each step shows only while it is missing
    { key: 'ab', icon: PieChart, show: !abQ.isLoading && !abQ.data?.annualBudget, text: `Enter the ${YEAR} Annual Budget`, detail: 'Copy the figures from the SK’s approved Annual Budget', action: 'Open', to: '/admin/budget' },
    { key: 'fund', icon: Landmark, show: !!abQ.data?.annualBudget && !(abQ.data?.received > 0), text: `Record the ${YEAR} SK Fund`, detail: 'Record it when the barangay releases it, all at once or in parts', action: 'Record', to: '/admin/finance?record=fund' },
    { key: 'ppa', icon: FolderPlus, show: !ppaQ.isLoading && ppas.length === 0, text: `Add the ${YEAR} programs`, detail: 'Each program gets its budget from the Annual Budget', action: 'Add', to: '/admin/programs' },
    // money steps waiting for the Chairperson (two-person control: only others' entries)
    ...moneyTodoItems(todoQ.data, '/admin'),
    { key: 'ids', icon: IdCard, show: pendingIds > 0, text: `Verify ${plural(pendingIds, 'residency ID')}`, detail: 'Their points are held until you verify them', action: 'Verify', to: '/admin/users?tab=pending' },
    { key: 'ev', icon: CalendarClock, show: thisWeek.length > 0, text: `${plural(thisWeek.length, 'event')} this week`, detail: `Next: ${thisWeek[0]?.title || ''}. Turn on the QR check-in on the day`, action: 'Open', to: '/admin/meetings' },
    { key: 'sug', icon: Lightbulb, show: ideas > 0, text: `Review ${plural(ideas, 'suggestion')}`, detail: 'Ideas from KK members and officials', action: 'Review', to: '/admin/suggestions' },
    { key: 'pick', icon: Gift, show: pickups > 0, text: `Hand over ${plural(pickups, 'reward')}`, detail: 'Members waiting to pick up a reward', action: 'Open', to: '/admin/rewards?tab=pickups' },
  ];
  const todoCount = todoItems.filter((i) => i.show !== false).length;
  const todoLoading = finQ.isLoading || sysQ.isLoading || abQ.isLoading;
  const next = upcoming[0];

  const figures = (
    <>
      <YearPicker value={fy} onChange={setFy} years={termYears.years.includes(YEAR) ? termYears.years : [...termYears.years, YEAR]} term={termYears.term} />
      <Ledger items={[
        { label: 'Approved budget', value: busy ? '…' : fb.approved == null ? 'Not approved' : peso(fb.approved), note: fb.approved == null ? `The ${fy} Annual Budget is still a draft` : 'Funds available in the approved Annual Budget', to: '/admin/budget' },
        { label: 'Allocated to programs', value: fig(ft.allocated), note: fb.unallocated != null ? `${peso(fb.unallocated)} not yet allocated` : 'Total of the program budgets', to: '/admin/budget' },
        { label: 'Obligated', value: fig(ft.obligated), note: 'Approved expenses, paid or not', to: '/admin/finance?tab=expenses' },
        { label: 'Disbursed', value: fig(ft.disbursed), note: 'Paid out by Disbursement Voucher', to: '/admin/registers' },
        { label: 'Pending approvals', value: todoQ.isLoading ? '…' : num(pendingApprovals(todoQ.data)), note: 'Approvals and verifications waiting for you', to: '/admin/finance' },
        { label: 'Active programs', value: fyProgQ.isLoading ? '…' : num((fyProgQ.data || []).filter((p) => stageOf(p.status) === 'ongoing').length), note: `Ongoing, of ${num((fyProgQ.data || []).filter((p) => p.status !== 'cancelled').length)} in FY ${fy}`, to: '/admin/programs' },
      ]} />
    </>
  );
  const budgetUse = <Panel title={`${fy} budget use`} to="/admin/budget" linkLabel="Annual Budget"><BudgetUse flow={flow} loading={busy} error={flowQ.isError} /></Panel>;
  const byProgram = <Panel title="Budget by program" to="/admin/budget" linkLabel="All programs"><ProgramBudgets flow={flow} loading={busy} error={flowQ.isError} to="/admin/budget" /></Panel>;
  const stages = <Panel title="Programs by stage" to="/admin/programs" linkLabel="Programs"><StageBreakdown programs={fyProgQ.data || []} loading={fyProgQ.isLoading} error={fyProgQ.isError} /></Panel>;
  const workDone = <Panel title="Work done" note="Physical accomplishment, from verified milestones" to="/admin/programs" linkLabel="Programs"><PhysicalProgress flow={flow} loading={busy} error={flowQ.isError} /></Panel>;
  const attention = (
    <Panel title="Needs attention" to="/admin/programs" linkLabel="Programs">
      <NeedsAttention flow={flow} loading={busy || dueQ.isLoading} error={flowQ.isError} base="/admin" now={now}
        suggestions={due} renderSuggestion={(x) => <StageSuggestion s={x} compact openTo={`/admin/programs?open=${x._id}`} />} />
    </Panel>
  );
  const activity = (
    <Panel title="Recent activity" to="/admin/logs" linkLabel="Audit Logs">
      {logQ.isLoading ? <div className="h-40 animate-pulse rounded-lg bg-surface2" /> : (
        <ActivityList logs={(logQ.data || []).slice(0, 6)}
          describe={(l) => ({ name: l.user ? `${l.user.firstName || ''} ${l.user.lastName || ''}`.trim() || 'Someone' : 'System', verb: String(l.action || '').replace(/_/g, ' ').toLowerCase(), detail: l.details })} />
      )}
    </Panel>
  );
  const members = (
    <Panel title="Who our KK members are" note={`${num(s.pwdCount)} with a disability${age.unknown ? ` · ${num(age.unknown)} without a birthday` : ''}`} to="/admin/users?tab=kabataan" linkLabel="Member Registry">
      <Donut centerLabel="members" to="/admin/users?tab=kabataan" toLabel="Open the member registry"
        slices={[
          { name: 'Male', value: s.maleCount || 0 },
          { name: 'Female', value: s.femaleCount || 0 },
          ...(s.sexUndisclosedCount ? [{ name: 'Not stated', value: s.sexUndisclosedCount }] : []),
        ]}
        extra={[
          { name: 'Ages 15–17', value: age.child || 0 },
          { name: 'Ages 18–24', value: age.core || 0 },
          { name: 'Ages 25–30', value: age.young || 0 },
        ]} />
    </Panel>
  );
  // the overview of the year's money and programs
  const overview = (
    <>
      {figures}
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]"><div className="space-y-6">{budgetUse}{stages}</div>{byProgram}</div>
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">{workDone}{attention}</div>
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">{activity}{members}</div>
    </>
  );
  const header = <DashHeader title="Dashboard" sub={`${today(now)} · Fiscal year ${YEAR}`} actions={ACTIONS} />;

  // A one-line briefing under the title (how many things need the Chairperson, and the next event);
  // the full To Do list opens from it. The overview of the year's money and programs comes first.
  return (
    <div className="space-y-5">
      {header}
      <Briefing count={todoCount} loading={todoLoading} next={next}>
        <ToDo loading={todoLoading} items={todoItems} bare />
      </Briefing>
      {overview}
    </div>
  );

}

// The one-line briefing: how many things wait for you, and the next event; the list opens below
function Briefing({ count, loading, next, children }) {
  const [open, setOpen] = useState(false);
  const when = next ? new Date(next.date).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' }) : '';
  return (
    <section aria-label="Briefing" className="rounded-2xl border border-border bg-surface">
      <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="inline-flex min-h-[40px] items-center gap-2 text-left text-sm font-semibold text-fg">
          <span className="min-w-[1.5rem] rounded-md bg-gold px-1.5 py-0.5 text-center text-xs font-bold tabular-nums text-gold-fg">{loading ? '…' : count}</span>
          {loading ? 'Checking what needs you…' : count ? `${count === 1 ? 'thing needs' : 'things need'} you` : 'Nothing needs you right now'}
          {count > 0 && <span className="text-primary">{open ? 'Hide' : 'Show'}</span>}
        </button>
        {next && <Link to="/admin/meetings" className="min-w-0 truncate text-sm text-muted hover:text-primary">Next event: <span className="font-semibold text-fg">{next.title}</span> · {when}{next.time ? `, ${next.time}` : ''}</Link>}
      </div>
      {open && <div className="border-t border-border px-4 pb-2">{children}</div>}
    </section>
  );
}
