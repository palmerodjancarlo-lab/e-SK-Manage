// SK committees and their heads — kept by the SK Chairperson. A PPA's Person Responsible
// is picked from this list (the panel asked that it not be hard-coded).
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Plus, Trash2, Check, UsersRound } from 'lucide-react';
import api from '../../lib/api';
import { roleLabel } from '../../lib/roles';
import { useCommittees } from '../../lib/budget';
import { Modal, Button, Input, Select, IconButton, Spinner } from '../ui';
import { useConfirm } from '../../context/confirm-store';
import ArchiveLink from '../ui/ArchiveLink';

export default function CommitteesModal({ onClose }) {
  const confirm = useConfirm();
  const qc = useQueryClient();
  const committeesQ = useCommittees();
  const officersQ = useQuery({
    queryKey: ['members', 'officers'],
    queryFn: async () => ((await api.get('/auth/members')).data.users || []).filter((u) => u.role && u.role !== 'kabataan'),
  });
  const [name, setName] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['committees'] });
  const err = (e) => toast.error(e.response?.data?.message || 'Could not save.');
  const addM = useMutation({ mutationFn: () => api.post('/committees', { name: name.trim() }), onSuccess: () => { toast.success('Committee added.'); setName(''); refresh(); }, onError: err });
  const editM = useMutation({ mutationFn: ({ id, ...body }) => api.put(`/committees/${id}`, body), onSuccess: () => { toast.success('Saved.'); refresh(); }, onError: err });
  const delM = useMutation({ mutationFn: (id) => api.delete(`/committees/${id}`), onSuccess: (r) => { toast.success(r.data.message || 'Removed.'); refresh(); }, onError: err });
  const officers = officersQ.data || [];

  return (
    <Modal open onClose={onClose} size="lg" title="SK committees"
      description="Each PPA’s Person Responsible is one of these committees. Set who chairs each one."
      footer={<><ArchiveLink tab="committees" className="mr-auto" /><Button variant="ghost" onClick={onClose}>Done</Button></>}>
      <div className="space-y-4">
        <form className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); if (name.trim() && !addM.isPending) addM.mutate(); }}>
          <Input label="New committee" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Committee on Environment" maxLength={80} />
          <Button type="submit" loading={addM.isPending} disabled={name.trim().length < 3}><Plus className="h-4 w-4" /> Add</Button>
        </form>
        {committeesQ.isLoading ? <div className="flex justify-center py-6" role="status"><Spinner className="h-6 w-6 text-primary" /></div> : (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {(committeesQ.data || []).length === 0 && <li className="flex items-center gap-2 px-3 py-6 text-sm text-muted"><UsersRound aria-hidden="true" className="h-4 w-4" /> No committees yet.</li>}
            {(committeesQ.data || []).map((c) => <Row key={c._id} c={c} officers={officers} onSave={(body) => editM.mutate({ id: c._id, ...body })} onRemove={async () => { if (await confirm({ title: `Remove ${c.name}?`, confirmLabel: 'Remove', danger: true, message: `${c.name} moves to the Archive. PPAs already assigned to it keep the name. You can restore it from the Archive.` })) delM.mutate(c._id); }} />)}
          </ul>
        )}
      </div>
    </Modal>
  );
}

function Row({ c, officers, onSave, onRemove }) {
  const [name, setName] = useState(c.name);
  const changed = name.trim() !== c.name;
  return (
    <li className="grid gap-2 px-3 py-3 sm:grid-cols-[1fr_14rem_auto] sm:items-end">
      <div className="flex items-end gap-2">
        <Input label="Committee" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="flex-1" />
        {changed && <IconButton icon={Check} label={`Save the new name of ${c.name}`} onClick={() => onSave({ name: name.trim() })} />}
      </div>
      <Select label="Head" value={c.head?._id || ''} onChange={(e) => onSave({ head: e.target.value || null })}>
        <option value="">Not yet assigned</option>
        {officers.map((o) => <option key={o._id} value={o._id}>{o.firstName} {o.lastName} — {roleLabel(o.role)}</option>)}
      </Select>
      <IconButton icon={Trash2} tone="danger" label={`Remove ${c.name}`} onClick={onRemove} />
    </li>
  );
}
