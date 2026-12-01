// Who prepares which report (the ISO evaluators: "specify who was assigned to generate a report"),
// and work the Chairperson hands out (groupmate review, 2026-11-29): Programs & Projects to the SK
// Secretary; Meetings & Events and Announcements to the Secretary or a specific SK Member. The officer
// sees it here (SK Members on their dashboard), gets a notification, and marks it done.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Check, X } from 'lucide-react';
import api from '../../lib/api';
import { roleLabel } from '../../lib/roles';
import { cn } from '../../lib/utils';
import { Badge, Button, Input, Select } from '../ui';

// who may be given each one (same rule as the server)
// The Treasurer prepares the Annual Budget, Fund Utilization, ABYIP and CBYDP; the Secretary the Accomplishment Report
const PREPARER_FOR = { annual_budget: ['sk_treasurer'], utilization: ['sk_treasurer'], abyip: ['sk_treasurer'], cbydp: ['sk_treasurer'],
  accomplishment_report: ['sk_secretary'],
  programs: ['sk_secretary'], events: ['sk_secretary', 'sk_kagawad'], announcements: ['sk_secretary', 'sk_kagawad'] };
const REPORTS = [['annual_budget', 'Annual Budget'], ['utilization', 'Fund Utilization report'], ['abyip', 'ABYIP'], ['cbydp', 'CBYDP'], ['accomplishment_report', 'Accomplishment Report']];
const TASKS = [['programs', 'Programs & Projects'], ['events', 'Meetings & Events'], ['announcements', 'Announcements']];
const isTask = (k) => TASKS.some(([x]) => x === k);
const YEAR = new Date().getFullYear();
const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');

export default function ReportTasks({ head, userId, className = 'mt-8' }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ kind: 'abyip', fiscalYear: YEAR, assignedTo: '', dueDate: '', note: '' });
  const tasksQ = useQuery({ queryKey: ['report-tasks'], queryFn: async () => (await api.get('/finance/report-tasks')).data });
  const officersQ = useQuery({
    queryKey: ['members-roster', 'officials'], enabled: head,
    queryFn: async () => (await api.get('/auth/members')).data.users || [],
  });
  // only the officers who prepare the chosen report (same rule as the server)
  const roles = PREPARER_FOR[form.kind];
  // the SK Secretary first, then the SK Members by name
  const preparers = (officersQ.data || []).filter((u) => roles.includes(u.role) && u.isActive !== false)
    .sort((a, b) => roles.indexOf(a.role) - roles.indexOf(b.role) || `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`));
  const assignedTo = form.assignedTo && preparers.some((u) => u._id === form.assignedTo) ? form.assignedTo : (preparers.length === 1 ? preparers[0]._id : '');
  const refresh = () => qc.invalidateQueries({ queryKey: ['report-tasks'] });
  const add = useMutation({
    mutationFn: () => api.post('/finance/report-tasks', { ...form, assignedTo }),
    onSuccess: (r) => { toast.success(r.data.message); setForm((f) => ({ ...f, assignedTo: '', dueDate: '', note: '' })); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not assign.'),
  });
  const done = useMutation({ mutationFn: (id) => api.put(`/finance/report-tasks/${id}/done`), onSuccess: (r) => { toast.success(r.data.message); refresh(); }, onError: (e) => toast.error(e.response?.data?.message || 'Failed.') });
  const cancel = useMutation({ mutationFn: (id) => api.delete(`/finance/report-tasks/${id}`), onSuccess: (r) => { toast.success(r.data.message); refresh(); }, onError: (e) => toast.error(e.response?.data?.message || 'Failed.') });

  const tasks = tasksQ.data?.tasks || [];
  const labels = tasksQ.data?.labels || {};
  if (!head && !tasks.length) return null;
  const today = new Date().setHours(0, 0, 0, 0);
  return (
    <section className={cn(className, 'rounded-2xl border border-border bg-surface p-5 shadow-card')} aria-labelledby="report-tasks">
      <h2 id="report-tasks" className="font-bold text-fg">{head ? 'Assignments' : 'Assigned to you'}</h2>
      <p className="mt-0.5 text-sm text-muted">{head ? 'Choose who prepares each report or handles a task, and by when. They get a notification.' : 'Do these, then mark them done.'}</p>

      {head && (
        <form className="mt-4 grid gap-3 rounded-xl border border-border bg-surface2/40 p-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_0.7fr_1.2fr_1fr_auto] lg:items-end"
          onSubmit={(e) => { e.preventDefault(); if (!add.isPending) add.mutate(); }}>
          <Select label="Report or task" value={form.kind} onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}>
            <optgroup label="Reports">{REPORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</optgroup>
            <optgroup label="Tasks">{TASKS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</optgroup>
          </Select>
          <Input label="Fiscal year" type="number" value={form.fiscalYear} onChange={(e) => setForm((f) => ({ ...f, fiscalYear: Number(e.target.value) }))} />
          <Select label={isTask(form.kind) ? 'Assigned to' : 'Prepared by'} value={assignedTo} onChange={(e) => setForm((f) => ({ ...f, assignedTo: e.target.value }))}
            hint={preparers.length ? undefined : `No active ${roles.map(roleLabel).join(' or ')} account yet.`}>
            <option value="">{preparers.length ? 'Choose…' : '—'}</option>
            {preparers.map((u) => <option key={u._id} value={u._id}>{u.firstName} {u.lastName} · {roleLabel(u.role)}</option>)}
          </Select>
          <Input label="Due (optional)" type="date" value={form.dueDate} onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))} />
          <Button type="submit" loading={add.isPending} disabled={!assignedTo || (isTask(form.kind) && form.note.trim().length < 5)}>Assign</Button>
          {isTask(form.kind) && (
            <div className="sm:col-span-2 lg:col-span-5">
              <Input label="What to do" value={form.note} maxLength={500} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} placeholder="e.g. Post the Liga registration and close it on Friday" />
            </div>
          )}
        </form>
      )}

      {tasks.length > 0 && (
        <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
          {tasks.map((t) => {
            const late = t.status === 'open' && t.dueDate && new Date(t.dueDate).getTime() < today;
            const mine = String(t.assignedTo?._id) === String(userId);
            return (
              <li key={t._id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-fg">{labels[t.kind] || t.kind}{isTask(t.kind) ? '' : ` FY ${t.fiscalYear}`}</p>
                  {t.note && <p className="text-sm text-fg">{t.note}</p>}
                  <p className="text-xs text-muted">
                    {t.assignedTo ? `${t.assignedTo.firstName} ${t.assignedTo.lastName} (${roleLabel(t.assignedTo.role)})` : '—'}
                    {t.dueDate ? ` · due ${fmt(t.dueDate)}` : ''}{t.createdBy ? ` · assigned by ${t.createdBy.firstName} ${t.createdBy.lastName}` : ''}
                  </p>
                </div>
                {t.status === 'done' ? <Badge variant="success">Done {fmt(t.doneAt)}</Badge> : <Badge variant={late ? 'danger' : 'warning'}>{late ? 'Overdue' : isTask(t.kind) ? 'To do' : 'To prepare'}</Badge>}
                {t.status === 'open' && (head || mine) && <Button size="sm" variant="outline" onClick={() => done.mutate(t._id)} disabled={done.isPending}><Check className="h-4 w-4" /> Done</Button>}
                {head && t.status === 'open' && <Button size="sm" variant="ghost" aria-label="Cancel this assignment" className={cn('text-danger')} onClick={() => cancel.mutate(t._id)} disabled={cancel.isPending}><X className="h-4 w-4" /></Button>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
