// SK committees and who heads each one: what a PPA's Person responsible is chosen from (the pre-defense
// panel: "is it in a maintenance by the admin? … so it can be added to"). Used in Administration →
// Maintenance and, for a quick change, from the program form.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Plus, Check, Archive as ArchiveIcon, UsersRound } from 'lucide-react';
import api from '../../lib/api';
import { roleLabel } from '../../lib/roles';
import { Button, Input, Select, IconButton, Spinner, Badge } from '../ui';
import { useConfirm } from '../../context/confirm-store';
import ArchiveLink from '../ui/ArchiveLink';

export default function CommitteesManager({ showPositions = true }) {
  const confirm = useConfirm();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['maintenance-committees'], queryFn: async () => (await api.get('/maintenance/committees')).data });
  const officersQ = useQuery({
    queryKey: ['members', 'officers'],
    queryFn: async () => ((await api.get('/auth/members')).data.users || []).filter((u) => u.role && u.role !== 'kabataan'),
  });
  const [name, setName] = useState('');
  const refresh = () => { qc.invalidateQueries({ queryKey: ['maintenance-committees'] }); qc.invalidateQueries({ queryKey: ['committees'] }); };
  const err = (e) => toast.error(e.response?.data?.message || 'Could not save.');
  const addM = useMutation({ mutationFn: () => api.post('/committees', { name: name.trim() }), onSuccess: () => { toast.success('Committee added.'); setName(''); refresh(); }, onError: err });
  const editM = useMutation({ mutationFn: ({ id, ...body }) => api.put(`/committees/${id}`, body), onSuccess: (r) => { toast.success(r.data.message || 'Saved.'); refresh(); }, onError: err });
  const delM = useMutation({ mutationFn: (id) => api.delete(`/committees/${id}`), onSuccess: (r) => { toast.success(r.data.message || 'Moved to the Archive.'); refresh(); }, onError: err });
  const officers = officersQ.data || [];
  const all = q.data?.committees || [];
  const active = all.filter((c) => c.isActive);
  const archived = all.filter((c) => !c.isActive);

  return (
    <div className="space-y-5">
      <form className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); if (name.trim().length >= 3 && !addM.isPending) addM.mutate(); }}>
        <Input label="Add a committee" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Committee on Environment" maxLength={80} />
        <Button type="submit" loading={addM.isPending} disabled={name.trim().length < 3}><Plus className="h-4 w-4" /> Add</Button>
      </form>

      {q.isLoading ? <div className="flex justify-center py-6" role="status"><Spinner className="h-6 w-6 text-primary" /><span className="sr-only">Loading committees…</span></div> : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {active.length === 0 && <li className="flex items-center gap-2 px-4 py-6 text-sm text-muted"><UsersRound aria-hidden="true" className="h-4 w-4" /> No committees yet. Add the SK’s committees above.</li>}
          {active.map((c) => (
            <Row key={`${c._id}-${c.name}`} c={c} officers={officers} busy={editM.isPending}
              onSave={(body) => editM.mutate({ id: c._id, ...body })}
              onRemove={async () => {
                if (await confirm({ title: `Move ${c.name} to the Archive?`, confirmLabel: 'Move to Archive', danger: true,
                  message: `${c.used ? `${c.used} PPA${c.used === 1 ? '' : 's'} name${c.used === 1 ? 's' : ''} it as Person responsible and keep${c.used === 1 ? 's' : ''} the name. ` : ''}It disappears from the Person responsible list. You can restore it from the Archive.` })) delM.mutate(c._id);
              }} />
          ))}
        </ul>
      )}

      {showPositions && (q.data?.positions || []).length > 0 && (
        <div>
          <p className="text-sm font-semibold text-fg">Officer positions</p>
          <p className="mb-2 text-xs text-muted">Also offered as Person responsible. They are the SK positions set by law, so they are not edited here.</p>
          <div className="flex flex-wrap gap-2">
            {q.data.positions.map((p) => <Badge key={p.name} variant="default">{p.name}{p.used ? ` · ${p.used} PPA${p.used === 1 ? '' : 's'}` : ''}</Badge>)}
          </div>
        </div>
      )}

      {archived.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <ArchiveIcon aria-hidden="true" className="h-3.5 w-3.5" />
          In the Archive: {archived.map((c) => c.name).join(', ')}.
          <ArchiveLink tab="committees" />
        </p>
      )}
    </div>
  );
}

function Row({ c, officers, busy, onSave, onRemove }) {
  const [name, setName] = useState(c.name);
  const changed = name.trim() !== c.name && name.trim().length >= 3;
  return (
    <li className="grid gap-3 px-4 py-3 md:grid-cols-[minmax(0,1fr)_15rem_auto] md:items-end">
      <div>
        <div className="flex items-end gap-2">
          <Input label="Committee" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="flex-1" />
          {changed && <IconButton icon={Check} label={`Save the new name of ${c.name}`} disabled={busy} onClick={() => onSave({ name: name.trim() })} />}
        </div>
        <p className="mt-1 text-xs text-subtle">{c.used ? `Person responsible of ${c.used} PPA${c.used === 1 ? '' : 's'}. Renaming updates them.` : 'Not used by any PPA yet.'}</p>
      </div>
      <Select label="Head (chairs it)" value={c.head?._id || ''} onChange={(e) => onSave({ head: e.target.value || null })}>
        <option value="">Not yet assigned</option>
        {officers.map((o) => <option key={o._id} value={o._id}>{o.firstName} {o.lastName} · {roleLabel(o.role)}</option>)}
      </Select>
      <IconButton icon={ArchiveIcon} tone="danger" label={`Move ${c.name} to the Archive`} onClick={onRemove} />
    </li>
  );
}
