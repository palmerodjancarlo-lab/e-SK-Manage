// src/pages/admin/BudgetBreakdown.jsx — Budget: the fiscal year's Annual Budget, then each PPA's
// appropriation by class (PS / MOOE / CO) against what was spent from it, and the breakdown
// Program → Project → Activity. "Spent" is approved, non-voided expenses only.
// cspell:words kabataan kagawad Tawiran
import { Fragment, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Link, useLocation } from 'react-router-dom';
import { ChevronLeft, FolderKanban, ClipboardList, Layers, AlertTriangle, Printer, PieChart, Eye, EyeOff } from 'lucide-react';
import api from '../../lib/api';
import { Card, CardContent, Spinner, EmptyState, PageHeader } from '../../components/ui';
import AnnualBudgetPanel from '../../components/finance/AnnualBudgetPanel';
import { cn, pesoFixed as peso } from '../../lib/utils';
import { STATUS_DOT, statusLabel } from '../../lib/programs';
import { CLASS_ORDER, CLASS_SHORT } from '../../lib/budget';
import { useAuth } from '../../context/auth-store';
import { isHead, ROLES } from '../../lib/roles';

const CUR = new Date().getFullYear();

function StatusPill({ status }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-0.5 text-xs font-semibold text-fg">
      <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', STATUS_DOT[status] || 'bg-subtle')} />{statusLabel(status)}
    </span>
  );
}

function UseBar({ total, spent, label }) {
  const pct = total > 0 ? Math.round((spent / total) * 100) : 0;
  const over = spent > total && total >= 0 && spent > 0;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2 text-xs">
        <span className="text-muted">{label || `Spent ${peso(spent)} of ${peso(total)}`}</span>
        <span className={cn('font-bold tabular-nums', over ? 'text-danger' : 'text-fg')}>{pct}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={Math.min(100, pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label || 'Budget used'}>
        <div className={cn('h-full rounded-full', over ? 'bg-danger' : 'bg-primary')} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
    </div>
  );
}

