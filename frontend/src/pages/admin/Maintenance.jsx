// Administration → Maintenance (the pre-defense panel: "is it in a maintenance by the admin?"). What the
// SK keeps and fixes itself once the system is handed over: the committees a PPA's Person responsible
// comes from, the lists (sitios, categories, beneficiary groups, types), a system check with where each
// problem is fixed, step-by-step fixes for common problems, and what is fixed by law and why.
import { useSearchParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { UsersRound, ListChecks, Stethoscope, LifeBuoy, Scale, CheckCircle2, AlertTriangle, XCircle, Info, RefreshCw, ArrowRight, ChevronDown } from 'lucide-react';
import api from '../../lib/api';
import { cn } from '../../lib/utils';
import { PageHeader, Card, CardContent, Button, Spinner } from '../../components/ui';
import CommitteesManager from '../../components/maintenance/CommitteesManager';
import ListsManager from '../../components/maintenance/ListsManager';

const TABS = [
  { key: 'committees', label: 'Committees', icon: UsersRound },
  { key: 'lists', label: 'Lists', icon: ListChecks },
  { key: 'check', label: 'System check', icon: Stethoscope },
  { key: 'help', label: 'Common problems', icon: LifeBuoy },
  { key: 'fixed', label: 'Fixed rules', icon: Scale },
];

export default function Maintenance() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'committees';
  const go = (key) => setParams(key === 'committees' ? {} : { tab: key }, { replace: true });
  return (
    <>
      <PageHeader title="Maintenance"
        description="Keep the SK’s committees and lists up to date, check the system for problems, and fix common ones yourself. Every change here is kept in the Audit Logs." />
      <div className="mb-5 flex max-w-full gap-1 overflow-x-auto rounded-xl bg-surface2 p-1 [scrollbar-width:thin]" role="tablist" aria-label="Maintenance">
        {TABS.map(({ key, label, icon }) => {
          const TabIcon = icon;
          return (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => go(key)}
              className={cn('inline-flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition-colors', tab === key ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>
              <TabIcon aria-hidden="true" className="h-4 w-4" />{label}
            </button>
          );
        })}
      </div>
      {tab === 'committees' && <CommitteesTab />}
      {tab === 'lists' && <Card><CardContent className="p-4 sm:p-6"><ListsManager /></CardContent></Card>}
      {tab === 'check' && <CheckTab onTab={go} />}
      {tab === 'help' && <HelpTab onTab={go} />}
      {tab === 'fixed' && <FixedTab />}
    </>
  );
}

function CommitteesTab() {
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Card><CardContent className="p-4 sm:p-6">
        <h2 className="font-display text-lg font-bold text-fg">SK committees</h2>
        <p className="mb-4 text-sm text-muted">A program’s <b>Person responsible</b> is chosen from these committees and the officer positions. Add a committee when the SK forms one, set who heads it, and move it to the Archive when it is dissolved.</p>
        <CommitteesManager />
      </CardContent></Card>
      <Card className="h-fit"><CardContent className="space-y-3 p-4 text-sm sm:p-5">
        <h2 className="font-display text-base font-bold text-fg">One or many?</h2>
        <p className="text-muted">Each program has <b className="text-fg">one</b> Person responsible: a committee, or an officer position.</p>
        <p className="text-muted">More than one person can work on it. These can post progress and upload its documents:</p>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>the SK Chairperson and the SK Secretary;</li>
          <li>the officer named as Person responsible;</li>
          <li>the head of the committee named.</li>
        </ul>
        <p className="text-muted">Only the SK Chairperson approves and changes a program’s stage.</p>
      </CardContent></Card>
    </div>
  );
}

const LEVEL = {
  error: { icon: XCircle, tone: 'text-danger', ring: 'border-danger/30 bg-danger/5', word: 'Needs fixing' },
  warn: { icon: AlertTriangle, tone: 'text-warning', ring: 'border-warning/30 bg-warning/5', word: 'Check this' },
  info: { icon: Info, tone: 'text-info', ring: 'border-info/30 bg-info/5', word: 'To do' },
};

