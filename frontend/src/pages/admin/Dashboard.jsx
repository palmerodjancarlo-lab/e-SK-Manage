// src/pages/admin/Dashboard.jsx — Head Console home for the SK Chairperson.
// cspell:words kabataan kagawad Tawiran Marinduque
// Built to be read in seconds: what is waiting on the Chairperson (To Do, each with one action) and
// what is coming, three figures, then each program's budget (the ISO evaluators asked to see the
// share of the budget each PPA got, clickable to its summary) and the kabataan profile.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Megaphone, CalendarPlus, UserPlus, IdCard, Receipt, CalendarClock, Wallet, Users, Lightbulb, Gift, PieChart, Landmark, FolderPlus } from 'lucide-react';
import api from '../../lib/api';
import { Spinner } from '../../components/ui';
import { DashHeader, Panel, Donut, ActivityList } from '../../components/dashboard/kit';
import { Ledger, BudgetUse, ProgramBudgets, StageBreakdown, PhysicalProgress, NeedsAttention, YearPicker } from '../../components/dashboard/charts';
import { useMoneyFlow, pendingApprovals, useTermYears } from '../../lib/moneyFlow';
import { stageOf } from '../../lib/programs';
import { useMoneyTodo } from '../../lib/moneyTodo';
import StageSuggestion from '../../components/programs/StageSuggestion';
import { useStageSuggestions } from '../../lib/stageSuggestions';
import { isPastEvent } from '../../lib/events';

const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n) => Number(n || 0).toLocaleString('en-PH');
const WEEK_MS = 7 * 864e5;
const today = (t) => new Date(t).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

// The award levels of the SK's matrix, lowest first, with their medal colours
const LEVELS = [['bronze', 'Bronze', '#C98A55'], ['silver', 'Silver', '#AEB6C4'], ['gold', 'Gold', '#E0B300'], ['platinum', 'Platinum', '#8FA3C8']];

