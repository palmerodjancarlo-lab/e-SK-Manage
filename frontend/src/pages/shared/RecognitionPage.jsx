// src/pages/shared/RecognitionPage.jsx — "Rewards & Points" for the SK Chairperson and Secretary.
// Follows the SK's award matrix: members earn fixed points per activity, the year's total
// places them in a recognition level, and a KK Assembly attendance is required to qualify.
// Officers see the standings, give points that need a written reason, and word the recognition.
// They also keep the reward catalog members redeem points for, and hand out the rewards (pickups).
import ListAwardCard from '../../components/rewards/ListAwardCard';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Award, Users, Medal, CalendarX, FileSpreadsheet, Printer, Search, Check, X, ListOrdered, BookOpen, ShieldCheck, Gift, Ticket } from 'lucide-react';
import api from '../../lib/api';
import { useConfirm } from '../../context/confirm-store';
import { PageHeader, Card, CardContent, Spinner, Button, Input, Select, EmptyState, StatCard } from '../../components/ui';
import { CriteriaTable, LevelsTable, LevelBadge, AssemblyRule } from '../../components/points/MatrixTables';
import { useMatrix, printStandings, downloadStandings, standingText } from '../../lib/awards';
import { cn } from '../../lib/utils';
import AvatarItemsAdmin from '../../components/gamify/AvatarItemsAdmin';
import RewardCatalogAdmin from '../../components/rewards/RewardCatalogAdmin';
import RedemptionQueue from '../../components/rewards/RedemptionQueue';

const TABS = [
  { k: 'standings', label: 'Leaderboard', icon: ListOrdered },
  { k: 'award', label: 'Give points', icon: Award },
  { k: 'pickups', label: 'Redeem', icon: Ticket },
  { k: 'rewards', label: 'Reward Catalog', icon: Gift },
  { k: 'matrix', label: 'Point rules', icon: BookOpen },
];

function Center() { return <div className="flex justify-center py-16" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div>; }

