import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Archive as ArchiveIcon, Plus, X, Pencil, Trash2, FolderKanban, Search, CalendarRange, Wallet, ChevronRight, Activity, CircleDashed, Hash, Users, EyeOff, ListChecks, Info, AlertTriangle, CheckCircle2, UsersRound, MapPin, Lightbulb, FileDown } from 'lucide-react';
import api from '../../lib/api';
import { pesoFixed as peso, cn } from '../../lib/utils';
import { isHead, ROLES } from '../../lib/roles';
import { STATUS_DOT, PROGRAM_STAGES, stageOf, statusLabel, categoryLabel } from '../../lib/programs';
import { localDateInput } from '../../lib/utils';
import { CO_MIN, CLASS_PLAIN, useBudgetRef, useAnnualBudget, useCommittees, responsibleOptions, accountLabel, CLASS_FIELD, CLASS_ORDER, CLASS_SHORT } from '../../lib/budget';
import { useStageSuggestions } from '../../lib/stageSuggestions';
import StageTrack from '../../components/programs/StageTrack';
import CommitteesModal from '../../components/programs/CommitteesModal';
import { useAuth } from '../../context/auth-store';
import {
  PageHeader, Card, CardContent, Spinner, Button, Input, Textarea, Select,
  Modal, EmptyState, IconButton, StatCard,
} from '../../components/ui';
import ArchiveLink from '../../components/ui/ArchiveLink';
import AudiencePicker from '../../components/events/AudiencePicker';
import { audienceText } from '../../lib/audience';
import MoreOptions from '../../components/ui/MoreOptions';
import { ProgramRow, Pager } from '../../components/programs/ProgramList';
import * as XLSX from 'xlsx';
import { useLists, withCurrent } from '../../lib/lists';

const CATS = ['Youth Development', 'Health', 'Livelihood', 'Education', 'Environment', 'Sports', 'Peace and Order', 'Other'];
// CBYDP centers of participation; Sports added at the SK's request, and any other can be typed in
const CENTERS = ['Health', 'Education', 'Economic Empowerment', 'Social Inclusion and Equity', 'Governance', 'Active Citizenship', 'Environment', 'Global Mobility', 'Peace-Building and Security', 'Sports'];
const IMPL = ['January - December', '1st Quarter (Jan-Mar)', '2nd Quarter (Apr-Jun)', '3rd Quarter (Jul-Sep)', '4th Quarter (Oct-Dec)', '1st Semester (Jan-Jun)', '2nd Semester (Jul-Dec)'];
// The ABYIP's "Date of implementation", written from the start and end dates (same as the server)
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const implText = (start, end) => {
  const p = (v) => { const [y, m] = v.split('-').map(Number); return { y, m: MONTHS[m - 1] }; };
  if (!start || !end) { const one = p(start || end); return `${one.m} ${one.y}`; }
  const a = p(start), b = p(end);
  if (a.y === b.y) return a.m === b.m ? `${a.m} ${a.y}` : `${a.m} - ${b.m} ${a.y}`;
  return `${a.m} ${a.y} - ${b.m} ${b.y}`;
};
const CUR = new Date().getFullYear();
const YEARS = [CUR - 1, CUR, CUR + 1, CUR + 2, CUR + 3];
const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');
const num = (v) => Number(v) || 0;
const FILTERS = ['all', ...PROGRAM_STAGES];
const PAGE = 10; // programs per page
const filterCls = 'min-h-[48px] w-full rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-fg focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 lg:w-44';

