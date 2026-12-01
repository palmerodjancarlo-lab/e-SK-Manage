// pages/shared/Permissions.jsx — "Who can do what": every action and the roles allowed to do it
// (the ISO evaluators: "need to specify which role is authorized").
import { Check, Minus, UserCheck } from 'lucide-react';
import { useAuth } from '../../context/auth-store';
import { PERMISSIONS, ROLE_COLUMNS, access } from '../../lib/permissions';
import { cn } from '../../lib/utils';
import { PageHeader } from '../../components/ui';

const MY_COL = { admin: 'C', sk_chairperson: 'C', sk_secretary: 'S', sk_treasurer: 'T', sk_kagawad: 'M', kabataan: 'K' };

function Cell({ v }) {
  if (v === 'yes') return <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-success/15 text-success"><Check aria-label="Allowed" className="h-4 w-4" /></span>;
  if (v === 'assigned') return <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary"><UserCheck aria-hidden="true" className="h-3 w-3" />If assigned</span>;
  return <Minus aria-label="Not allowed" className="mx-auto h-4 w-4 text-subtle" />;
}

export default function Permissions() {
  const { user } = useAuth();
  const mine = MY_COL[user?.role];
  return (
    <div className="space-y-6">
      <PageHeader title="Who can do what" description="Each action in e-SK Manage and the roles allowed to do it. The system enforces these rules; this page shows them." />
      <p className="flex flex-wrap items-center gap-3 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><Cell v="yes" /> Allowed</span>
        <span className="inline-flex items-center gap-1.5"><Cell v="assigned" /> Only when given the job: a PPA the Chairperson assigned them, or an event’s attendance they were asked to keep</span>
        <span className="inline-flex items-center gap-1.5"><Cell v="no" /> Not allowed</span>
      </p>
      {PERMISSIONS.map((g) => (
        <section key={g.area} aria-labelledby={`perm-${g.area}`} className="overflow-x-auto rounded-2xl border border-border bg-surface shadow-card">
          <table className="w-full min-w-[720px] text-sm">
            <caption id={`perm-${g.area}`} className="px-5 pb-1 pt-4 text-left font-bold text-fg">{g.area}</caption>
            <thead>
              <tr className="border-b border-border text-xs text-muted">
                <th scope="col" className="px-5 py-2.5 text-left font-medium">Action</th>
                {ROLE_COLUMNS.map((c) => (
                  <th key={c.key} scope="col" className={cn('w-28 px-2 py-2.5 text-center font-medium', c.key === mine && 'bg-primary/[0.06] text-primary')}>
                    {c.label}{c.key === mine && <span className="block text-[10px] font-bold uppercase">You</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {g.rows.map((r) => (
                <tr key={r.action}>
                  <th scope="row" className="px-5 py-2.5 text-left font-normal text-fg">{r.action}</th>
                  {ROLE_COLUMNS.map((c) => (
                    <td key={c.key} className={cn('px-2 py-2.5 text-center', c.key === mine && 'bg-primary/[0.06]')}><Cell v={access(r, c.key)} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
