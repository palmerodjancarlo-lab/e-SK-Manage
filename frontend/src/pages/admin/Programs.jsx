import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Plus, Pencil, Trash2, FolderKanban, Search, CalendarRange, Wallet, ChevronRight, Activity, CircleDashed, Hash, Users, EyeOff, ListChecks, Info, AlertTriangle, CheckCircle2, UsersRound } from 'lucide-react';
import api from '../../lib/api';
import { pesoFixed as peso, cn } from '../../lib/utils';
import { isHead } from '../../lib/roles';
import { programIcon, STATUS_DOT, PROGRAM_STAGES, stageOf, statusLabel } from '../../lib/programs';
import { useBudgetRef, useAnnualBudget, useCommittees, responsibleOptions, accountLabel, CLASS_FIELD, CLASS_ORDER, CLASS_SHORT } from '../../lib/budget';
import ProgramDetail from '../../components/programs/ProgramDetail';
import StageTrack from '../../components/programs/StageTrack';
import CommitteesModal from '../../components/programs/CommitteesModal';
import { useAuth } from '../../context/auth-store';
import {
  PageHeader, Card, CardContent, Spinner, Button, Input, Textarea, Select,
  Modal, EmptyState, IconButton, StatCard,
} from '../../components/ui';
import ArchiveLink from '../../components/ui/ArchiveLink';

const CATS = ['Youth Development', 'Health', 'Livelihood', 'Education', 'Environment', 'Sports', 'Peace and Order', 'Other'];
const CENTERS = ['Health', 'Education', 'Economic Empowerment', 'Social Inclusion and Equity', 'Governance', 'Active Citizenship', 'Environment', 'Global Mobility', 'Peace-Building and Security'];
const IMPL = ['January - December', '1st Quarter (Jan-Mar)', '2nd Quarter (Apr-Jun)', '3rd Quarter (Jul-Sep)', '4th Quarter (Oct-Dec)', '1st Semester (Jan-Jun)', '2nd Semester (Jul-Dec)'];
const CUR = new Date().getFullYear();
const YEARS = [CUR - 1, CUR, CUR + 1, CUR + 2, CUR + 3];
const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');
const num = (v) => Number(v) || 0;
const FILTERS = ['all', ...PROGRAM_STAGES];