function SectionLabel({ children, hint }) {
  return (
    <div className="border-t border-border pt-4">
      <p className="text-xs font-bold uppercase tracking-wide text-subtle">{children}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

// A list of short lines, one field each (e.g. performance indicators): Enter or "Add another" adds a
// line, × removes one. Saved as one text with a line per item, so the printouts list them one per line.
// Older text written with "*", "-" or "•" bullets opens as separate lines without the marks.
const toLines = (text) => String(text || '').split(/\r?\n/).map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean);
function LinesField({ label, value, onChange, placeholder, addLabel = 'Add another' }) {
  const [lines, setLines] = useState(() => { const l = toLines(value); return l.length ? l : ['']; });
  const box = useRef(null);
  // the line to focus once it is on screen, moved there before the next key is handled, so typing
  // right after Enter goes into the new line
  const focusNext = useRef(null);
  useLayoutEffect(() => {
    if (focusNext.current == null) return;
    box.current?.querySelectorAll('input')[focusNext.current]?.focus();
    focusNext.current = null;
  });
  const update = (next) => { setLines(next); onChange(next.map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean).join('\n')); };
  const focusAt = (i) => { focusNext.current = i; };
  const add = (at = lines.length) => { update([...lines.slice(0, at), '', ...lines.slice(at)]); focusAt(at); };
  const remove = (i) => { const next = lines.filter((_, j) => j !== i); update(next.length ? next : ['']); focusAt(Math.max(0, i - 1)); };
  return (
    <fieldset ref={box}>
      <legend className="mb-1.5 text-sm font-medium text-muted">{label}</legend>
      <ul className="space-y-2">
        {lines.map((l, i) => (
          <li key={i} className="flex items-center gap-2">
            <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
            <input value={l} aria-label={`${label}, line ${i + 1}`} placeholder={i === 0 ? placeholder : ''} maxLength={200}
              onChange={(e) => update(lines.map((x, j) => (j === i ? e.target.value : x)))}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(i + 1); } if (e.key === 'Backspace' && !l && lines.length > 1) { e.preventDefault(); remove(i); } }}
              className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 text-sm text-fg focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30" />
            {lines.length > 1 && (
              <button type="button" onClick={() => remove(i)} aria-label={`Remove line ${i + 1}`}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-danger/10 hover:text-danger"><X aria-hidden="true" className="h-4 w-4" /></button>
            )}
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => add()} className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-primary hover:bg-primary/5">
        <Plus aria-hidden="true" className="h-4 w-4" /> {addLabel}
      </button>
    </fieldset>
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
      {custom && <Input className="mt-2" aria-label={`${label} · other`} placeholder={placeholder || 'Type a value'} value={value} onChange={(e) => onChange(e.target.value)} hint={hint} />}
    </div>
  );
}