function Overview({ year, onOpen }) {
  const q = useQuery({ queryKey: ['budget', 'overview', year], queryFn: async () => (await api.get('/budget/overview', { params: { year } })).data.programs });
  const programs = q.data || [];
  if (q.isLoading) return <div className="flex justify-center py-16" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div>;
  if (programs.length === 0) return <EmptyState icon={FolderKanban} title={`No PPAs for FY ${year}`} description="Programs with this fiscal year appear here with their appropriation and spending." />;

  const groups = programs.reduce((acc, p) => { (acc[p.area || 'Other programs'] ||= []).push(p); return acc; }, {});
  const sum = programs.filter((p) => p.status !== 'cancelled').reduce((s, p) => {
    CLASS_ORDER.forEach((k) => { s.app[k] += p.appropriation[k]; s.spent[k] += p.spentByClass[k]; });
    s.app.total += p.totalBudget; s.spent.total += p.spent; return s;
  }, { app: { ps: 0, mooe: 0, co: 0, total: 0 }, spent: { ps: 0, mooe: 0, co: 0, total: 0 } });

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-surface">
      <table className="w-full min-w-[860px] text-sm">
        <thead>
          <tr className="bg-surface2 text-left text-xs font-bold uppercase tracking-wide text-muted">
            <th scope="col" className="px-3 py-2">PPA</th>
            {CLASS_ORDER.map((k) => <th key={k} scope="col" className="px-3 py-2 text-right">{CLASS_SHORT[k]}<span className="block font-normal normal-case">spent / appropriated</span></th>)}
            <th scope="col" className="px-3 py-2 text-right">Total</th>
            <th scope="col" className="w-40 px-3 py-2">Used</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(groups).map(([area, rows]) => (
            <Fragment key={area}>
              <tr className="bg-surface2/60"><td colSpan={6} className="px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-fg">{area}</td></tr>
              {rows.map((p) => (
                <tr key={p._id} className={cn('border-t border-border align-top', p.status === 'cancelled' && 'opacity-60')}>
                  <td className="px-3 py-2.5">
                    <button type="button" onClick={() => onOpen(p._id)} className="text-left font-semibold text-fg hover:text-primary hover:underline">{p.title}</button>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-subtle">{p.referenceCode && <span>{p.referenceCode}</span>}<StatusPill status={p.status} /></p>
                    {p.pending > 0 && <p className="mt-0.5 text-xs text-warning">{peso(p.pending)} waiting for approval</p>}
                  </td>
                  {CLASS_ORDER.map((k) => {
                    const over = p.overBy?.[k];
                    return (
                      <td key={k} className="px-3 py-2.5 text-right tabular-nums">
                        <span className={cn('font-semibold', over ? 'text-danger' : 'text-fg')}>{peso(p.spentByClass[k])}</span>
                        <span className="block text-xs text-subtle">of {peso(p.appropriation[k])}</span>
                        {over && <span className="block text-xs font-semibold text-danger">over by {peso(over)}</span>}
                      </td>
                    );
                  })}
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    <span className="font-bold text-fg">{peso(p.spent)}</span>
                    <span className="block text-xs text-subtle">of {peso(p.totalBudget)}</span>
                    {p.spentByClass.unclassified > 0 && <span className="block text-xs text-warning">{peso(p.spentByClass.unclassified)} unclassified</span>}
                  </td>
                  <td className="px-3 py-2.5"><UseBar total={p.totalBudget} spent={p.spent} label={p.remaining < 0 ? `${peso(-p.remaining)} over` : `${peso(p.remaining)} left`} /></td>
                </tr>
              ))}
            </Fragment>
          ))}
          <tr className="border-t-2 border-border bg-surface2 font-bold text-fg">
            <td className="px-3 py-2.5">Total (excluding cancelled)</td>
            {CLASS_ORDER.map((k) => <td key={k} className="px-3 py-2.5 text-right tabular-nums">{peso(sum.spent[k])}<span className="block text-xs font-normal text-subtle">of {peso(sum.app[k])}</span></td>)}
            <td className="px-3 py-2.5 text-right tabular-nums">{peso(sum.spent.total)}<span className="block text-xs font-normal text-subtle">of {peso(sum.app.total)}</span></td>
            <td className="px-3 py-2.5"><UseBar total={sum.app.total} spent={sum.spent.total} label={sum.app.total - sum.spent.total < 0 ? `${peso(sum.spent.total - sum.app.total)} over` : `${peso(sum.app.total - sum.spent.total)} left`} /></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function Detail({ id, onBack }) {
  const q = useQuery({ queryKey: ['budget', 'program', id], queryFn: async () => (await api.get(`/budget/program/${id}`)).data });
  const data = q.data;
  if (q.isLoading) return <div className="flex justify-center py-16" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div>;
  if (!data) return <EmptyState icon={FolderKanban} title="Not found" description="This program could not be loaded." />;
  const { program, projects } = data;

  return (
    <div className="space-y-6">
      <button type="button" onClick={onBack} className="inline-flex min-h-[36px] items-center gap-1 text-sm font-semibold text-muted hover:text-fg">
        <ChevronLeft className="h-4 w-4" /> All PPAs
      </button>

      <Card>
        <CardContent>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/12 text-primary"><Layers className="h-5 w-5" /></span>
              <div>
                <p className="text-lg font-extrabold text-fg">{program.title}</p>
                <p className="text-xs text-muted">{[program.area, program.referenceCode, program.fiscalYear && `FY ${program.fiscalYear}`].filter(Boolean).join(' · ')}</p>
              </div>
            </div>
            <StatusPill status={program.status} />
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {CLASS_ORDER.map((k) => (
              <div key={k} className="rounded-xl border border-border p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-muted">{CLASS_SHORT[k]}</p>
                <p className="mt-1 text-lg font-extrabold tabular-nums text-fg">{peso(Math.abs(program.appropriation[k] - program.spentByClass[k]))} <span className="text-xs font-semibold text-muted">{program.appropriation[k] - program.spentByClass[k] < 0 ? 'over' : 'left'}</span></p>
                <div className="mt-2"><UseBar total={program.appropriation[k]} spent={program.spentByClass[k]} /></div>
              </div>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[['Appropriation', program.totalBudget], ['Allocated to projects', program.allocated], ['Spent', program.spent], ['Remaining', program.remaining]].map(([l, v]) => (
              <div key={l} className="rounded-xl bg-surface2/60 p-3"><p className="text-xs uppercase tracking-wide text-muted">{l}</p><p className="text-lg font-extrabold tabular-nums text-fg">{peso(v)}</p></div>
            ))}
          </div>
          {program.unallocated > 0 && <p className="mt-2 text-xs text-muted">{peso(program.unallocated)} is not yet allocated to a project.</p>}
          {Object.keys(program.overBy || {}).length > 0 && (
            <p className="mt-2 flex items-start gap-1.5 text-xs font-semibold text-danger"><AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />Spending is over the appropriation in {Object.keys(program.overBy).map((k) => CLASS_SHORT[k]).join(', ')} — from expenses approved before the budget checks.</p>
          )}
        </CardContent>
      </Card>

      <div>
        <p className="mb-3 inline-flex items-center gap-2 text-sm font-bold text-fg"><FolderKanban className="h-4 w-4 text-primary" /> Projects</p>
        {projects.length === 0 ? (
          <EmptyState icon={FolderKanban} title="No projects" description="Add projects under this program to break the budget down." />
        ) : (
          <div className="space-y-4">
            {projects.map((pr) => (
              <Card key={pr._id}>
                <CardContent>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-fg">{pr.title}</p>
                    <StatusPill status={pr.status} />
                  </div>
                  <div className="mt-3"><UseBar total={pr.allocatedBudget} spent={pr.spent} label={`Spent ${peso(pr.spent)} of ${peso(pr.allocatedBudget)} allocated · activities estimated at ${peso(pr.estimated)}`} /></div>
                  {pr.activities.length > 0 && (
                    <div className="mt-4 space-y-2 border-t border-border pt-3">
                      <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted"><ClipboardList className="h-3.5 w-3.5" /> Activities</p>
                      {pr.activities.map((a) => (
                        <div key={a._id} className="flex items-center gap-3 rounded-xl bg-surface2/50 px-3 py-2">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-fg">{a.title}</p>
                            <p className="text-xs text-muted">Estimated {peso(a.estimatedCost)} · Spent {peso(a.spent)}</p>
                          </div>
                          <div className="w-28 shrink-0"><UseBar total={a.estimatedCost} spent={a.spent} label=" " /></div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// The Chairperson decides whether kabataan see each program's budget and what is left
// (manuscript objective 3c). Everyone else sees which way it is set.
function KabataanBudgetSwitch({ canChange }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['kabataan-view'], queryFn: async () => (await api.get('/budget/kabataan-view')).data });
  const m = useMutation({
    mutationFn: (show) => api.put('/budget/kabataan-view', { showProgramBudgets: show }),
    onSuccess: (r) => { toast.success(r.data.message); qc.invalidateQueries({ queryKey: ['kabataan-view'] }); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not change it.'),
  });
  if (q.isLoading || !q.data) return null;
  const on = q.data.showProgramBudgets;
  const Icon = on ? Eye : EyeOff;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-2 text-sm text-fg">
        <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <span>{on ? 'Kabataan see each public program’s budget, what was used and what is left.' : 'Kabataan see only what each program used, not its budget.'}</span>
      </p>
      {canChange && (
        <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 text-sm font-semibold text-fg">
          <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--primary))]" checked={on} disabled={m.isPending}
            onChange={(e) => m.mutate(e.target.checked)} />
          Show program budgets to kabataan
        </label>
      )}
    </div>
  );
}

export default function BudgetBreakdown() {
  const { user } = useAuth();
  const [openId, setOpenId] = useState(null);
  const [year, setYear] = useState(CUR);
  const canEdit = isHead(user?.role) || user?.role === ROLES.TREASURER;
  const base = useLocation().pathname.startsWith('/admin') ? '/admin' : '/sk';

  return (
    <div className="space-y-6">
      <PageHeader className="mb-0" title="Annual Budget"
        actions={canEdit ? (
          <>
            <Link to={`${base}/reports/utilization?year=${year}`}
              className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-full border border-border bg-surface px-4 text-sm font-semibold text-fg transition-colors hover:border-primary/40 hover:text-primary">
              <PieChart aria-hidden="true" className="h-4 w-4" /> Utilization report
            </Link>
            <Link to={`${base}/reports/annual-budget?year=${year}`}
              className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-full border border-border bg-surface px-4 text-sm font-semibold text-fg transition-colors hover:border-primary/40 hover:text-primary">
              <Printer aria-hidden="true" className="h-4 w-4" /> Print the Annual Budget
            </Link>
          </>
        ) : null}
        description="The year’s plan: the funds available, each PPA’s appropriation by class (PS, MOOE, CO), and what has been spent from it. Money received and spent day to day is in Funds & Expenses." />
      {openId ? <Detail id={openId} onBack={() => setOpenId(null)} /> : (
        <>
          <AnnualBudgetPanel canEdit={canEdit} canApprove={isHead(user?.role)} year={year} onYearChange={setYear} />
          <div>
            <h2 className="font-bold text-fg">FY {year} utilization by PPA</h2>
            <p className="text-sm text-muted">Spent is approved expenses only. Each expense is charged to its PPA’s PS, MOOE or CO.{canEdit && ' Print it with Utilization report above.'}</p>
          </div>
          <KabataanBudgetSwitch canChange={isHead(user?.role)} />
          <Overview year={year} onOpen={setOpenId} />
        </>
      )}
    </div>
  );
}