// KK points at a glance (the pre-defense panel: "put the points on the admin dashboard"): how many
// members reached each award level this year, and the top five
function KkPoints({ data, loading }) {
  if (loading) return <div className="h-40 animate-pulse rounded-lg bg-surface2" />;
  const s = data?.summary;
  const top = (data?.leaderboard || []).slice(0, 5);
  return (
    <div className="flex h-full flex-col gap-4">
      <ul className="grid grid-cols-4 gap-2">
        {LEVELS.map(([k, label, colour]) => (
          <li key={k} className="rounded-lg border border-border px-2 py-2 text-center">
            <span aria-hidden="true" className="mx-auto block h-2.5 w-2.5 rounded-full" style={{ background: colour }} />
            <span className="mt-1 block font-display text-xl font-bold tabular-nums text-fg">{num(s?.levels?.[k])}</span>
            <span className="block text-[11px] text-muted">{label}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-subtle">{num(s?.withPoints)} of {num(s?.members)} members have points this year{s?.waiting ? ` · ${num(s.waiting)} still need a KK Assembly to qualify` : ''}.</p>
      {top.length === 0 ? <p className="text-sm text-muted">No member has points yet this year.</p> : (
        <ol className="divide-y divide-border">
          {top.map((m, i) => (
            <li key={m._id} className="flex items-center gap-3 py-2 text-sm">
              <span className="w-5 shrink-0 text-right font-semibold tabular-nums text-subtle">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate font-semibold text-fg">{m.firstName} {m.lastName}</span>
              <span className="shrink-0 text-xs text-muted">{m.level ? m.levelLabel.replace(' KK Member', '') : 'No level yet'}</span>
              <span className="w-14 shrink-0 text-right font-bold tabular-nums text-fg">{num(m.points)} pts</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

const ACTIONS = [
  { to: '/admin/announcements', label: 'Post announcement', icon: Megaphone },
  { to: '/admin/meetings', label: 'New event', icon: CalendarPlus },
  { to: '/admin/create-sk', label: 'Add SK officer', icon: UserPlus, primary: true },
];

export default function AdminDashboard() {
  const [now] = useState(() => Date.now());
  const YEAR = new Date().getFullYear();

  const statsQ = useQuery({ queryKey: ['admin', 'stats'], queryFn: async () => (await api.get('/admin/stats')).data.stats });
  const meetQ = useQuery({ queryKey: ['meetings'], queryFn: async () => (await api.get('/meetings')).data.meetings });
  const dueQ = useStageSuggestions();
  const logQ = useQuery({ queryKey: ['admin', 'logs'], retry: false, queryFn: async () => (await api.get('/admin/logs')).data.logs || [] });
  const termYears = useTermYears();
  const [fy, setFy] = useState(YEAR);
  const flowQ = useMoneyFlow(fy);
  const fyProgQ = useQuery({ queryKey: ['budget-overview', fy], retry: false, queryFn: async () => (await api.get('/budget/overview', { params: { year: fy } })).data.programs || [] });
  const todoQ = useMoneyTodo();
  const projCountQ = useQuery({ queryKey: ['project-counts', fy], retry: false, queryFn: async () => (await api.get('/programs/project-counts', { params: { year: fy } })).data });
  const pointsQ = useQuery({ queryKey: ['leaderboard', YEAR], retry: false, queryFn: async () => (await api.get('/points/leaderboard')).data });

  const s = statsQ.data || {};
  if (statsQ.isLoading) return <div className="flex justify-center py-20" role="status"><Spinner className="h-8 w-8 text-primary" /><span className="sr-only">Loading…</span></div>;

  const upcoming = (Array.isArray(meetQ.data) ? meetQ.data : []).filter((m) => !isPastEvent(m, now)).sort((a, b) => new Date(a.date) - new Date(b.date));
  const due = dueQ.data || [];

  const flow = flowQ.data;
  const ft = flow?.total || {};
  const fb = flow?.budget || {};
  const busy = flowQ.isLoading;
  const fig = (v) => (busy ? '…' : peso(v));
  const age = s.ageGroups || {};


  const next = upcoming[0];

  const figures = (
    <>
      <Ledger items={[
        { label: 'Annual Budget', value: busy ? '…' : fb.approved == null ? 'Not approved' : peso(fb.approved), note: fb.approved == null ? `The ${fy} Annual Budget is still a draft` : `The SK Fund for ${fy}`, to: '/admin/budget' },
        { label: 'Allocated Budget', value: fig(ft.allocated), note: fb.unallocated != null ? `${peso(fb.unallocated)} not allocated yet` : 'Given to programs', to: '/admin/budget' },
        { label: 'Spent', value: fig(ft.obligated), note: 'Approved expenses', to: '/admin/finance?tab=expenses' },
        { label: 'Pending approvals', value: todoQ.isLoading ? '…' : num(pendingApprovals(todoQ.data)), note: 'Approvals and verifications waiting for you', to: '/admin/finance' },
        { label: 'Active programs', value: fyProgQ.isLoading ? '…' : num((fyProgQ.data || []).filter((p) => stageOf(p.status) === 'ongoing').length), note: `Ongoing, of ${num((fyProgQ.data || []).filter((p) => p.status !== 'cancelled').length)} in FY ${fy}`, to: '/admin/programs' },
      ]} />
    </>
  );
  const budgetUse = <Panel title={`${fy} budget use`} to="/admin/budget" linkLabel="Annual Budget"><BudgetUse flow={flow} loading={busy} error={flowQ.isError} /></Panel>;
  const byProgram = <Panel title="Budget by program" to="/admin/budget" linkLabel="All programs"><ProgramBudgets flow={flow} loading={busy} error={flowQ.isError} to="/admin/budget" /></Panel>;
  const pc = projCountQ.data?.counts;
  const stages = (
    <Panel title="Programs by stage" to="/admin/programs" linkLabel="Programs">
      <StageBreakdown programs={fyProgQ.data || []} loading={fyProgQ.isLoading} error={fyProgQ.isError} />
      {/* the projects inside them (the SRS: proposed, ongoing and completed projects) */}
      {pc && (
        <p className="mt-4 border-t border-border pt-3 text-sm text-muted">
          <b className="text-fg">{num(projCountQ.data.total)} projects</b>: {num(pc.planned)} proposed · {num(pc.ongoing)} ongoing · {num(pc.completed)} completed{pc.cancelled ? ` · ${num(pc.cancelled)} cancelled` : ''}
        </p>
      )}
    </Panel>
  );
  const kkPoints = <Panel title={`KK points, ${YEAR}`} note="Members per award level, and the top five" to="/admin/rewards" linkLabel="Rewards & Points"><KkPoints data={pointsQ.data} loading={pointsQ.isLoading} /></Panel>;
  const workDone = <Panel title="Work done" note="Physical accomplishment, from completed activities" to="/admin/programs" linkLabel="Programs"><PhysicalProgress flow={flow} loading={busy} error={flowQ.isError} /></Panel>;
  const attention = (
    <Panel title="To Do" to="/admin/programs" linkLabel="Programs">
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
  // the overview of the year's money and programs, in cards two to a row (the user's reference, 2026-11-30)
  const row = 'grid items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]';
  const overview = (
    <>
      {figures}
      <div className={row}>{budgetUse}{byProgram}</div>
      <div className={row}>{stages}{attention}</div>
      <div className={row}>{workDone}{members}</div>
      <div className={row}>{kkPoints}{activity}</div>
    </>
  );
  // what is waiting on the Chairperson now comes in the notification bell (utils/reminders.js);
  // the next event stays here, under the title
  const when = next ? new Date(next.date).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' }) : '';
  const header = <DashHeader title="Dashboard" actions={ACTIONS}
    extra={<YearPicker value={fy} onChange={setFy} years={termYears.years.includes(YEAR) ? termYears.years : [...termYears.years, YEAR]} />}
    sub={<>{`${today(now)} · Fiscal year ${YEAR}`}{next && <Link to="/admin/meetings" className="min-w-0 truncate hover:text-primary">· Next event: <span className="font-semibold text-fg">{next.title}</span>, {when}{next.time ? `, ${next.time}` : ''}</Link>}</>} />;

  return (
    <div className="space-y-4">
      {header}
      {overview}
    </div>
  );

}

