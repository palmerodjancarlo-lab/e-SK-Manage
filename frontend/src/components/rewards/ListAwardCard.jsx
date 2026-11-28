// Give points to members on an announcement's registration list (e.g. everyone who joined the Liga),
// in one step. Members who already got points from this list are left out (no double counting);
// members not yet verified are shown but get no points until the Chairperson verifies them.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ListChecks, Check, Hourglass } from 'lucide-react';
import api from '../../lib/api';
import { Card, CardContent, Select, Input, Button, Spinner } from '../ui';
import { useConfirm } from '../../context/confirm-store';

export default function ListAwardCard({ matrix, initialList = '', onDone }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [listId, setListId] = useState(initialList);
  const [criterion, setCriterion] = useState('');
  const [reason, setReason] = useState('');
  const [unticked, setUnticked] = useState(() => new Set());

  const listsQ = useQuery({ queryKey: ['registration-lists'], queryFn: async () => (await api.get('/announcements/with-registrations')).data.announcements || [] });
  const regsQ = useQuery({
    queryKey: ['registrations', listId],
    queryFn: async () => (await api.get(`/announcements/${listId}/registrations`)).data,
    enabled: !!listId,
  });
  const regs = regsQ.data?.registrations || [];
  const open = regs.filter((r) => !r.pointsAwardedAt && r.userId);
  const picked = open.filter((r) => !unticked.has(r._id));
  const crit = (matrix?.criteria || []).find((c) => c.key === criterion);
  const eligible = picked.filter((r) => r.idVerified);

  const m = useMutation({
    mutationFn: () => api.post('/points/bulk-award', { userIds: picked.map((r) => r.userId), criterion, reason: reason.trim(), announcementId: listId }),
    onSuccess: (r) => {
      toast.success(r.data.message || 'Points given.');
      setReason(''); setUnticked(new Set());
      ['registrations', 'registration-lists', 'standings'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      onDone?.();
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not give the points.'),
  });
  const submit = async (e) => {
    e.preventDefault();
    if (!listId) return toast.error('Choose a registration list.');
    if (!eligible.length) return toast.error('Tick at least one verified member.');
    if (!criterion) return toast.error('Choose what the points are for.');
    if (reason.trim().length < 3) return toast.error('Write the reason.');
    if (await confirm({
      title: `Give ${crit.points} points to ${eligible.length} member${eligible.length === 1 ? '' : 's'}?`,
      message: `${crit.label}: “${reason.trim()}”.${picked.length > eligible.length ? ` ${picked.length - eligible.length} not yet verified get no points.` : ''} Members on this list can’t get points from it twice.`,
      confirmLabel: 'Give points',
    })) m.mutate();
  };
  const toggle = (id) => setUnticked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <Card>
      <CardContent>
        <h2 className="flex items-center gap-2 font-bold text-fg"><ListChecks aria-hidden="true" className="h-5 w-5 text-primary" /> Give points from a registration list</h2>
        <p className="mt-1 text-sm text-muted">For sign-ups from an announcement, e.g. everyone who joined the Liga.</p>
        <form onSubmit={submit} className="mt-4 space-y-4">
          <Select label="Registration list" value={listId} onChange={(e) => { setListId(e.target.value); setUnticked(new Set()); }}>
            <option value="">{listsQ.isLoading ? 'Loading…' : (listsQ.data || []).length ? 'Choose an announcement…' : 'No announcement has taken registrations yet'}</option>
            {(listsQ.data || []).map((a) => <option key={a._id} value={a._id}>{a.title} · {a.registeredCount} registered{a.pointsGivenCount ? `, ${a.pointsGivenCount} given points` : ''}</option>)}
          </Select>

          {listId && (regsQ.isLoading ? <div className="flex justify-center py-4"><Spinner className="h-5 w-5 text-primary" /></div> : (
            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-fg">Members ({picked.length} of {open.length} ticked)</legend>
              {!regs.length ? <p className="text-sm text-muted">No one has registered yet.</p> : (
                <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border">
                  {regs.map((r) => {
                    const given = !!r.pointsAwardedAt;
                    return (
                      <li key={r._id}>
                        <label className={given ? 'flex items-center gap-3 px-3 py-2 opacity-60' : 'flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-surface2/60'}>
                          <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--primary))]" disabled={given || !r.userId} checked={!given && !unticked.has(r._id)} onChange={() => toggle(r._id)} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold text-fg">{r.name}</span>
                            <span className="block text-xs text-muted">{[r.age != null ? `${r.age} yrs` : '', r.sitio].filter(Boolean).join(' · ')}</span>
                          </span>
                          {given ? <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-success"><Check aria-hidden="true" className="h-3.5 w-3.5" /> Given</span>
                            : !r.idVerified && <span className="inline-flex shrink-0 items-center gap-1 text-xs text-warning"><Hourglass aria-hidden="true" className="h-3.5 w-3.5" /> Not verified</span>}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </fieldset>
          ))}

          <Select label="Points for" value={criterion} onChange={(e) => setCriterion(e.target.value)}>
            <option value="">Choose a criterion…</option>
            {(matrix?.criteria || []).map((c) => <option key={c.key} value={c.key}>{c.label} · {c.points} pts</option>)}
          </Select>
          <Input label="Reason (saved as the record)" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Played in the Liga ng Kabataan 2026" />
          <Button type="submit" loading={m.isPending} disabled={!listId || !eligible.length} className="w-full">
            {listId && picked.length && !eligible.length ? 'No verified member left to give points to' : crit && eligible.length ? `Give ${crit.points} points to ${eligible.length} member${eligible.length === 1 ? '' : 's'}` : 'Give points'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