function CheckTab({ onTab }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['maintenance-check'], queryFn: async () => (await api.get('/maintenance/check')).data, refetchOnWindowFocus: false });
  const fixM = useMutation({
    mutationFn: () => api.post('/maintenance/recalculate'),
    onSuccess: (r) => { toast.success(r.data.message); qc.invalidateQueries({ queryKey: ['maintenance-check'] }); qc.invalidateQueries(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not recalculate.'),
  });
  const checks = q.data?.checks || [];
  const problems = checks.filter((c) => !c.ok);
  const groups = [...new Set(checks.map((c) => c.group))];
  return (
    <div className="space-y-5">
      <Card><CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <h2 className="font-display text-lg font-bold text-fg">{q.isLoading ? 'Checking the system…' : problems.length ? `${problems.length} of ${checks.length} checks need attention` : `All ${checks.length} checks passed`}</h2>
          <p className="text-sm text-muted">Set-up, the records, and what has waited too long. {q.data?.checkedAt && `Checked ${new Date(q.data.checkedAt).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.`}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" loading={fixM.isPending} onClick={() => fixM.mutate()}><RefreshCw className="h-4 w-4" /> Recalculate totals</Button>
          <Button loading={q.isFetching} onClick={() => q.refetch()}><Stethoscope className="h-4 w-4" /> Check again</Button>
        </div>
      </CardContent></Card>
      {q.isLoading ? <div className="flex justify-center py-10" role="status"><Spinner className="h-6 w-6 text-primary" /></div>
        : q.isError ? <p className="text-sm text-danger">The check could not run. Try again.</p>
          : groups.map((g) => (
            <section key={g} aria-label={g} className="space-y-2">
              <h3 className="text-sm font-bold uppercase tracking-wide text-subtle">{g}</h3>
              <ul className="space-y-2">
                {checks.filter((c) => c.group === g).map((c) => <CheckRow key={c.key} c={c} onTab={onTab} onFix={() => fixM.mutate()} fixing={fixM.isPending} />)}
              </ul>
            </section>
          ))}
      <p className="text-xs text-subtle">“Recalculate totals” sets saved totals (a project’s cost, a program’s budget and spending) again from the records they come from. Funds and expenses themselves are never changed.</p>
    </div>
  );
}

function CheckRow({ c, onTab, onFix, fixing }) {
  const L = LEVEL[c.level] || LEVEL.info;
  const Icon = c.ok ? CheckCircle2 : L.icon;
  return (
    <li className={cn('rounded-xl border px-4 py-3', c.ok ? 'border-border bg-surface' : L.ring)}>
      <div className="flex flex-wrap items-start gap-3">
        <Icon aria-hidden="true" className={cn('mt-0.5 h-5 w-5 shrink-0', c.ok ? 'text-success' : L.tone)} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-fg">{c.title}<span className="sr-only">: {c.ok ? 'passed' : L.word}</span></p>
          {!c.ok && <p className="mt-0.5 text-sm text-muted">{c.count > 1 && c.items?.length ? `${c.count} found. ` : ''}{c.detail}</p>}
          {!c.ok && c.items?.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm">
              {c.items.map((it, i) => (
                <li key={i} className="flex min-w-0 items-start gap-1.5 text-fg">
                  <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-subtle" />
                  {it.to ? <Link to={it.to} className="min-w-0 [overflow-wrap:anywhere] hover:text-primary hover:underline">{it.label}</Link> : <span className="min-w-0 [overflow-wrap:anywhere]">{it.label}</span>}
                </li>
              ))}
              {c.count > c.items.length && <li className="text-xs text-subtle">…and {c.count - c.items.length} more</li>}
            </ul>
          )}
        </div>
        {!c.ok && c.fix && (
          c.fix.action === 'recalculate' ? <Button size="sm" variant="outline" loading={fixing} onClick={onFix}><RefreshCw className="h-4 w-4" /> {c.fix.label}</Button>
            : c.fix.tab ? <Button size="sm" variant="outline" onClick={() => onTab(c.fix.tab)}>{c.fix.label} <ArrowRight className="h-4 w-4" /></Button>
              : <Link to={c.fix.to} className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-fg hover:bg-surface2">{c.fix.label} <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
        )}
      </div>
    </li>
  );
}