function SectionLabel({ children, hint }) {
  return (
    <div className="border-t border-border pt-4">
      <p className="text-xs font-bold uppercase tracking-wide text-subtle">{children}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

// Select with the listed options plus an "Other…" escape that reveals a text field.
function ComboField({ label, options, value, onChange, placeholder, hint, labelOf = (o) => o }) {
  const keys = options.map((o) => (typeof o === 'string' ? o : o.value));
  const [custom, setCustom] = useState(!!value && !keys.includes(value));
  const handle = (e) => {
    const v = e.target.value;
    if (v === '__other__') { setCustom(true); onChange(''); }
    else { setCustom(false); onChange(v); }
  };
  return (
    <div>
      <Select label={label} value={custom ? '__other__' : value} onChange={handle} hint={custom ? undefined : hint}>
        <option value="">Select…</option>
        {options.map((o) => (typeof o === 'string'
          ? <option key={o} value={o}>{labelOf(o)}</option>
          : <option key={o.value} value={o.value}>{o.label}</option>))}
        <option value="__other__">Other (type it in)…</option>
      </Select>
      {custom && <Input className="mt-2" aria-label={`${label} — other`} placeholder={placeholder || 'Type a value'} value={value} onChange={(e) => onChange(e.target.value)} hint={hint} />}
    </div>
  );
}

// Shared by the Head Console and the SK Console. Only the Chairperson manages
// programs (the API enforces this); other officers get the same view, read-only.
export default function Programs() {
  const { user } = useAuth();
  const canManage = isHead(user?.role);
  const qc = useQueryClient();
  const [modal, setModal] = useState(null);
  const [del, setDel] = useState(null);
  const [openId, setOpenId] = useState(null); // details panel (reads the live list so it refreshes)
  const [committeesOpen, setCommitteesOpen] = useState(false);
  const committeesQ = useCommittees();
  // Committees this officer heads; they may post updates and files on those committees' PPAs
  const myCommittees = (committeesQ.data || []).filter((c) => c.head && String(c.head._id) === String(user?._id)).map((c) => c.name);

  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');

  const { data: programs = [], isLoading } = useQuery({
    queryKey: ['programs'],
    queryFn: async () => { const { data } = await api.get('/programs'); return data.programs || data; },
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['programs'] });
    qc.invalidateQueries({ queryKey: ['annual-budget'] });
    qc.invalidateQueries({ queryKey: ['budget'] });
  };
  const delM = useMutation({ mutationFn: (id) => api.delete(`/programs/${id}`), onSuccess: () => { toast.success('Program moved to the Archive.'); setDel(null); refresh(); }, onError: (e) => toast.error(e.response?.data?.message || 'Failed.') });

  const all = useMemo(() => (Array.isArray(programs) ? programs : []).map((p) => ({ ...p, status: stageOf(p.status) })), [programs]);
  const term = q.trim().toLowerCase();
  const list = all
    .filter((p) => status === 'all' || p.status === status)
    .filter((p) => !term || `${p.title} ${p.description || ''} ${p.category || ''} ${p.referenceCode || ''} ${p.area || ''} ${p.personResponsible || ''}`.toLowerCase().includes(term));
  const count = (st) => (st === 'all' ? all.length : all.filter((p) => p.status === st).length);
  const totalBudget = all.filter((p) => p.status !== 'cancelled').reduce((n, p) => n + num(p.totalBudget), 0);
  const openNew = () => setModal({ mode: 'create', data: {} });

  return (
    <>
      <PageHeader title="Programs & Projects"
        description={canManage
          ? 'Plan the SK’s programs, projects and activities (PPAs) with their appropriations and ABYIP/CBYDP details.'
          : 'The SK’s programs, projects and activities (PPAs), their appropriations and stage. The SK Chairperson manages this list.'}
        actions={canManage ? (
          <>
            <ArchiveLink tab="programs" />
            <Button variant="outline" onClick={() => setCommitteesOpen(true)}><UsersRound className="h-4 w-4" /> Committees</Button>
            <Button onClick={openNew}><Plus className="h-4 w-4" /> New program</Button>
          </>
        ) : null} />

      {isLoading ? <div className="flex justify-center py-16" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div>
        : all.length === 0 ? <EmptyState icon={FolderKanban} title="No programs yet" description={canManage ? 'Create the first program — projects and activities are added under it.' : 'Programs created by the SK Chairperson will appear here.'} action={canManage ? <Button onClick={openNew}><Plus className="h-4 w-4" /> New program</Button> : null} />
        : (
          <>
            <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatCard label="Programs" value={all.length} icon={FolderKanban} tone="primary" />
              <StatCard label="Ongoing" value={count('ongoing')} icon={Activity} tone="warning" />
              <StatCard label="Proposed" value={count('proposed')} icon={CircleDashed} tone="info" hint="Not yet shown to kabataan" />
              <StatCard label="Appropriated, all years" value={peso(totalBudget)} icon={Wallet} tone="success" hint="Every PPA on record except cancelled. The Annual Budget shows one year." />
            </div>

            <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-surface2 p-1 [scrollbar-width:thin] [&>*]:shrink-0 [&>*]:whitespace-nowrap" role="group" aria-label="Filter by stage">
                {FILTERS.map((st) => (
                  <button key={st} type="button" aria-pressed={status === st} onClick={() => setStatus(st)}
                    className={cn('inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors',
                      status === st ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>
                    {st !== 'all' && <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', STATUS_DOT[st])} />}
                    {st === 'all' ? 'All' : statusLabel(st)}
                    <span className="rounded bg-surface2 px-1.5 text-xs tabular-nums text-muted">{count(st)}</span>
                  </button>
                ))}
              </div>
              <div className="lg:w-72">
                <Input type="search" aria-label="Search programs" placeholder="Search programs…" value={q} onChange={(e) => setQ(e.target.value)} leftIcon={<Search className="h-4 w-4" />} />
              </div>
            </div>

            {list.length === 0 ? (
              <EmptyState icon={FolderKanban} title="No programs match" description="Try another stage or search term." />
            ) : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {list.map((p) => {
                  const Icon = programIcon(p.category);
                  const who = [p.beneficiaryCount != null ? `${p.beneficiaryCount.toLocaleString()} people` : '', (p.beneficiaryGroups || []).join(', '), p.openAge ? 'open age' : ''].filter(Boolean).join(' · ') || p.targetBeneficiaries;
                  return (
                    <Card key={p._id} className="flex flex-col transition-shadow hover:shadow-pop">
                      <CardContent className="flex flex-1 flex-col">
                        <div className="flex items-start justify-between gap-3">
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon aria-hidden="true" className="h-5 w-5" /></span>
                          <span className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-0.5 text-xs font-semibold text-fg">
                            <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', STATUS_DOT[p.status] || 'bg-subtle')} />{statusLabel(p.status)}
                          </span>
                        </div>
                        <h3 className="mt-3 font-bold leading-snug text-fg">
                          <button type="button" className="text-left hover:text-primary hover:underline" onClick={() => setOpenId(p._id)}>{p.title}</button>
                        </h3>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
                          {p.category}{p.fiscalYear ? ` · FY ${p.fiscalYear}` : ''}
                          {p.showToKabataan === false && <span className="inline-flex items-center gap-1 rounded-full bg-surface2 px-2 py-0.5 text-xs"><EyeOff aria-hidden="true" className="h-3 w-3" /> Hidden from kabataan</span>}
                        </p>
                        {p.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{p.description}</p>}
                        <StageTrack status={p.status} compact className="mt-4" />
                        <dl className="mb-4 mt-4 grid grid-cols-2 gap-3 rounded-lg bg-surface2/60 p-3 text-xs">
                          <div><dt className="flex items-center gap-1 text-subtle"><Wallet aria-hidden="true" className="h-3.5 w-3.5" />Appropriation</dt><dd className="mt-0.5 font-semibold tabular-nums text-fg">{peso(p.totalBudget || 0)}</dd></div>
                          <div><dt className="flex items-center gap-1 text-subtle"><CalendarRange aria-hidden="true" className="h-3.5 w-3.5" />Timeline</dt><dd className="mt-0.5 font-semibold text-fg">{fmt(p.startDate)} – {fmt(p.endDate)}</dd></div>
                          {who && <div className="col-span-2"><dt className="flex items-center gap-1 text-subtle"><Users aria-hidden="true" className="h-3.5 w-3.5" />For</dt><dd className="mt-0.5 line-clamp-2 font-medium text-fg">{who}</dd></div>}
                          {(p.referenceCode || p.personResponsible) && (
                            <div className="col-span-2"><dt className="flex items-center gap-1 text-subtle"><Hash aria-hidden="true" className="h-3.5 w-3.5" />Code · Responsible</dt><dd className="mt-0.5 truncate font-medium text-fg">{[p.referenceCode, p.personResponsible].filter(Boolean).join(' · ')}</dd></div>
                          )}
                        </dl>
                        <div className="mt-auto flex flex-wrap items-center gap-1 border-t border-border pt-3">
                          <button type="button" onClick={() => setOpenId(p._id)} className="inline-flex min-h-[36px] items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary hover:bg-primary/5">
                            <ListChecks aria-hidden="true" className="h-4 w-4" /> Open details
                            {(p.progressUpdates?.length || 0) + (p.documents?.length || 0) > 0 && <span className="rounded bg-primary/10 px-1.5 text-xs tabular-nums">{(p.progressUpdates?.length || 0) + (p.documents?.length || 0)}</span>}
                          </button>
                          <Link to={canManage ? '/admin/budget' : '/sk/budget'} className="inline-flex min-h-[36px] items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary hover:bg-primary/5">
                            Budget <ChevronRight aria-hidden="true" className="h-4 w-4" />
                          </Link>
                          {canManage && (
                            <span className="ml-auto flex gap-1">
                              <IconButton icon={Pencil} label={`Edit “${p.title}”`} onClick={() => setModal({ mode: 'edit', data: p })} />
                              <IconButton icon={Trash2} label={`Delete “${p.title}”`} tone="danger" onClick={() => setDel(p)} />
                            </span>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </>
        )}

      {modal && <ProgForm modal={modal} onClose={() => setModal(null)} onDone={() => { setModal(null); refresh(); }} onCommittees={() => setCommitteesOpen(true)} />}
      {openId && all.find((p) => p._id === openId) && (
        <ProgramDetail program={all.find((p) => p._id === openId)} canManage={canManage}
          canContribute={canManage || myCommittees.includes(all.find((p) => p._id === openId).personResponsible)}
          userId={user?._id} onClose={() => setOpenId(null)} onChanged={refresh} />
      )}
      {committeesOpen && <CommitteesModal onClose={() => setCommitteesOpen(false)} />}
      <Modal open={!!del} onClose={() => setDel(null)} title="Remove this program?"
        footer={<><Button variant="ghost" onClick={() => setDel(null)}>Cancel</Button><Button variant="danger" loading={delM.isPending} onClick={() => delM.mutate(del._id)}>Move to Archive</Button></>}>
        <p className="text-sm text-muted">“{del?.title}” moves to the Archive with its projects, activities and announcements. Expenses recorded against it stay in the finance records. You can restore it from the Archive.</p>
      </Modal>
    </>
  );
}

// What the money in each class is for — the panel asked the system to define these
function ClassHelp({ cls }) {
  if (!cls) return null;
  return <p className="mt-1.5 text-xs text-muted"><span className="font-semibold text-fg">{cls.definition}</span> Examples: {cls.examples}.</p>;
}

// Where this PPA leaves the fiscal year's Annual Budget
function YearBudgetCheck({ year, total, ps, original }) {
  const annual = useAnnualBudget(year);
  const a = annual.data;
  if (annual.isLoading) return null;
  if (!a?.annualBudget) {
    return (
      <p className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2.5 text-xs text-fg">
        <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <span>No Annual Budget is set for FY {year} yet, so the system can’t check this against the funds available or the 25% Personal Services limit. Set it in <span className="font-semibold">Annual Budget</span>.</span>
      </p>
    );
  }
  const othersTotal = Math.max(0, a.appropriated.total - original.total);
  const othersPs = Math.max(0, a.appropriated.ps - original.ps);
  const left = a.available - othersTotal - total;
  const psTotal = othersPs + ps;
  const overTotal = left < 0;
  const overPs = psTotal > a.psCap;
  const bad = overTotal || overPs;
  return (
    <div className={cn('rounded-xl border px-3 py-2.5 text-xs', bad ? 'border-danger/40 bg-danger/5' : 'border-success/30 bg-success/5')}>
      <p className="flex items-center gap-1.5 font-semibold text-fg">
        {bad ? <AlertTriangle aria-hidden="true" className="h-4 w-4 text-danger" /> : <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-success" />}
        FY {year} Annual Budget — {peso(a.available)} available
      </p>
      <dl className="mt-1.5 grid gap-x-4 gap-y-1 sm:grid-cols-2">
        <div className="flex justify-between gap-2"><dt className="text-muted">Other PPAs appropriate</dt><dd className="tabular-nums text-fg">{peso(othersTotal)}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-muted">Left after this PPA</dt><dd className={cn('font-semibold tabular-nums', overTotal ? 'text-danger' : 'text-fg')}>{peso(left)}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-muted">Personal Services (all PPAs)</dt><dd className={cn('font-semibold tabular-nums', overPs ? 'text-danger' : 'text-fg')}>{peso(psTotal)}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-muted">25% limit</dt><dd className="tabular-nums text-fg">{peso(a.psCap)}</dd></div>
      </dl>
      {bad && <p className="mt-1.5 font-semibold text-danger">{overTotal ? 'This is more than the funds left to appropriate.' : 'Personal Services would go over 25%.'} Saving will be refused.</p>}
    </div>
  );
}

function ProgForm({ modal, onClose, onDone, onCommittees }) {
  const isEdit = modal.mode === 'edit';
  const d = modal.data;
  const ref = useBudgetRef();
  const committeesQ = useCommittees();
  const r = ref.data;
  const classes = Object.fromEntries((r?.classes || []).map((c) => [c.key, c]));
  const personOptions = responsibleOptions(committeesQ.data, r);
  const codeOptions = (r?.accounts || []).filter((a) => a.code).map((a) => ({ value: a.code, label: accountLabel(a) }));

  const [form, setForm] = useState({
    title: d.title || '', description: d.description || '', category: d.category || 'Other',
    startDate: d.startDate ? d.startDate.slice(0, 10) : '', endDate: d.endDate ? d.endDate.slice(0, 10) : '',
    fiscalYear: d.fiscalYear || CUR,
    area: d.area || '',
    referenceCode: d.referenceCode || '',
    centerOfParticipation: d.centerOfParticipation || '',
    objective: d.objective || '',
    performanceIndicator: d.performanceIndicator || '',
    expectedResults: d.expectedResults || '',
    dateOfImplementation: d.dateOfImplementation || '',
    personResponsible: d.personResponsible || '',
    targets: { fy1: d.targets?.fy1 || '', fy2: d.targets?.fy2 || '', fy3: d.targets?.fy3 || '' },
    beneficiaryGroups: d.beneficiaryGroups || [],
    openAge: !!d.openAge,
    targetBeneficiaries: d.targetBeneficiaries || '',
    beneficiaryCount: d.beneficiaryCount ?? '',
    showToKabataan: d.showToKabataan !== false,
    budget: {
      mooe: d.budget?.mooe || '',
      personnelServices: d.budget?.personnelServices || '',
      capitalOutlay: d.budget?.capitalOutlay || '',
    },
  });

  const on = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const onTarget = (k, v) => setForm((f) => ({ ...f, targets: { ...f.targets, [k]: v } }));
  const onBudget = (k, v) => setForm((f) => ({ ...f, budget: { ...f.budget, [k]: v } }));
  const toggleGroup = (g) => setForm((f) => ({ ...f, beneficiaryGroups: f.beneficiaryGroups.includes(g) ? f.beneficiaryGroups.filter((x) => x !== g) : [...f.beneficiaryGroups, g] }));
  const bTotal = num(form.budget.mooe) + num(form.budget.personnelServices) + num(form.budget.capitalOutlay);
  const fy = num(form.fiscalYear) || CUR;
  // What this program already counts for in its saved year (so the check doesn't count it twice)
  const original = isEdit && Number(d.fiscalYear) === fy && stageOf(d.status) !== 'cancelled'
    ? { total: num(d.budget?.mooe) + num(d.budget?.personnelServices) + num(d.budget?.capitalOutlay), ps: num(d.budget?.personnelServices) }
    : { total: 0, ps: 0 };

  const m = useMutation({
    mutationFn: (p) => (isEdit ? api.put(`/programs/${d._id}`, p) : api.post('/programs', p)),
    onSuccess: () => { toast.success(isEdit ? 'Program updated.' : 'Program created as Proposed.'); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save the program.'),
  });

  const submit = (e) => {
    e.preventDefault();
    if (!form.title.trim()) return toast.error('Title is required.');
    if (form.startDate && form.endDate && form.endDate < form.startDate) return toast.error('The end date is before the start date.');
    m.mutate({
      ...form,
      title: form.title.trim(),
      fiscalYear: fy,
      beneficiaryCount: form.beneficiaryCount === '' ? null : num(form.beneficiaryCount),
      budget: { mooe: num(form.budget.mooe), personnelServices: num(form.budget.personnelServices), capitalOutlay: num(form.budget.capitalOutlay) },
    });
  };

  return (
    <Modal open onClose={onClose} title={isEdit ? 'Edit program' : 'New program'} size="lg"
      description={isEdit ? `Stage: ${statusLabel(stageOf(d.status))} — change it with a progress update in the program’s details.` : 'New programs start as Proposed. Kabataan see a program once it is Ongoing.'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={submit}>Save</Button></>}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Title (PPA)" name="title" value={form.title} onChange={on} />
        <Textarea label="Description" name="description" value={form.description} onChange={on} rows={2} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Select label="Category" name="category" value={form.category} onChange={on}>{CATS.map((c) => <option key={c}>{c}</option>)}</Select>
          <Input label="Start date" name="startDate" type="date" value={form.startDate} onChange={on} />
          <Input label="End date" name="endDate" type="date" value={form.endDate} onChange={on} />
        </div>

        <SectionLabel hint="Choose every group the PPA serves. Tick open age when adults may also take part or benefit.">Target beneficiaries</SectionLabel>
        <fieldset>
          <legend className="sr-only">Beneficiary groups</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(r?.beneficiaryGroups || []).map((g) => (
              <label key={g} className="flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-lg border border-border px-3 text-sm text-fg hover:bg-surface2/60">
                <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--primary))]" checked={form.beneficiaryGroups.includes(g)} onChange={() => toggleGroup(g)} />
                {g}
              </label>
            ))}
            <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-lg border border-primary/30 bg-primary/5 px-3 text-sm font-semibold text-fg">
              <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--primary))]" checked={form.openAge} onChange={(e) => setField('openAge', e.target.checked)} />
              Open age — adults may also benefit
            </label>
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
          <Input label="Target number" name="beneficiaryCount" type="number" min="0" value={form.beneficiaryCount} onChange={on} placeholder="e.g. 120" />
          <Input label="Details (optional)" name="targetBeneficiaries" value={form.targetBeneficiaries} onChange={on} placeholder="e.g. 8 sitio teams of 12 players" />
        </div>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-surface2/50 p-3">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[rgb(var(--primary))]" checked={form.showToKabataan}
            onChange={(e) => setForm((f) => ({ ...f, showToKabataan: e.target.checked }))} />
          <span className="text-sm">
            <span className="font-semibold text-fg">Show to kabataan</span>
            <span className="block text-xs text-muted">Once it is Ongoing, it appears on the member portal and the landing page with its stage, updates and spending. Turn off for internal PPAs.</span>
          </span>
        </label>

        <SectionLabel>ABYIP / CBYDP plan details</SectionLabel>
        <div className="grid gap-4 sm:grid-cols-3">
          <Select label="Fiscal year" name="fiscalYear" value={form.fiscalYear} onChange={on}>
            {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>
          <div className="sm:col-span-2">
            <ComboField label="Area (program group)" options={r?.areas || []} value={form.area} onChange={(v) => setField('area', v)}
              placeholder="e.g. General Administration Program" hint="The groups used in the SK’s Annual Budget and ABYIP." />
          </div>
        </div>
        <ComboField label="Reference code (account code)" options={codeOptions} value={form.referenceCode} onChange={(v) => setField('referenceCode', v)}
          placeholder="e.g. 5-02-03-990" hint="From the barangay chart of accounts (accounting book), not made by the SK." />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Center of participation (CBYDP)" name="centerOfParticipation" value={form.centerOfParticipation} onChange={on}>
            <option value="">Select…</option>
            {CENTERS.map((c) => <option key={c}>{c}</option>)}
          </Select>
          <ComboField label="Date of implementation" options={IMPL.map((t) => (t === 'January - December' ? `${t} ${fy}` : t))} value={form.dateOfImplementation} onChange={(v) => setField('dateOfImplementation', v)} placeholder={`e.g. January - December ${fy}`} />
        </div>
        <div>
          <ComboField label="Person responsible" options={personOptions} value={form.personResponsible} onChange={(v) => setField('personResponsible', v)}
            placeholder="e.g. Committee on Education" hint="The SK committee in charge of this PPA. Use SK Member if it isn’t assigned yet." />
          {onCommittees && <button type="button" onClick={onCommittees} className="mt-1 text-xs font-semibold text-primary hover:underline">Add or edit committees</button>}
        </div>
        <Textarea label="Objective (CBYDP)" name="objective" value={form.objective} onChange={on} rows={2} />
        <Textarea label="Performance indicator" name="performanceIndicator" value={form.performanceIndicator} onChange={on} rows={2} placeholder="e.g. Number of participants who joined and completed the tournament" />
        <Textarea label="Expected results (ABYIP)" name="expectedResults" value={form.expectedResults} onChange={on} rows={2} />

        <SectionLabel hint="Targets for this year and the next two (CBYDP is a 3-year plan).">3-year targets (CBYDP)</SectionLabel>
        <div className="grid gap-4 sm:grid-cols-3">
          {['fy1', 'fy2', 'fy3'].map((k, i) => (
            <Input key={k} label={`FY ${fy + i}`} value={form.targets[k]} onChange={(e) => onTarget(k, e.target.value)} />
          ))}
        </div>

        <SectionLabel hint="The PPA’s appropriation. Expenses are charged to the matching class and can’t exceed it.">Budget classification</SectionLabel>
        <div className="space-y-4">
          {CLASS_ORDER.map((k) => (
            <div key={k}>
              <Input label={`${classes[k]?.label || CLASS_SHORT[k]} (₱)`} type="number" min="0" step="0.01" inputMode="decimal"
                value={form.budget[CLASS_FIELD[k]]} onChange={(e) => onBudget(CLASS_FIELD[k], e.target.value)} placeholder="0.00" />
              <ClassHelp cls={classes[k]} />
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
          <span className="text-muted">Total appropriation</span>
          <span className="font-extrabold tabular-nums text-fg">{peso(bTotal)}</span>
        </div>
        <YearBudgetCheck year={fy} total={bTotal} ps={num(form.budget.personnelServices)} original={original} />
        <p className="flex items-start gap-2 text-xs text-muted"><Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />Capital Outlay is mostly for the SK office or equipment; the barangay budget office confirms which class an item belongs to.</p>
      </form>
    </Modal>
  );
}
