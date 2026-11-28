// KK members' copy of the Fund Utilization Report: the reports the SK has finalized (newest per
// year), read-only, the same document the officials print. Drafts never appear here.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { FileBarChart, Printer, Eye } from 'lucide-react';
import api from '../../lib/api';
import { peso } from '../../lib/utils';
import { printHtml } from '../../lib/reports';
import { buildUtilizationHtml } from '../../lib/utilizationDoc';
import { Button, EmptyState, Modal, Spinner } from '../ui';

const fmtDay = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' }) : '');

export default function PublishedUtilization() {
  const [open, setOpen] = useState(null);
  const q = useQuery({
    queryKey: ['published-utilization'],
    queryFn: async () => (await api.get('/finance/reports/published/utilization')).data.reports || [],
  });
  const title = (r) => `Fund Utilization Report FY ${r.fiscalYear}`;
  const print = (r) => { if (!printHtml(title(r), buildUtilizationHtml(r.data))) toast.error('Allow pop-ups for this site to print the report.'); };

  return (
    <section>
      <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-fg">Fund Utilization Report</h2>
      <p className="mt-1 text-sm text-muted">The official report the SK prepares for the year: the funds, each program’s budget, what was spent and what is left.</p>
      {q.isLoading ? (
        <div className="flex justify-center py-8" role="status"><Spinner className="h-6 w-6 text-primary" /><span className="sr-only">Loading…</span></div>
      ) : !(q.data || []).length ? (
        <div className="mt-4"><EmptyState icon={FileBarChart} title="No report shared yet" description="It appears here once the SK finalizes this year’s Fund Utilization Report." /></div>
      ) : (
        <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
          {q.data.map((r) => (
            <li key={r._id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                <p className="font-semibold text-fg">{title(r)}</p>
                <p className="text-xs text-muted">
                  As of {r.data.asOf || fmtDay(r.updatedAt)} · Spent {peso(r.data.totals?.spent || 0)} of {peso(r.data.totals?.appropriated || 0)}
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setOpen(r)}><Eye className="h-4 w-4" /> View</Button>
              <Button size="sm" variant="ghost" onClick={() => print(r)}><Printer className="h-4 w-4" /> Print</Button>
            </li>
          ))}
        </ul>
      )}

      {open && (
        <Modal open onClose={() => setOpen(null)} title={title(open)} size="xl"
          footer={<><Button variant="ghost" onClick={() => setOpen(null)}>Close</Button><Button onClick={() => print(open)}><Printer className="h-4 w-4" /> Print or save as PDF</Button></>}>
          <div tabIndex={0} role="region" aria-label={title(open)} className="overflow-x-auto rounded-xl border border-border bg-surface2 p-3">
            <div className="mx-auto min-w-[720px] bg-white p-5" dangerouslySetInnerHTML={{ __html: buildUtilizationHtml(open.data) }} />
          </div>
        </Modal>
      )}
    </section>
  );
}