export default function RecognitionPage() {
  const qc = useQueryClient();
  const matrixQ = useMatrix();
  const thisYear = matrixQ.data?.year || new Date().getFullYear();
  const [yearSel, setYearSel] = useState('');
  const year = Number(yearSel) || thisYear;
  const [params] = useSearchParams();
  const [tab, setTab] = useState(() => (TABS.some((t) => t.k === params.get('tab')) ? params.get('tab') : 'standings'));
  // Give points: one member, or a registration list (a link from a list opens that one)
  const [awardMode, setAwardMode] = useState(() => (params.get('list') ? 'list' : 'one'));
  const [q, setQ] = useState('');
  const [show, setShow] = useState('all');

  const standingsQ = useQuery({
    queryKey: ['standings', year],
    queryFn: async () => (await api.get('/points/standings', { params: { year } })).data,
  });
  const data = standingsQ.data;
  const all = data?.standings || [];
  const sum = data?.summary || {};
  const term = q.trim().toLowerCase();
  const rows = all
    .filter((s) => show === 'all' || (show === 'qualified' ? s.qualified : show === 'no-assembly' ? (s.level && !s.attendedAssembly) : s.qualified && s.level === show))
    .filter((s) => !term || `${s.firstName} ${s.lastName} ${s.purok}`.toLowerCase().includes(term));

  const exportList = (kind) => {
    if (!data) return;
    if (kind === 'xls') downloadStandings(data);
    else if (!printStandings(data)) toast.error('Allow pop-ups to print.');
  };

  const levelsTotal = (sum.platinum ?? 0) + (sum.gold ?? 0) + (sum.silver ?? 0) + (sum.bronze ?? 0);
  const num = (n) => Number(n || 0).toLocaleString('en-PH');
  return (
    <>
      <PageHeader title="Rewards & Points"
        actions={tab === 'standings' ? (
          <>
            <Button onClick={() => setTab('award')}><Award className="h-4 w-4" /> Give points</Button>
            <Button variant="outline" disabled={!all.length} onClick={() => exportList('xls')}><FileSpreadsheet className="h-4 w-4" /> Excel</Button>
            <Button variant="outline" disabled={!all.length} onClick={() => exportList('print')}><Printer className="h-4 w-4" /> Print / PDF</Button>
          </>
        ) : null} />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label={`Qualified in ${year}`} value={sum.qualified ?? 0} icon={ShieldCheck} tone="success" hint={`of ${sum.members ?? 0} members`} />
        <StatCard label="Award levels" value={num(levelsTotal)} icon={Medal} tone="primary"
          hint={levelsTotal ? `Platinum ${sum.platinum ?? 0} · Gold ${sum.gold ?? 0} · Silver ${sum.silver ?? 0} · Bronze ${sum.bronze ?? 0}` : 'No one has reached a level yet'} />
        <StatCard label="Missed the KK Assembly" value={sum.noAssembly ?? 0} icon={CalendarX} tone="warning" hint="Have points, but need one KK Assembly to get a level" />
      </div>

      <div className="mb-5 flex max-w-full gap-1 overflow-x-auto rounded-xl bg-surface2 p-1 [scrollbar-width:thin] [&>*]:shrink-0 [&>*]:whitespace-nowrap sm:inline-flex" role="tablist" aria-label="Rewards and points sections">
        {TABS.map((t) => (
          <button key={t.k} type="button" role="tab" aria-selected={tab === t.k} onClick={() => setTab(t.k)}
            className={cn('inline-flex min-h-[36px] items-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors',
              tab === t.k ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>
            <t.icon aria-hidden="true" className="h-4 w-4" />{t.label}
          </button>
        ))}
      </div>

      {tab === 'standings' && (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
              <input aria-label="Search members" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search members…" className="input w-full pl-9" />
            </div>
            <Select aria-label="Show" value={show} onChange={(e) => setShow(e.target.value)}>
              <option value="all">All members</option>
              <option value="qualified">Qualified</option>
              {(data?.levels || []).map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
              <option value="no-assembly">Points but no KK Assembly</option>
            </Select>
            <Select aria-label="Year" value={year} onChange={(e) => setYearSel(e.target.value)}>
              {[thisYear, thisYear - 1, thisYear - 2].map((y) => <option key={y} value={y}>{y}</option>)}
            </Select>
          </div>

          {standingsQ.isLoading ? <Center />
            : standingsQ.isError ? <EmptyState icon={Users} title="Couldn’t load the standings" description="Check your connection and try again." action={<Button onClick={() => standingsQ.refetch()}>Try again</Button>} />
            : all.length === 0 ? <EmptyState icon={Users} title="No KK members yet" description="Members appear here once they register." />
            : rows.length === 0 ? <EmptyState icon={Search} title="No member matches" description="Try another name or filter." />
            : (
              <div tabIndex={0} role="region" aria-label="Leaderboard" className="overflow-x-auto rounded-xl border border-border bg-surface">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="bg-surface2 text-left text-xs font-bold uppercase tracking-wide text-muted">
                      <th scope="col" className="w-12 px-3 py-2 text-center">No.</th>
                      <th scope="col" className="px-3 py-2">Member</th>
                      <th scope="col" className="px-3 py-2 text-right">Points</th>
                      <th scope="col" className="px-3 py-2">KK Assembly</th>
                      <th scope="col" className="px-3 py-2">Award level</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {rows.map((s, i) => (
                      <tr key={s._id}>
                        <td className="px-3 py-2.5 text-center tabular-nums text-subtle">{i + 1}</td>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-fg">{s.lastName}, {s.firstName}</p>
                          <p className="text-xs text-subtle">{[s.purok, s.idVerified ? '' : 'Residency not yet verified'].filter(Boolean).join(' · ') || '—'}</p>
                        </td>
                        <td className="px-3 py-2.5 text-right text-base font-bold tabular-nums text-fg">{s.total}</td>
                        <td className="px-3 py-2.5">
                          {s.attendedAssembly
                            ? <span className="inline-flex items-center gap-1 text-success"><Check aria-hidden="true" className="h-4 w-4" /> Complied</span>
                            : <span className="inline-flex items-center gap-1 text-muted"><X aria-hidden="true" className="h-4 w-4" /> Not yet</span>}
                        </td>
                        <td className="px-3 py-2.5" title={standingText(s)}>
                          <LevelBadge level={s.level} label={s.levelLabel} />
                          {s.level && !s.qualified && <span className="mt-0.5 block text-xs text-warning">Not qualified: needs a KK Assembly</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        </>
      )}

      {tab === 'award' && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,32rem)_1fr]">
          {/* One form: give points to one member, or to everyone on a registration list */}
          <div className="space-y-3">
            <div className="flex gap-1 rounded-xl bg-surface2 p-1" role="tablist" aria-label="Give points to">
              {[['one', 'One member'], ['list', 'From a registration list']].map(([k, label]) => (
                <button key={k} type="button" role="tab" aria-selected={awardMode === k} onClick={() => setAwardMode(k)}
                  className={cn('min-h-[44px] flex-1 rounded-lg px-3 text-sm font-semibold transition-colors', awardMode === k ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>{label}</button>
              ))}
            </div>
            {awardMode === 'one'
              ? <AwardCard matrix={matrixQ.data} members={all.filter((s) => s.idVerified)} loading={standingsQ.isLoading || matrixQ.isLoading}
                  onDone={() => qc.invalidateQueries({ queryKey: ['standings'] })} />
              : <ListAwardCard matrix={matrixQ.data} initialList={params.get('list') || ''} onDone={() => qc.invalidateQueries({ queryKey: ['standings'] })} />}
          </div>
          <div className="space-y-3 text-sm text-muted">
            <p className="rounded-xl border border-border bg-surface px-4 py-3">
              <span className="font-semibold text-fg">Attendance points are automatic.</span> A member earns them by scanning the event QR code or by being marked present at the event.
            </p>
            <p className="rounded-xl border border-border bg-surface px-4 py-3">
              <span className="font-semibold text-fg">Use this for points that need your judgment</span>: volunteering, active participation, leadership, or attendance taken on paper. The amount comes from the point rules; the reason you write is the record, and it is kept in the Audit Logs.
            </p>
            <p className="rounded-xl border border-border bg-surface px-4 py-3">
              <span className="font-semibold text-fg">No double counting.</span> Members on a registration list can’t get points from that list twice.
            </p>
          </div>
        </div>
      )}

      {tab === 'matrix' && (
        matrixQ.isLoading ? <Center /> : <MatrixPanel matrix={matrixQ.data} onSaved={() => { qc.invalidateQueries({ queryKey: ['award-matrix'] }); qc.invalidateQueries({ queryKey: ['standings'] }); }} />
      )}

      {tab === 'rewards' && <div className="space-y-6"><RewardCatalogAdmin /><AvatarItemsAdmin /></div>}
      {tab === 'pickups' && <RedemptionQueue />}
    </>
  );
}

function AwardCard({ matrix, members, loading, onDone }) {
  const [userId, setUserId] = useState('');
  const [criterion, setCriterion] = useState('');
  const [reason, setReason] = useState('');
  const picked = (matrix?.criteria || []).find((c) => c.key === criterion);
  const confirm = useConfirm();
  const m = useMutation({
    mutationFn: (again = false) => api.post('/points/award', { userId, criterion, reason: reason.trim(), ...(again ? { allowDuplicate: true } : {}) }),
    onSuccess: (r) => { toast.success(r.data.message || 'Points given.'); setUserId(''); setReason(''); onDone(); },
    onError: async (e) => {
      // the same award was just given (a second click, or another officer): ask before giving it again
      if (e.response?.status === 409 && e.response?.data?.duplicate) {
        if (await confirm({ title: 'Give the same award again?', message: e.response.data.message, confirmLabel: 'Give it again' })) m.mutate(true);
        return;
      }
      toast.error(e.response?.data?.message || 'Could not give the points.');
    },
  });
  const submit = (e) => {
    e.preventDefault();
    if (!userId) return toast.error('Choose a member.');
    if (!criterion) return toast.error('Choose what the points are for.');
    if (reason.trim().length < 3) return toast.error('Write the reason.');
    m.mutate(false);
  };
  return (
    <Card>
      <CardContent>
        <h2 className="flex items-center gap-2 font-bold text-fg"><Award aria-hidden="true" className="h-5 w-5 text-primary" /> Give points</h2>
        <form onSubmit={submit} className="mt-4 space-y-4">
          <Select label="KK member" value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">{loading ? 'Loading members…' : members.length ? 'Choose a member…' : 'No verified members yet'}</option>
            {[...members].sort((a, b) => a.lastName.localeCompare(b.lastName)).map((u) => <option key={u._id} value={u._id}>{u.lastName}, {u.firstName}{u.purok ? ` · ${u.purok}` : ''}</option>)}
          </Select>
          <Select label="Points for" value={criterion} onChange={(e) => setCriterion(e.target.value)}>
            <option value="">Choose a criterion…</option>
            {(matrix?.criteria || []).map((c) => <option key={c.key} value={c.key}>{c.label} · {c.points} pts</option>)}
          </Select>
          {picked && <p className="-mt-2 text-xs text-muted">{picked.description}. Proof: {picked.verification.toLowerCase()}.</p>}
          <Input label="Reason (saved as the record)" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Led the registration team at the Linis Tawiran clean-up" />
          <Button type="submit" loading={m.isPending} className="w-full">{picked ? `Give ${picked.points} points` : 'Give points'}</Button>
        </form>
      </CardContent>
    </Card>
  );
}

function MatrixPanel({ matrix, onSaved }) {
  const [values, setValues] = useState(() => Object.fromEntries((matrix?.levels || []).map((l) => [l.key, l.recognition])));
  const changed = (matrix?.levels || []).some((l) => (values[l.key] ?? '') !== l.recognition);
  const m = useMutation({
    mutationFn: () => api.put('/points/matrix/recognition', values),
    onSuccess: (r) => { toast.success(r.data.message || 'Saved.'); onSaved(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });
  return (
    <div className="max-w-4xl space-y-6">
      <section aria-labelledby="mx-criteria" className="space-y-2">
        <h2 id="mx-criteria" className="font-bold text-fg">1. Criteria and point system</h2>
        <p className="text-sm text-muted">From the SK’s “Aktibong Kabataan: KK Member Incentive and Reward Program”. Points are the same for every member and are set by the matrix, not typed in.</p>
        <CriteriaTable criteria={matrix?.criteria} showVerification />
      </section>
      <section aria-labelledby="mx-levels" className="space-y-2">
        <h2 id="mx-levels" className="font-bold text-fg">2. Reward classification</h2>
        <p className="text-sm text-muted">Write what each level receives (for example the token or incentive the SK has approved). Members see this wording.</p>
        <LevelsTable levels={matrix?.levels} edit={{ values, onChange: (k, v) => setValues((s) => ({ ...s, [k]: v })) }} />
        <div className="flex justify-end">
          <Button disabled={!changed} loading={m.isPending} onClick={() => m.mutate()}>Save recognition</Button>
        </div>
        <AssemblyRule text={matrix?.assemblyRule} />
      </section>
    </div>
  );
}
