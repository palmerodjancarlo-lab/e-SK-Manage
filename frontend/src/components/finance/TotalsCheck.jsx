// Saved totals checked against the records they come from (audit F-21). Shown only when something
// differs. The Chairperson recalculates them; funds and expenses themselves are never changed.
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import api from '../../lib/api';
import { pesoFixed as peso } from '../../lib/utils';
import { Button } from '../ui';

export default function TotalsCheck({ canFix }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['totals-check'], queryFn: async () => (await api.get('/finance/reconcile')).data.drift || [], retry: false });
  const m = useMutation({
    mutationFn: () => api.post('/finance/reconcile'),
    onSuccess: (r) => { toast.success(r.data.message); qc.invalidateQueries(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not recalculate.'),
  });
  const drift = q.data || [];
  if (!drift.length) return null;
  return (
    <div className="mb-4 rounded-xl border border-warning/50 bg-warning/10 p-4 text-sm" role="status">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-semibold text-fg"><AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0 text-warning" /> {drift.length} saved total{drift.length === 1 ? '' : 's'} don’t match the records</p>
          <p className="mt-0.5 text-muted">A program, project or activity shows a total that differs from its expenses or budget. {canFix ? 'Recalculating sets it from the records; no fund or expense changes.' : 'The SK Chairperson can recalculate it.'}</p>
          <ul className="mt-2 space-y-0.5 text-xs text-muted">
            {drift.slice(0, 5).map((d) => <li key={`${d.type}-${d.id}-${d.field}`}><span className="text-fg">{d.title}</span> · {d.label}: saved {peso(d.saved)}, records {peso(d.expected)}</li>)}
            {drift.length > 5 && <li>and {drift.length - 5} more</li>}
          </ul>
        </div>
        {canFix && <Button size="sm" variant="outline" className="shrink-0" loading={m.isPending} onClick={() => m.mutate()}><RefreshCw className="h-4 w-4" /> Recalculate</Button>}
      </div>
    </div>
  );
}