// Shared by the Head Console and the SK Console. The Chairperson manages programs; the Secretary
// edits their details too; the Treasurer and SK Members view them (the API enforces the same).
export default function Programs() {
  const lists = useLists(); // the SK's lists (Maintenance)
  const { user } = useAuth();
  const canManage = isHead(user?.role);
  const base = isHead(user?.role) ? '/admin' : '/sk';
  // The Chairperson, or the Secretary (details, progress and files; not the budget, stage or archiving)
  const canEdit = () => canManage || user?.role === ROLES.SECRETARY;
  const qc = useQueryClient();
  const [modal, setModal] = useState(null);
  const [del, setDel] = useState(null);
  // details panel (reads the live list so it refreshes); ?open=<id> opens one, e.g. from the dashboard's To Do
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const openProgram = (id) => navigate(`${base}/programs/${id}`);
  // older links (?open=<id>, e.g. from the dashboard's To Do) now go to the program's own page
  const openParam = params.get('open');
  const dueQ = useStageSuggestions(canManage);
  const dueOf = (id) => (dueQ.data || []).find((x) => x._id === id);
  const [committeesOpen, setCommitteesOpen] = useState(false);

  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [fy, setFy] = useState('all');
  const [page, setPage] = useState(1);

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
    .filter((p) => cat === 'all' || p.category === cat)
    .filter((p) => fy === 'all' || String(p.fiscalYear) === String(fy))
    .filter((p) => !term || `${p.title} ${p.description || ''} ${p.category || ''} ${p.referenceCode || ''} ${p.area || ''} ${p.personResponsible || ''}`.toLowerCase().includes(term));
  const count = (st) => (st === 'all' ? all.length : all.filter((p) => p.status === st).length);
  const totalBudget = all.filter((p) => p.status !== 'cancelled').reduce((n, p) => n + num(p.totalBudget), 0);
  const openNew = () => setModal({ mode: 'create', data: {} });
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const safePage = Math.min(page, pages);
  const shown = list.slice((safePage - 1) * PAGE, safePage * PAGE);
  // the list as filtered, for a spreadsheet
  const exportList = () => {
    const head = ['Program', 'Category', 'Stage', 'Fiscal year', 'Start', 'End', 'Budget', 'Projects', 'Activities', 'Person responsible'];
    const rows = list.map((p) => [p.title, categoryLabel(p), statusLabel(p.status), p.fiscalYear || '', fmt(p.startDate), fmt(p.endDate), Number(p.totalBudget || 0), p.projectCount || 0, p.activityCount || 0, p.personResponsible || '']);
    const ws = XLSX.utils.aoa_to_sheet([['BARANGAY TAWIRAN · SANGGUNIANG KABATAAN'], ['Programs, projects and activities (PPAs)'], [], head, ...rows]);
    ws['!cols'] = head.map((h, i) => ({ wch: i === 0 ? 34 : 16 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'PPAs');
    XLSX.writeFile(wb, 'SK_Tawiran_PPAs.xlsx');
  };

  if (openParam) return <Navigate to={`${base}/programs/${openParam}`} replace />;

  return (
    <>
      <PageHeader title="Programs & Projects"
        description={canManage ? undefined : canEdit()
          ? 'You can edit their details; the SK Chairperson sets the budget and stage.'
          : 'The SK Chairperson manages this list.'}
        actions={canManage ? (
          <>
            <Link to={`${base}/suggestions`}><Button variant="outline">Suggestions</Button></Link>
            <ArchiveLink tab="programs" />
            <Button variant="outline" onClick={() => setCommitteesOpen(true)}>Committees</Button>
            <Button onClick={openNew}><Plus className="h-4 w-4" /> New program</Button>
          </>
        ) : <Link to={`${base}/suggestions`}><Button variant="outline">Suggestions</Button></Link>} />

      {isLoading ? <div className="flex justify-center py-16" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div>
        : all.length === 0 ? <EmptyState icon={FolderKanban} title="No programs yet" description={canManage ? 'Create the first program. Projects and activities are added under it.' : 'Programs created by the SK Chairperson will appear here.'} action={canManage ? <Button onClick={openNew}><Plus className="h-4 w-4" /> New program</Button> : null} />
        : (
          <section aria-label="Programs" className="space-y-4">
            {/* filters over the list */}
            <div className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-surface p-4 shadow-card sm:p-5 lg:flex-row lg:items-center">
              <div className="min-w-0 lg:flex-1">
                <Input type="search" aria-label="Search programs" placeholder="Search programs…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} leftIcon={<Search className="h-4 w-4" />} />
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:flex lg:shrink-0">
                <select aria-label="Category" value={cat} onChange={(e) => { setCat(e.target.value); setPage(1); }} className={filterCls}>
                  <option value="all">All categories</option>
                  {withCurrent(lists.programCategories, all.map((p) => p.category)).filter((c) => all.some((p) => p.category === c)).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <select aria-label="Stage" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={filterCls}>
                  {FILTERS.map((st) => <option key={st} value={st}>{st === 'all' ? `All stages (${count('all')})` : `${statusLabel(st)} (${count(st)})`}</option>)}
                </select>
                <select aria-label="Fiscal year" value={fy} onChange={(e) => { setFy(e.target.value); setPage(1); }} className={filterCls}>
                  <option value="all">All years</option>
                  {[...new Set(all.map((p) => p.fiscalYear).filter(Boolean))].sort((x, y) => y - x).map((y) => <option key={y} value={y}>FY {y}</option>)}
                </select>
                <Button variant="primary" className="min-h-[48px]" onClick={exportList} disabled={!list.length}><FileDown className="h-4 w-4" /> Export</Button>
              </div>
            </div>
            <p className="px-1 text-sm text-muted">
              <b className="tabular-nums text-fg">{peso(totalBudget)}</b> budgeted for {all.length} {all.length === 1 ? 'program' : 'programs'} (all years, not counting cancelled ones).
              {count('proposed') > 0 && ' Proposed programs are not shown to KK members yet.'}
            </p>

            {list.length === 0 ? (
              <div className="rounded-2xl border border-border/80 bg-surface p-6"><EmptyState icon={FolderKanban} title="No programs match" description="Try another category, stage, year or search term." /></div>
            ) : (
              <>
                <ul className="space-y-3">
                  {shown.map((p) => (
                    <ProgramRow key={p._id} program={p} due={dueOf(p._id)}
                      onOpen={() => openProgram(p._id)}
                      onEdit={canEdit(p) ? () => setModal({ mode: 'edit', data: p }) : undefined}
                      onArchive={canManage ? () => setDel(p) : undefined} />
                  ))}
                </ul>
                <Pager page={safePage} pages={pages} total={list.length} size={PAGE} onPage={setPage} />
              </>
            )}
          </section>
        )}

      {modal && <ProgForm modal={modal} limited={!canManage} onClose={() => setModal(null)} onDone={() => { setModal(null); refresh(); }} onCommittees={() => setCommitteesOpen(true)} />}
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
        <span>The {year} Annual Budget isn’t entered yet, so this can’t be checked against the SK Fund. The Treasurer or Chairperson enters it on the <span className="font-semibold">Annual Budget</span> page.</span>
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
        {year} SK Fund: {peso(a.available)}
      </p>
      <dl className="mt-1.5 grid gap-x-4 gap-y-1 sm:grid-cols-2">
        <div className="flex justify-between gap-2"><dt className="text-muted">Already given to other programs</dt><dd className="tabular-nums text-fg">{peso(othersTotal)}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-muted">Left after this program</dt><dd className={cn('font-semibold tabular-nums', overTotal ? 'text-danger' : 'text-fg')}>{peso(left)}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-muted">Staff pay, all programs</dt><dd className={cn('font-semibold tabular-nums', overPs ? 'text-danger' : 'text-fg')}>{peso(psTotal)}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-muted">Staff pay limit (25%)</dt><dd className="tabular-nums text-fg">{peso(a.psCap)}</dd></div>
      </dl>
      {bad && <p className="mt-1.5 font-semibold text-danger">{overTotal ? 'This is more than what is left of the SK Fund.' : 'Staff pay would go over the 25% limit.'} Lower the budget to save.</p>}
    </div>
  );
}

// budgetOnly: the SK Treasurer, who manages the budget with the Chairperson, edits only the Budget step
export function ProgForm({ modal, onClose, onDone, onCommittees, limited = false, budgetOnly = false }) {
  const lists = useLists(); // the SK's lists (Maintenance)
  const isEdit = modal.mode === 'edit';
  const d = modal.data;
  const ref = useBudgetRef();
  const committeesQ = useCommittees();
  const r = ref.data;
  const classes = Object.fromEntries((r?.classes || []).map((c) => [c.key, c]));
  const personOptions = responsibleOptions(committeesQ.data, r);
  const codeOptions = (r?.accounts || []).filter((a) => a.code).map((a) => ({ value: a.code, label: accountLabel(a) }));

  const [form, setForm] = useState({
    title: d.title || '', description: d.description || '', category: d.category || (isEdit ? 'Other' : ''), categoryOther: d.categoryOther || '',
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
    trainingFund: !!d.trainingFund,
    budgetReason: '',
    sitios: d.sitios || [], openToSex: d.openToSex || 'all',
    budget: {
      mooe: d.budget?.mooe || '',
      personnelServices: d.budget?.personnelServices || '',
      capitalOutlay: d.budget?.capitalOutlay || '',
    },
  });

  // The form is in short steps; Save works from any step (a missing field opens its step)
  const [step, setStep] = useState(0);
  // One total budget by default (Supplies & activities); split by class only when needed
  const [split, setSplit] = useState(() => num(d.budget?.personnelServices) > 0 || num(d.budget?.capitalOutlay) > 0);
  const today = localDateInput();
  const savedStart = d.startDate ? d.startDate.slice(0, 10) : '';
  const on = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const onTarget = (k, v) => setForm((f) => ({ ...f, targets: { ...f.targets, [k]: v } }));
  const onBudget = (k, v) => setForm((f) => ({ ...f, budget: { ...f.budget, [k]: v } }));
  const toggleGroup = (g) => setForm((f) => ({ ...f, beneficiaryGroups: f.beneficiaryGroups.includes(g) ? f.beneficiaryGroups.filter((x) => x !== g) : [...f.beneficiaryGroups, g] }));
  const bTotal = num(form.budget.mooe) + num(form.budget.personnelServices) + num(form.budget.capitalOutlay);
  // Editing a PPA's budget asks why (each budget allocation must be traceable)
  const budgetChanged = isEdit && (num(form.budget.mooe) !== num(d.budget?.mooe) || num(form.budget.personnelServices) !== num(d.budget?.personnelServices) || num(form.budget.capitalOutlay) !== num(d.budget?.capitalOutlay));
  const fy = num(form.fiscalYear) || CUR;
  // The budget is typed when the program is created, and can be corrected while it is still Proposed.
  // Once the Chairperson approves the program (Ongoing and after) in a year whose Annual Budget is
  // approved, it changes only through Budget adjustments (the server checks the same)
  const fyBudget = useAnnualBudget(fy);
  const budgetLocked = isEdit && stageOf(d.status) !== 'proposed' && fyBudget.data?.annualBudget?.status === 'approved';
  // Equipment (CO) below ₱50,000 is refused when set or changed (an older program keeps its amount)
  const coNow = num(form.budget.capitalOutlay);
  const coLow = coNow > 0 && coNow < CO_MIN && (!isEdit || coNow !== num(d.budget?.capitalOutlay));
  const coMsg = `Equipment must be ₱${CO_MIN.toLocaleString('en-PH')} or more, or left at 0. Put cheaper items under Supplies & activities.`;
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
    const stop = (at, msg) => { setStep(at); toast.error(msg); };
    if (!form.title.trim()) return stop(0, 'Type the program’s title.');
    if (form.startDate && form.endDate && form.endDate < form.startDate) return stop(0, 'The end date is before the start date.');
    if (form.startDate && form.startDate !== savedStart && form.startDate < today) return stop(0, 'The start date can’t be in the past.');
    if (!form.category) return stop(0, 'Choose a category.');
    if (form.category === 'Other' && !form.categoryOther.trim()) return stop(0, 'Type the category.');
    if (coLow) return stop(STEPS.indexOf('Budget'), coMsg);
    if (budgetChanged && form.budgetReason.trim().length < 5) return stop(STEPS.indexOf('Budget'), 'Write the reason for changing the budget.');
    m.mutate({
      ...form,
      title: form.title.trim(),
      fiscalYear: fy,
      beneficiaryCount: form.beneficiaryCount === '' ? null : num(form.beneficiaryCount),
      budget: { mooe: num(form.budget.mooe), personnelServices: num(form.budget.personnelServices), capitalOutlay: num(form.budget.capitalOutlay) },
    });
  };

  const STEPS = budgetOnly ? ['Budget'] : limited ? ['What is it?', 'Who is it for?', 'Plan details'] : ['What is it?', 'Budget', 'Who is it for?', 'Plan details'];
  const at = STEPS[step];
  const last = step === STEPS.length - 1;

  return (
    <Modal open onClose={onClose} title={isEdit ? 'Edit program' : 'New program'} size="lg"
      description={isEdit ? `Stage: ${statusLabel(stageOf(d.status))}. Change the stage with a progress update in the program’s details.` : 'It starts as Proposed. Once you approve it (Ongoing), money can be spent from it and members can see it.'}
      footer={<>
        <Button variant="ghost" onClick={onClose} className="mr-auto">Cancel</Button>
        {step > 0 && <Button variant="outline" onClick={() => setStep(step - 1)}>Back</Button>}
        {!last && <Button variant="outline" onClick={() => setStep(step + 1)}>Next: {STEPS[step + 1]}</Button>}
        <Button loading={m.isPending} onClick={submit}>{isEdit ? 'Save changes' : 'Save program'}</Button>
      </>}>
      <form onSubmit={submit} className="space-y-4">
        {/* the steps: tap any to jump there */}
        <ol className="flex flex-wrap gap-1.5" aria-label="Steps">
          {STEPS.map((label, i) => (
            <li key={label}>
              <button type="button" onClick={() => setStep(i)} aria-current={i === step ? 'step' : undefined}
                className={cn('inline-flex h-9 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition-colors',
                  i === step ? 'border-primary bg-primary text-primary-fg' : 'border-border bg-surface text-muted hover:text-fg')}>
                <span className={cn('flex h-5 w-5 items-center justify-center rounded-full text-[11px]', i === step ? 'bg-white/20' : 'bg-surface2')}>{i + 1}</span>
                {label}{label === 'Plan details' ? ' (optional)' : ''}
              </button>
            </li>
          ))}
        </ol>

        {at === 'What is it?' && (<>
          <Input label="Program title" name="title" value={form.title} onChange={on} maxLength={160} placeholder="e.g. Liga ng Kabataan 2026" />
          <div className="grid gap-4 sm:grid-cols-3">
            <Select label="Category" name="category" value={form.category} onChange={on}>{!form.category && <option value="">Choose a category…</option>}{withCurrent(lists.programCategories, form.category).map((c) => <option key={c}>{c}</option>)}</Select>
            <Input label="Start date" name="startDate" type="date" value={form.startDate} onChange={on}
              min={savedStart && savedStart < today ? savedStart : today} />
            <Input label="End date" name="endDate" type="date" value={form.endDate} onChange={on} min={form.startDate || today} />
          </div>
          {form.category === 'Other' && (
            <Input label="Type the category" name="categoryOther" value={form.categoryOther} onChange={on} maxLength={60}
              placeholder="e.g. Agriculture, Arts and Culture" />
          )}
          <Textarea label="Description (optional)" name="description" value={form.description} onChange={on} rows={3} placeholder="What will happen, where, and for whom" />
          {!isEdit && <p className="text-xs text-muted">You can save now and add the budget and other details later.</p>}
        </>)}

        {at === 'Budget' && (<>
          <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
            <Select label="Budget year" name="fiscalYear" value={form.fiscalYear} onChange={on}>
              {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
            </Select>
            {budgetLocked ? (
              // an approved program in an approved year: the amount changes through Budget adjustments
              <div>
                <p className="mb-1.5 text-sm font-medium text-muted">Total budget</p>
                <p className="flex min-h-[48px] items-center rounded-lg border border-border bg-surface2/50 px-3 text-base font-bold tabular-nums text-fg">{peso(bTotal)}</p>
              </div>
            ) : !split && (
              <Input label="Total budget (₱)" type="number" min="0" step="0.01" inputMode="decimal" placeholder="0.00"
                value={form.budget.mooe} onChange={(e) => onBudget('mooe', e.target.value)}
                hint="Counted as Supplies & activities (MOOE), what most programs spend on." />
            )}
          </div>
          {budgetLocked ? (
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm text-fg">
              <p className="font-bold">This program is already approved, so its amount isn’t typed here.</p>
              <p className="mt-1 text-muted">Money isn’t moved from other programs. What this program doesn’t use becomes the SK’s savings at the end of the year. To add money to it:</p>
              <ol className="mt-2.5 list-decimal space-y-1 pl-5">
                <li>Open <b>Annual Budget</b> and find <b>Budget adjustments</b>, then tap <b>Request adjustment</b>.</li>
                <li>Request a <b>supplemental budget</b> and pick this program to receive it.</li>
                <li>Record the <b>SK Resolution</b>, then tap <b>Apply</b>. The money shows on this program.</li>
              </ol>
            </div>
          ) : (<>
          {split ? (
            <div className="space-y-4">
              {CLASS_ORDER.map((k) => (
                <div key={k}>
                  <Input label={`${CLASS_PLAIN[k]} (₱)`} type="number" min="0" step="0.01" inputMode="decimal"
                    value={form.budget[CLASS_FIELD[k]]} onChange={(e) => onBudget(CLASS_FIELD[k], e.target.value)} placeholder="0.00"
                    error={k === 'co' && coLow ? coMsg : undefined}
                    hint={k === 'co' ? `Only for items worth ₱${CO_MIN.toLocaleString('en-PH')} or more.` : undefined} />
                  <ClassHelp cls={classes[k]} />
                </div>
              ))}
            </div>
          ) : (
            <button type="button" onClick={() => setSplit(true)} className="text-sm font-semibold text-primary hover:underline">
              Part of it pays staff or buys equipment? Split the budget
            </button>
          )}
          <div className="flex items-center justify-between rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
            <span className="text-muted">Total budget</span>
            <span className="font-extrabold tabular-nums text-fg">{peso(bTotal)}</span>
          </div>
          </>)}
          <YearBudgetCheck year={fy} total={bTotal} ps={num(form.budget.personnelServices)} original={original} />
          {!limited && (
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-surface2/50 p-3">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[rgb(var(--primary))]" checked={form.trainingFund}
                onChange={(e) => setForm((f) => ({ ...f, trainingFund: e.target.checked }))} />
              <span className="text-sm">
                <span className="font-semibold text-fg">Mandatory and continuing training</span>
                <span className="block text-xs text-muted">Training programs together may use at most 15% of the SK fund (JMC No. 1, s. 2025). Tick it for trainings of SK officials and KK members.</span>
              </span>
            </label>
          )}
          {budgetChanged && (
            <Textarea label="Why is the budget changing? (kept in the program’s budget history)" name="budgetReason" rows={2} maxLength={300}
              value={form.budgetReason} onChange={on} placeholder="e.g. Realignment per SK Resolution No. 5, s. 2026, or a ₱5,000 donation from a local sponsor" />
          )}
        </>)}

        {at === 'Who is it for?' && (<>
          {limited && <p className="rounded-xl border border-border bg-surface2/50 p-3 text-sm text-muted">The budget, stage and publishing of this program are set by the SK Chairperson.</p>}
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-muted">Who does it serve? Tick every group.</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {withCurrent(r?.beneficiaryGroups || [], d?.beneficiaryGroups).map((g) => (
                <label key={g} className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border border-border px-3 text-sm text-fg hover:bg-surface2/60">
                  <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--primary))]" checked={form.beneficiaryGroups.includes(g)} onChange={() => toggleGroup(g)} />
                  {g}
                </label>
              ))}
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border border-primary/30 bg-primary/5 px-3 text-sm font-semibold text-fg">
                <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--primary))]" checked={form.openAge} onChange={(e) => setField('openAge', e.target.checked)} />
                Adults may also take part
              </label>
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
            <Input label="How many people? (target)" name="beneficiaryCount" type="number" min="0" value={form.beneficiaryCount} onChange={on} placeholder="e.g. 120" />
            <Input label="Details (optional)" name="targetBeneficiaries" value={form.targetBeneficiaries} onChange={on} placeholder="e.g. 8 sitio teams of 12 players" />
          </div>
          <MoreOptions title="More options"
            summary={[audienceText(form), form.showToKabataan ? '' : 'hidden from members'].filter(Boolean).join(' · ') || 'Only some sitios or male/female, whether members see it'}
            defaultOpen={!!audienceText(form) || !form.showToKabataan}>
            <AudiencePicker sitios={form.sitios} openToSex={form.openToSex} onChange={(a) => setForm((f) => ({ ...f, ...a }))} />
            {!limited && <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-surface2/50 p-3">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[rgb(var(--primary))]" checked={form.showToKabataan}
                onChange={(e) => setForm((f) => ({ ...f, showToKabataan: e.target.checked }))} />
              <span className="text-sm">
                <span className="font-semibold text-fg">Show to KK members</span>
                <span className="block text-xs text-muted">Once it is Ongoing, members see it with its stage, updates and spending. Turn off for internal programs.</span>
              </span>
            </label>}
          </MoreOptions>
        </>)}

        {at === 'Plan details' && (<>
          <p className="rounded-xl bg-surface2/60 p-3 text-sm text-muted">Used to fill in the ABYIP and CBYDP printouts. You can leave these for later.</p>
          {(form.startDate || form.endDate) && (
            <p className="text-xs text-muted">Date of implementation (ABYIP): <span className="font-semibold text-fg">{implText(form.startDate, form.endDate)}</span>, written from the start and end dates.</p>
          )}
          <ComboField label="Area (program group)" options={r?.areas || []} value={form.area} onChange={(v) => setField('area', v)}
            placeholder="e.g. General Administration Program" hint="The groups used in the SK’s Annual Budget and ABYIP." />
          <div>
            <ComboField label="Person responsible" options={personOptions} value={form.personResponsible} onChange={(v) => setField('personResponsible', v)}
              placeholder="e.g. Committee on Education" hint="The SK committee in charge. Use SK Member if it isn’t assigned yet." />
            {onCommittees && <button type="button" onClick={onCommittees} className="mt-1 text-xs font-semibold text-primary hover:underline">Add or edit committees</button>}
          </div>
          <Textarea label="Objective (CBYDP)" name="objective" value={form.objective} onChange={on} rows={2} />
          <Textarea label="Expected results (ABYIP)" name="expectedResults" value={form.expectedResults} onChange={on} rows={2} />
          <LinesField label="Performance indicators" value={form.performanceIndicator} onChange={(v) => setField('performanceIndicator', v)}
            placeholder="e.g. At least 6 sitio teams joined" addLabel="Add another indicator" />
          <div className="grid gap-4 sm:grid-cols-2">
            <ComboField label="Center of participation (CBYDP)" options={CENTERS} value={form.centerOfParticipation} onChange={(v) => setField('centerOfParticipation', v)}
              placeholder="e.g. Agriculture" />
            <ComboField label="Reference code (account code)" options={codeOptions} value={form.referenceCode} onChange={(v) => setField('referenceCode', v)}
              placeholder="e.g. 5-02-03-990" hint="From the barangay chart of accounts. Left blank, the system gives it one (e.g. 2026-001)." />
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-muted">3-year targets (CBYDP)</legend>
            <div className="grid gap-4 sm:grid-cols-3">
              {['fy1', 'fy2', 'fy3'].map((k, i) => (
                <Input key={k} label={`${fy + i}`} value={form.targets[k]} onChange={(e) => onTarget(k, e.target.value)} />
              ))}
            </div>
          </fieldset>
        </>)}
      </form>
    </Modal>
  );
}
