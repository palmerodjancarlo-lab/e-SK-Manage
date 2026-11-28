// The sign-up list of one announcement (e.g. the Liga): name, age and sitio as they were when each
// member registered. For the SK Secretary (and the Chairperson): print or download it, and see who
// already got points from it (points are given in Rewards & Points → Give points).
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FileSpreadsheet, Printer, Users, Hourglass, Check, Award } from 'lucide-react';
import api from '../../lib/api';
import { Modal, Button, Spinner, EmptyState, Badge } from '../ui';
import { downloadRegistrationsXlsx, printRegistrations } from '../../lib/attendance';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');

export default function RegistrationList({ announcementId, onClose, pointsTo }) {
  const [busy, setBusy] = useState('');
  const q = useQuery({
    queryKey: ['registrations', announcementId],
    queryFn: async () => (await api.get(`/announcements/${announcementId}/registrations`)).data,
  });
  const ann = q.data?.announcement;
  const regs = q.data?.registrations || [];
  const out = async (kind) => {
    setBusy(kind);
    try {
      if (kind === 'xlsx') downloadRegistrationsXlsx({ announcement: ann, registrations: regs });
      else if (!printRegistrations({ announcement: ann, registrations: regs })) toast.error('Allow pop-ups to print.');
    } finally { setBusy(''); }
  };

  return (
    <Modal open onClose={onClose} size="lg" title={ann ? `Registrations · ${ann.title}` : 'Registrations'}
      footer={<Button variant="ghost" onClick={onClose}>Close</Button>}>
      {q.isLoading ? <div className="flex justify-center py-10" role="status"><Spinner className="h-6 w-6 text-primary" /><span className="sr-only">Loading…</span></div>
        : q.isError ? <p className="text-sm text-danger">{q.error.response?.data?.message || 'Could not load the list.'}</p>
        : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" loading={busy === 'xlsx'} disabled={!regs.length} onClick={() => out('xlsx')}><FileSpreadsheet className="h-4 w-4" /> Excel</Button>
              <Button size="sm" variant="outline" loading={busy === 'print'} disabled={!regs.length} onClick={() => out('print')}><Printer className="h-4 w-4" /> Print / PDF</Button>
              {pointsTo && regs.length > 0 && <Link to={pointsTo} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-primary hover:bg-primary/10"><Award aria-hidden="true" className="h-4 w-4" /> Give points from this list</Link>}
            </div>
            {!regs.length ? <EmptyState icon={Users} title="No one has registered yet" description="Members who tap Register on this announcement appear here." />
              : (
                <div tabIndex={0} role="region" aria-label="Registration list" className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full min-w-[520px] text-sm">
                    <thead className="bg-surface2/60 text-left text-xs font-bold uppercase tracking-wide text-muted">
                      <tr><th className="px-3 py-2">No.</th><th className="px-3 py-2">Name</th><th className="px-3 py-2">Age</th><th className="px-3 py-2">Sitio</th><th className="px-3 py-2">Registered</th><th className="px-3 py-2">Points</th></tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {regs.map((r, i) => (
                        <tr key={r._id}>
                          <td className="px-3 py-2 tabular-nums text-subtle">{i + 1}</td>
                          <td className="px-3 py-2 font-semibold text-fg">{r.name}{!r.idVerified && <Badge variant="warning" className="ml-2"><Hourglass className="h-3 w-3" /> Not verified</Badge>}</td>
                          <td className="px-3 py-2 tabular-nums">{r.age ?? '—'}</td>
                          <td className="px-3 py-2">{r.sitio || '—'}</td>
                          <td className="px-3 py-2 text-muted">{fmt(r.registeredAt)}</td>
                          <td className="px-3 py-2">{r.pointsAwardedAt ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-success"><Check aria-hidden="true" className="h-3.5 w-3.5" /> Given</span> : <span className="text-xs text-subtle">Not yet</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            <p className="text-xs text-subtle">Name, age and sitio come from each member’s profile on the day they registered. Members not yet verified can register, but get no points until the Chairperson verifies their residency.</p>
          </div>
        )}
    </Modal>
  );
}