// Step-by-step fixes the SK can do itself, each with where to go
const HELP = [
  { q: 'A member forgot their password', steps: ['They press “Forgot password” on the sign-in page and type their email. A code is sent to it.', 'If they can’t open that email: Member Registry → Manage → Reset password (KK members only), then tell them the new password in person.', 'SK officials change their own password in Settings → Sign-in & security.'], to: '/admin/users', link: 'Member Registry' },
  { q: 'A member didn’t get the email code', steps: ['Ask them to check Spam or Promotions, and to press “Resend code” after a minute.', 'Check that the email address they typed is right.', 'If nobody gets codes, run the System check: “Emails can be sent” must pass. If it fails, the technical administrator sets up the email service.'], tab: 'check', link: 'System check' },
  { q: 'A name or contact number is wrong', steps: ['Before their residency is verified, the member corrects it in their Profile.', 'After that, the SK Chairperson corrects it: Member Registry → Manage → Edit details. The change is kept in the Audit Logs.'], to: '/admin/users', link: 'Member Registry' },
  { q: 'A member can’t sign in (“deactivated”)', steps: ['Member Registry → Manage → Activate.', 'A member over 30 stays as a “Former KK member”: they can still sign in, but no longer earn points.'], to: '/admin/users', link: 'Member Registry' },
  { q: 'A new SK council takes office', steps: ['SK Officials & Terms: record the new term and the turnover.', 'For each outgoing officer: Member Registry → Manage → Make KK member.', 'Add the new officers with Add SK Officer, or appoint a verified KK member in Member Registry → Manage.', 'Update the committee heads in Maintenance → Committees.'], to: '/admin/council', link: 'SK Officials & Terms' },
  { q: 'An expense was recorded wrong', steps: ['Still waiting for approval: Reject it with the reason, then record it again correctly.', 'Already approved: Void it with the reason (Funds & Expenses), then record it again. Money records are never edited, so the audit trail stays complete.'], to: '/admin/finance?tab=expenses', link: 'Funds & Expenses' },
  { q: 'A project’s or activity’s status was set by mistake', steps: ['Open it and press Edit.', 'Tick “Correct a mistake”, choose the right status, and write why. The correction is kept in its history and the Audit Logs.'], to: '/admin/programs', link: 'Programs & Projects' },
  { q: 'An activity is later than its project’s end date', steps: ['The project ran longer than planned: edit the project and move its end date first.', 'Then add or move the activity. Dates must stay inside their project (and the project inside its program).'], to: '/admin/programs', link: 'Programs & Projects' },
  { q: 'Something was removed by mistake', steps: ['Open the Archive, find it, and press Restore. Programs, projects, events, announcements, accounts and committees can be restored.'], to: '/admin/archive', link: 'Archive' },
  { q: 'A sitio, category, beneficiary group or type needs to change', steps: ['Maintenance → Lists. Add a new one, rename one (the records that have it follow), or hide one that is no longer used in new records.', 'Committees are in Maintenance → Committees.'], tab: 'lists', link: 'Lists' },
  { q: 'A total or the money spent looks wrong', steps: ['Maintenance → System check → Recalculate totals. Saved totals are set again from the records; funds and expenses are not changed.', 'If it is still wrong, check that the expense is approved and charged to the right program in Funds & Expenses.'], tab: 'check', link: 'System check' },
  { q: 'The Annual Budget or a report was finalized with a mistake', steps: ['Annual Budget: the SK Chairperson presses Reopen and writes why, corrects it, then approves it again.', 'A finalized report: Plans & Reports → Reopen (a copy of the finalized one is kept).'], to: '/admin/budget', link: 'Annual Budget' },
  { q: 'We need a copy of all the records', steps: ['Settings → System → Export data downloads every record as one file. Keep it somewhere safe: it has personal information.'], to: '/admin/settings', link: 'Settings' },
  { q: 'Who changed something?', steps: ['Audit Logs: search by name or by what was changed. Every change records who did it and when, and it can’t be edited or deleted.'], to: '/admin/logs', link: 'Audit Logs' },
];

