// The SK's lists (sitios, categories, beneficiary groups, types): add, rename, hide or show, put in
// order, and remove an item no record uses. A rename carries over to the records that have it; a
// hidden item disappears from the forms while old records keep it. Items the system relies on are
// locked. Every change is in the Audit Logs.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Plus, Check, Lock, Eye, EyeOff, Trash2, ArrowUp, ArrowDown } from 'lucide-react';
import api from '../../lib/api';
import { cn } from '../../lib/utils';
import { Button, Input, IconButton, Spinner, Badge } from '../ui';
import { useConfirm } from '../../context/confirm-store';

export default function ListsManager() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['maintenance-lists'], queryFn: async () => (await api.get('/maintenance/lists')).data.lists });
  const [pick, setPick] = useState('');
  const lists = q.data || [];
  const list = lists.find((l) => l.key === pick) || lists[0];
  const refresh = () => { qc.invalidateQueries({ queryKey: ['maintenance-lists'] }); qc.invalidateQueries({ queryKey: ['lists'] }); qc.invalidateQueries({ queryKey: ['budget-reference'] }); };

  if (q.isLoading) return <div className="flex justify-center py-10" role="status"><Spinner className="h-6 w-6 text-primary" /><span className="sr-only">Loading the lists…</span></div>;
  if (q.isError || !list) return <p className="text-sm text-danger">The lists could not be loaded. Try again.</p>;
  return (
    <div className="grid gap-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <nav aria-label="Lists" className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
        {lists.map((l) => {
          const on = l.key === list.key;
          return (
            <button key={l.key} type="button" aria-pressed={on} onClick={() => setPick(l.key)}
              className={cn('flex min-h-[44px] shrink-0 items-center justify-between gap-3 rounded-lg px-3 text-left text-sm font-semibold transition-colors', on ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-surface2 hover:text-fg')}>
              <span className="whitespace-nowrap">{l.label}</span>
              <span className="rounded bg-surface2 px-1.5 text-xs tabular-nums text-muted">{l.items.filter((i) => i.active).length}</span>
            </button>
          );
        })}
      </nav>
      <ListEditor key={list.key} list={list} onChanged={refresh} />
    </div>
  );
}

function ListEditor({ list, onChanged }) {
  const confirm = useConfirm();
  const [name, setName] = useState('');
  const err = (e) => toast.error(e.response?.data?.message || 'Could not save.');
  const done = (r) => { toast.success(r.data.message || 'Saved.'); onChanged(); };
  const addM = useMutation({ mutationFn: () => api.post(`/maintenance/lists/${list.key}`, { name: name.trim() }), onSuccess: (r) => { setName(''); done(r); }, onError: err });
  const editM = useMutation({ mutationFn: ({ id, ...body }) => api.put(`/maintenance/lists/${list.key}/${id}`, body), onSuccess: done, onError: err });
  const delM = useMutation({ mutationFn: (id) => api.delete(`/maintenance/lists/${list.key}/${id}`), onSuccess: done, onError: err });
  const orderM = useMutation({ mutationFn: (ids) => api.put(`/maintenance/lists/${list.key}/order`, { ids }), onSuccess: () => onChanged(), onError: err });
  const move = (i, by) => {
    const ids = list.items.map((x) => x._id);
    const j = i + by;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    orderM.mutate(ids);
  };

  return (
    <section aria-labelledby="list-title" className="min-w-0 space-y-4">
      <div>
        <h3 id="list-title" className="font-display text-lg font-bold text-fg">{list.label}</h3>
        <p className="text-sm text-muted">{list.help}</p>
      </div>
      <form className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); if (name.trim().length >= 2 && !addM.isPending) addM.mutate(); }}>
        <Input label={`Add to ${list.label.toLowerCase()}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        <Button type="submit" loading={addM.isPending} disabled={name.trim().length < 2}><Plus className="h-4 w-4" /> Add</Button>
      </form>
      <ul className="divide-y divide-border rounded-xl border border-border">
        {list.items.map((it, i) => (
          <ItemRow key={`${it._id}-${it.name}`} it={it} first={i === 0} last={i === list.items.length - 1} busy={editM.isPending || orderM.isPending || delM.isPending}
            onRename={(n) => editM.mutate({ id: it._id, name: n })}
            onToggle={() => editM.mutate({ id: it._id, active: !it.active })}
            onUp={() => move(i, -1)} onDown={() => move(i, 1)}
            onRemove={async () => { if (await confirm({ title: `Remove “${it.name}”?`, message: 'No record uses it, so it is removed from the list for good.', confirmLabel: 'Remove', danger: true })) delM.mutate(it._id); }} />
        ))}
      </ul>
      <p className="text-xs text-subtle">Renaming changes the name on every record that has it. Hiding keeps it on old records but takes it out of the forms. Only an item no record uses can be removed. Every change is kept in the Audit Logs.</p>
    </section>
  );
}

function ItemRow({ it, first, last, busy, onRename, onToggle, onUp, onDown, onRemove }) {
  const [name, setName] = useState(it.name);
  const changed = name.trim() !== it.name && name.trim().length >= 2;
  return (
    <li className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5', !it.active && 'bg-surface2/40')}>
      <div className="flex min-w-0 flex-1 basis-56 items-center gap-2">
        {it.locked
          ? <span className="flex min-h-[40px] min-w-0 items-center gap-2 text-sm font-medium text-fg"><Lock aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-subtle" />{it.name}</span>
          : <input aria-label={`Name of ${it.name}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={80}
              className={cn('min-h-[40px] w-full min-w-0 rounded-lg border border-transparent bg-transparent px-2 text-sm font-medium text-fg hover:border-border focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30', !it.active && 'text-muted')} />}
        {changed && <IconButton icon={Check} label={`Save the new name of ${it.name}`} disabled={busy} onClick={() => onRename(name.trim())} />}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {it.locked && <Badge variant="default" title="The system itself uses it, so it can’t be renamed, hidden or removed">Used by the system</Badge>}
        {!it.active && <Badge variant="warning">Hidden</Badge>}
        <span className="text-xs tabular-nums text-subtle">{it.used ? `${it.used} record${it.used === 1 ? '' : 's'}` : 'Not used'}</span>
      </div>
      <div className="flex items-center">
        <IconButton icon={ArrowUp} label={`Move ${it.name} up`} disabled={first || busy} onClick={onUp} />
        <IconButton icon={ArrowDown} label={`Move ${it.name} down`} disabled={last || busy} onClick={onDown} />
        {!it.locked && <IconButton icon={it.active ? EyeOff : Eye} label={it.active ? `Hide ${it.name} from the forms` : `Show ${it.name} in the forms again`} disabled={busy} onClick={onToggle} />}
        {!it.locked && !it.used && <IconButton icon={Trash2} tone="danger" label={`Remove ${it.name}`} disabled={busy} onClick={onRemove} />}
      </div>
    </li>
  );
}
