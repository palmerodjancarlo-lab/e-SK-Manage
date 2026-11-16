// The reward catalog, as the SK Chairperson and Secretary manage it. It starts with a predefined
// set (backend rewardController STARTER_REWARDS); the SK edits the items, adds more or removes them.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Gift, Plus, Pencil, Trash2, Star, Package } from 'lucide-react';
import api from '../../lib/api';
import { Button, Input, Textarea, Modal, Spinner, EmptyState } from '../ui';
import { useConfirm } from '../../context/confirm-store';
import ArchiveLink from '../ui/ArchiveLink';

const EMPTY = { title: '', description: '', pointsRequired: '', stock: '' };
const stockText = (s) => (s === -1 || s == null ? 'No limit' : s === 0 ? 'Out of stock' : `${s} left`);

function RewardForm({ initial, onClose }) {
  const qc = useQueryClient();
  const editing = !!initial?._id;
  const [f, setF] = useState(() => (initial ? {
    title: initial.title, description: initial.description || '', pointsRequired: String(initial.pointsRequired),
    stock: initial.stock === -1 ? '' : String(initial.stock),
  } : EMPTY));
  const [errors, setErrors] = useState({});
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  const save = useMutation({
    mutationFn: (body) => (editing ? api.put(`/rewards/${initial._id}`, body) : api.post('/rewards', body)),
    onSuccess: () => {
      toast.success(editing ? 'Reward updated.' : 'Reward added.');
      qc.invalidateQueries({ queryKey: ['rewards'] });
      onClose();
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save the reward.'),
  });

  const submit = (e) => {
    e.preventDefault();
    const pts = Number(f.pointsRequired);
    const stock = f.stock.trim() === '' ? -1 : Number(f.stock);
    const errs = {};
    if (!f.title.trim()) errs.title = 'Give the reward a name.';
    if (!Number.isInteger(pts) || pts < 1) errs.pointsRequired = 'Enter whole points, 1 or more.';
    if (!Number.isInteger(stock) || stock < -1) errs.stock = 'Enter a whole number, or leave it empty for no limit.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    save.mutate({ title: f.title.trim(), description: f.description.trim(), pointsRequired: pts, stock });
  };

  return (
    <Modal open onClose={onClose} size="md" title={editing ? 'Edit reward' : 'Add a reward'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" form="reward-form" loading={save.isPending}>{editing ? 'Save changes' : 'Add reward'}</Button></>}>
      <form id="reward-form" onSubmit={submit} noValidate className="space-y-4">
        <Input label="Reward" value={f.title} onChange={set('title')} error={errors.title} placeholder="e.g. School supplies pack" maxLength={80} />
        <Textarea label="Description (optional)" value={f.description} onChange={set('description')} rows={2} maxLength={200} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Points needed" type="number" inputMode="numeric" min={1} value={f.pointsRequired} onChange={set('pointsRequired')} error={errors.pointsRequired} />
          <Input label="Stock" type="number" inputMode="numeric" min={0} value={f.stock} onChange={set('stock')} error={errors.stock} hint="Leave empty for no limit" />
        </div>
      </form>
    </Modal>
  );
}

export default function RewardCatalogAdmin() {
  const confirm = useConfirm();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(null); // null | {} (new) | reward
  const listQ = useQuery({ queryKey: ['rewards'], queryFn: async () => (await api.get('/rewards')).data.rewards || [] });
  const remove = useMutation({
    mutationFn: (id) => api.delete(`/rewards/${id}`),
    onSuccess: () => { toast.success('Reward moved to the Archive.'); qc.invalidateQueries({ queryKey: ['rewards'] }); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not remove the reward.'),
  });
  const rewards = listQ.data || [];

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-bold text-fg">Reward catalog</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">What members can redeem with their points. Redeeming spends points but never lowers a member’s yearly total or recognition level.</p>
        </div>
        <div className="flex flex-wrap gap-2"><ArchiveLink tab="rewards" /><Button onClick={() => setEditing({})}><Plus className="h-4 w-4" /> Add reward</Button></div>
      </div>

      {listQ.isLoading ? <div className="flex justify-center py-12"><Spinner className="h-7 w-7 text-primary" /></div>
        : rewards.length === 0 ? <EmptyState icon={Gift} title="No rewards yet" description="Add the first reward members can redeem." />
        : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {rewards.map((r) => (
              <li key={r._id} className="flex flex-col rounded-3xl border border-border bg-surface p-5 shadow-card">
                <div className="flex items-start justify-between gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gold text-gold-fg"><Gift aria-hidden="true" className="h-5 w-5" /></span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-sm font-bold tabular-nums text-primary"><Star aria-hidden="true" className="h-3.5 w-3.5" />{r.pointsRequired} pts</span>
                </div>
                <p className="mt-4 font-display text-lg font-bold leading-snug text-fg">{r.title}</p>
                {r.description && <p className="mt-1 text-sm text-muted">{r.description}</p>}
                <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-subtle"><Package aria-hidden="true" className="h-4 w-4" />{stockText(r.stock)}</p>
                <div className="mt-auto flex gap-2 pt-4">
                  <Button variant="outline" size="sm" className="h-10 flex-1" onClick={() => setEditing(r)}><Pencil className="h-4 w-4" /> Edit</Button>
                  <Button variant="subtle" size="sm" className="h-10 text-danger hover:bg-danger/10 hover:text-danger" loading={remove.isPending && remove.variables === r._id}
                    onClick={async () => { if (await confirm({ title: `Remove “${r.title}”?`, message: 'It moves to the Archive and members can no longer redeem it. Requests already made stay on record. You can restore it from the Archive.', confirmLabel: 'Move to Archive', danger: true })) remove.mutate(r._id); }}>
                    <Trash2 className="h-4 w-4" /> Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

      {editing && <RewardForm initial={editing._id ? editing : null} onClose={() => setEditing(null)} />}
    </section>
  );
}