function HelpTab({ onTab }) {
  return (
    <div className="space-y-2">
      {HELP.map((h) => (
        <details key={h.q} className="group rounded-xl border border-border bg-surface">
          <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold text-fg [&::-webkit-details-marker]:hidden">
            {h.q}<ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-subtle transition-transform group-open:rotate-180" />
          </summary>
          <div className="space-y-3 border-t border-border px-4 py-3">
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted">{h.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            {h.tab ? <Button size="sm" variant="outline" onClick={() => onTab(h.tab)}>Open {h.link} <ArrowRight className="h-4 w-4" /></Button>
              : <Link to={h.to} className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border px-3 text-sm font-semibold text-fg hover:bg-surface2">Open {h.link} <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>}
          </div>
        </details>
      ))}
    </div>
  );
}

// What is not kept here, and why (so nobody changes a rule the law or government accounting sets)
const FIXED = [
  ['KK member age: 15 to 30', 'Set by law: the SK Reform Act (RA 10742, as amended by RA 11768).', 'Cannot be changed'],
  ['SK positions: Chairperson, Secretary, Treasurer, SK Members', 'Set by law (RA 10742). They are also the officer positions offered as Person responsible.', 'Cannot be changed'],
  ['The SK Fund: 10% of the barangay’s general fund', 'Set by law (RA 10742); it is the starting figure of the Annual Budget.', 'Cannot be changed'],
  ['Budget classes PS, MOOE and CO, and the chart of accounts', 'Government budgeting and accounting rules. The Annual Budget, ABYIP and Fund Utilization report follow them.', 'Cannot be changed'],
  ['Receipts required, and the two-person rule for money', 'Internal control: no one approves their own expense, and every expense has its receipt.', 'Cannot be changed'],
  ['Annual Budget, ABYIP, CBYDP and Fund Utilization forms', 'The official forms the SK submits; their layout follows the official templates.', 'Signatories are edited on each form'],
  ['Points per activity (the award matrix)', 'The SK’s approved basis for points. It stays the same for the whole year so points are fair to every member.', 'Technical administrator, at the start of a year, when the SK approves a new matrix'],
  ['The Audit Logs', 'The record of who did what. It can be read and searched, never edited or deleted.', 'Cannot be changed'],
];

function FixedTab() {
  return (
    <Card><CardContent className="p-4 sm:p-6">
      <h2 className="font-display text-lg font-bold text-fg">What is not kept in Maintenance, and why</h2>
      <p className="mb-4 text-sm text-muted">These come from the law, government accounting, or the SK’s approved rules, so they are not changed from the system.</p>
      <ul className="divide-y divide-border rounded-xl border border-border">
        {FIXED.map(([what, why, who]) => (
          <li key={what} className="grid gap-1 px-4 py-3 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_minmax(0,12rem)] md:gap-4">
            <p className="font-semibold text-fg">{what}</p>
            <p className="text-sm text-muted">{why}</p>
            <p className="text-xs font-semibold text-subtle md:text-right">{who}</p>
          </li>
        ))}
      </ul>
    </CardContent></Card>
  );
}
