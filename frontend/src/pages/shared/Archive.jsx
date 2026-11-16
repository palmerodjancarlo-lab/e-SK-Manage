// src/pages/shared/Archive.jsx — everything removed in the system, one tab per type.
// Removing (or voiding money) never erases a record; it lands here. Whoever could remove it can
// restore it. Deleting for good is the SK Chairperson's call only, and money needs a reason.
// Each type's own page links straight to its tab: /admin/archive?tab=funds
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Archive as ArchiveIcon, Wallet, Receipt, FolderKanban, CalendarDays, Megaphone, Gift, FileText, Users2, Users, RotateCcw, Trash2, Search,
} from 'lucide-react';
import api from '../../lib/api';
import { cn, peso } from '../../lib/utils';
import { useConfirm } from '../../context/confirm-store';
import { Button, Card, CardContent, EmptyState, Modal, PageHeader, Spinner, Table, THead, TBody, TR, TH, TD, Textarea } from '../../components/ui';

const ARCHIVE_TABS = [
  { key: 'funds', label: 'Funds', icon: Wallet, what: 'Voided fund receipts' },
  { key: 'expenses', label: 'Expenses', icon: Receipt, what: 'Voided expenses' },
  { key: 'programs', label: 'Programs', icon: FolderKanban, what: 'Removed programs, with their projects and activities' },
  { key: 'meetings', label: 'Events', icon: CalendarDays, what: 'Removed meetings and events' },
  { key: 'announcements', label: 'Announcements', icon: Megaphone, what: 'Removed announcements' },
  { key: 'rewards', label: 'Rewards', icon: Gift, what: 'Rewards taken out of the catalog' },
  { key: 'reports', label: 'Reports', icon: FileText, what: 'Removed plans and reports' },
  { key: 'committees', label: 'Committees', icon: Users2, what: 'Removed committees' },
  { key: 'users', label: 'Accounts', icon: Users, what: 'Removed member and officer accounts. They can’t sign in until restored.' },
];

const when = (d) => (d ? new Date(d).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

export default function Archive() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [purging, setPurging] = useState(null); // money record waiting for a reason
  const [reason, setReason] = useState('');

  const summary = useQuery({ queryKey: ['archive-summary'], queryFn: async () => (await api.get('/archive/summary')).data, staleTime: 0 });
  const tabs = useMemo(() => ARCHIVE_TABS.filter((t) => summary.data?.counts && t.key in summary.data.counts), [summary.data]);
  const asked = params.get('tab');
  const tab = tabs.find((t) => t.key === asked) ? asked : tabs[0]?.key;
  const current = ARCHIVE_TABS.find((t) => t.key === tab);

  const list = useQuery({
    queryKey: ['archive', tab],
    queryFn: async () => (await api.get(`/archive/${tab}`)).data,
    enabled: !!tab,
    staleTime: 0, // always fresh: records are removed from other pages
  });


  const afterChange = (msg) => {
    toast.success(msg);
    qc.invalidateQueries(); // the record reappears (or is gone) on its own page, dashboards and totals too
  };
  const restore = useMutation({
    mutationFn: (item) => api.post(`/archive/${tab}/${item._id}/restore`),
    onSuccess: (r) => afterChange(r.data.message),
    onError: (e) => toast.error(e.response?.data?.message || 'Could not restore.'),
  });
  const purge = useMutation({
    mutationFn: ({ item, why }) => api.delete(`/archive/${tab}/${item._id}`, { data: { reason: why } }),
    onSuccess: (r) => { setPurging(null); setReason(''); afterChange(r.data.message); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not delete.'),
  });

  const askRestore = async (item) => {
    if (await confirm({ title: `Restore “${item.title}”?`, message: 'It goes back to where it was removed from.', confirmLabel: 'Restore' })) restore.mutate(item);
  };
  const askPurge = async (item) => {
    if (list.data?.money) { setReason(''); setPurging(item); return; }
    if (await confirm({ title: `Delete “${item.title}” for good?`, message: 'This can’t be undone. A copy is kept in the Audit Logs.', confirmLabel: 'Delete permanently', danger: true })) purge.mutate({ item, why: '' });
  };

  const items = (list.data?.items || []).filter((i) => !q || `${i.title} ${i.detail} ${i.reason} ${i.removedBy}`.toLowerCase().includes(q.toLowerCase()));
  const canPurge = !!summary.data?.canPurge;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Archive"
        description="Everything removed or voided stays here. Restore it, or (SK Chairperson only) delete it for good."
      />

      {summary.isLoading ? (
        <div className="grid place-items-center py-16"><Spinner /></div>
      ) : !tabs.length ? (
        <EmptyState icon={ArchiveIcon} title="Nothing to show" description="Your role has no archive to open." />
      ) : (
        <>
          <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-surface2 p-1 [scrollbar-width:thin] [&>*]:shrink-0 [&>*]:whitespace-nowrap sm:inline-flex" role="tablist" aria-label="Archive sections">
            {tabs.map((t) => {
              const n = summary.data.counts[t.key];
              return (
                <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => { setQ(''); setParams({ tab: t.key }, { replace: true }); }}
                  className={cn('inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition-colors',
                    tab === t.key ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>
                  <t.icon className="h-4 w-4" aria-hidden="true" /> {t.label}
                  {n > 0 && <span className="rounded-full bg-border px-1.5 text-[11px] tabular-nums text-muted">{n}</span>}
                </button>
              );
            })}
          </div>

          <Card>
            <CardContent className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted">{current?.what}</p>
                <label className="relative sm:w-72">
                  <span className="sr-only">Search the archive</span>
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden="true" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…"
                    className="h-10 w-full rounded-lg border border-border bg-surface pl-9 pr-3 text-sm text-fg placeholder:text-subtle focus:outline-none focus:ring-2 focus:ring-primary/40" />
                </label>
              </div>

              {list.isLoading ? (
                <div className="grid place-items-center py-12"><Spinner /></div>
              ) : !items.length ? (
                <EmptyState icon={current?.icon || ArchiveIcon} title={q ? 'No match' : 'Nothing archived'} description={q ? 'Try another word.' : 'Records removed from this part of the system will appear here.'} />
              ) : (
                <Table label={`Archived ${current?.label.toLowerCase()}`} stack>
                  <THead>
                    <TR>
                      <TH>Record</TH>
                      {list.data?.money && <TH className="text-right">Amount</TH>}
                      <TH>Removed</TH>
                      <TH>Reason</TH>
                      <TH className="text-right"><span className="sr-only">Actions</span></TH>
                    </TR>
                  </THead>
                  <TBody>
                    {items.map((i) => (
                      <TR key={i._id}>
                        <TD label="Record">
                          <p className="font-semibold text-fg">{i.title}</p>
                          {i.detail && <p className="text-xs capitalize text-muted">{i.detail}</p>}
                        </TD>
                        {list.data?.money && <TD label="Amount" className="text-right tabular-nums">{peso(i.amount)}</TD>}
                        <TD label="Removed">
                          <p className="text-sm">{when(i.removedAt)}</p>
                          {i.removedBy && <p className="text-xs text-muted">by {i.removedBy}</p>}
                        </TD>
                        <TD label="Reason" className="max-w-xs text-sm text-muted">{i.reason || '—'}</TD>
                        <TD className="text-right">
                          <div className="flex flex-wrap justify-end gap-2">
                            <Button size="sm" variant="outline" onClick={() => askRestore(i)} disabled={restore.isPending}>
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Restore
                            </Button>
                            {canPurge && (
                              <Button size="sm" variant="subtle" className="text-danger hover:text-danger" onClick={() => askPurge(i)} disabled={purge.isPending}>
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete for good
                              </Button>
                            )}
                          </div>
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* Money is deleted for good only with a reason; the audit log keeps it with a copy of the record */}
      <Modal
        open={!!purging}
        onClose={() => setPurging(null)}
        title="Delete this money record for good?"
        description={purging ? `${purging.title} · ${peso(purging.amount)}` : ''}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setPurging(null)}>Cancel</Button>
            <Button variant="danger" loading={purge.isPending} disabled={reason.trim().length < 5}
              onClick={() => purge.mutate({ item: purging, why: reason.trim() })}>
              Delete permanently
            </Button>
          </>
        )}
      >
        <div className="space-y-3">
          <p className="text-sm text-muted">This can’t be undone. The Audit Logs keep a copy of the record with your reason.</p>
          <Textarea label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} rows={3}
            placeholder="e.g. Duplicate entry of the same receipt" />
        </div>
      </Modal>
    </div>
  );
}
