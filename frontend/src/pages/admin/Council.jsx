// pages/admin/Council.jsx — SK officials' terms and the record of past councils (the ISO
// evaluators: the year of each official's term, their status after it, and previous officials).
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Landmark, History, Plus, Pencil, Trash2, Save, ArrowRightLeft, UserPlus, X } from 'lucide-react';
import api from '../../lib/api';
import { roleLabel, SK_ROLES } from '../../lib/roles';
import { useConfirm } from '../../context/confirm-store';
import { Badge, Button, Card, CardContent, EmptyState, Input, Modal, PageHeader, Spinner, Textarea } from '../../components/ui';
import SearchSelect from '../../components/ui/SearchSelect';

const NOW = new Date().getFullYear();
const ORDER = ['sk_chairperson', 'admin', 'sk_secretary', 'sk_treasurer', 'sk_kagawad'];
const termStatus = (o) => (o.termEnd && o.termEnd < NOW ? 'ended' : o.termStart ? 'serving' : 'unset');

function TermRow({ o, onSaved }) {
  const [start, setStart] = useState(o.termStart || '');
  const [end, setEnd] = useState(o.termEnd || '');
  const m = useMutation({
    mutationFn: () => api.put(`/council/officials/${o._id}/term`, { termStart: Number(start), termEnd: Number(end) }),
    onSuccess: (r) => { toast.success(r.data.message); onSaved(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });
  const st = termStatus(o);
  const dirty = String(start) !== String(o.termStart || '') || String(end) !== String(o.termEnd || '');
  return (
    <li className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-fg">{o.firstName} {o.lastName}</p>
        <p className="text-xs text-muted">{roleLabel(o.role)}{o.position ? ` · ${o.position}` : ''}</p>
      </div>
      {st === 'ended' && <Badge variant="warning">Term ended {o.termEnd}</Badge>}
      {st === 'serving' && <Badge variant="success">Serving</Badge>}
      {st === 'unset' && <Badge>No term set</Badge>}
      <div className="flex items-end gap-2">
        <Input aria-label={`${o.firstName}'s first year`} type="number" min="1990" max="2100" value={start} onChange={(e) => setStart(e.target.value)} placeholder="From" className="w-24" />
        <span className="pb-2.5 text-muted">–</span>
        <Input aria-label={`${o.firstName}'s last year`} type="number" min="1990" max="2100" value={end} onChange={(e) => setEnd(e.target.value)} placeholder="To" className="w-24" />
        <Button size="sm" variant="outline" disabled={!dirty || !start || !end} loading={m.isPending} onClick={() => m.mutate()}>Save</Button>
      </div>
    </li>
  );
}

function TermForm({ term, onClose, onDone }) {
  const [form, setForm] = useState({
    startYear: term?.startYear || '', endYear: term?.endYear || '', notes: term?.notes || '',
    officials: term?.officials?.length ? term.officials : [{ name: '', position: 'SK Chairperson' }],
  });
  const setOff = (i, k, v) => setForm((f) => ({ ...f, officials: f.officials.map((o, j) => (j === i ? { ...o, [k]: v } : o)) }));
  const m = useMutation({
    mutationFn: () => (term ? api.put(`/council/terms/${term._id}`, form) : api.post('/council/terms', form)),
    onSuccess: (r) => { toast.success(r.data.message); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });
  return (
    <Modal open onClose={onClose} size="lg" title={term ? 'Edit past officials' : 'Record past SK officials'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}>Save</Button></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Input label="Term starts (year)" type="number" value={form.startYear} onChange={(e) => setForm((f) => ({ ...f, startYear: e.target.value }))} placeholder="e.g. 2018" />
          <Input label="Term ends (year)" type="number" value={form.endYear} onChange={(e) => setForm((f) => ({ ...f, endYear: e.target.value }))} placeholder="e.g. 2023" />
        </div>
        <fieldset>
          <legend className="label">Officials</legend>
          <div className="space-y-2">
            {form.officials.map((o, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_40px] gap-2">
                <Input aria-label="Name" value={o.name} onChange={(e) => setOff(i, 'name', e.target.value)} placeholder="Full name" />
                <Input aria-label="Position" value={o.position} onChange={(e) => setOff(i, 'position', e.target.value)} placeholder="Position" list="council-positions" />
                <Button variant="ghost" size="sm" aria-label="Remove" onClick={() => setForm((f) => ({ ...f, officials: f.officials.filter((_, j) => j !== i) }))}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            <datalist id="council-positions">{['SK Chairperson', 'SK Secretary', 'SK Treasurer', 'SK Member'].map((p) => <option key={p} value={p} />)}</datalist>
          </div>
          <Button variant="ghost" size="sm" className="mt-2" onClick={() => setForm((f) => ({ ...f, officials: [...f.officials, { name: '', position: 'SK Member' }] }))}><Plus className="h-4 w-4" /> Add an official</Button>
        </fieldset>
        <Textarea label="Notes (optional)" rows={2} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
      </div>
    </Modal>
  );
}

// ── Handover: the incoming council and the turnover ─────────────────────────────────────────
const SEATS = [
  { role: 'sk_chairperson', label: 'SK Chairperson', kind: 'Elected' },
  { role: 'sk_secretary', label: 'SK Secretary', kind: 'Appointed' },
  { role: 'sk_treasurer', label: 'SK Treasurer', kind: 'Appointed' },
];
const MAX_MEMBERS = 7;

// People who can take a position: active accounts, residency verified for KK members, never the technical account
const candidatesOf = (users) => (users || [])
  .filter((u) => u.isActive !== false && u.role !== 'system_admin' && (u.role !== 'kabataan' || u.idVerified))
  .map((u) => ({ value: u._id, label: `${u.firstName} ${u.lastName}${u.role !== 'kabataan' ? ` · ${roleLabel(u.role)}` : ''}` }))
  .sort((a, b) => a.label.localeCompare(b.label));

function IncomingForm({ term, onClose, onDone }) {
  const usersQ = useQuery({ queryKey: ['admin-users'], queryFn: async () => (await api.get('/admin/users')).data.users });
  const pick = (role) => term?.officials?.find((o) => o.role === role)?.user || '';
  const [years, setYears] = useState({ startYear: term?.startYear || NOW, endYear: term?.endYear || NOW + 3 });
  const [seat, setSeat] = useState({ sk_chairperson: pick('sk_chairperson'), sk_secretary: pick('sk_secretary'), sk_treasurer: pick('sk_treasurer') });
  const [members, setMembers] = useState(term?.officials?.filter((o) => o.role === 'sk_kagawad').map((o) => o.user) || []);
  const all = candidatesOf(usersQ.data);
  const nameOf = (id) => all.find((c) => c.value === id)?.label || 'Account not available';
  const taken = new Set([...Object.values(seat), ...members].filter(Boolean));
  const free = (keep) => all.filter((c) => c.value === keep || !taken.has(c.value));

  const m = useMutation({
    mutationFn: () => api.put('/council/terms/incoming', {
      startYear: Number(years.startYear), endYear: Number(years.endYear),
      officials: [...Object.entries(seat).filter(([, u]) => u).map(([role, user]) => ({ role, user })), ...members.map((user) => ({ role: 'sk_kagawad', user }))],
    }),
    onSuccess: (r) => { toast.success(r.data.message); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });

  return (
    <Modal open onClose={onClose} size="lg" title={term ? 'Edit the incoming council' : 'Record the incoming council'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={m.isPending} disabled={!seat.sk_chairperson} onClick={() => m.mutate()}>Save incoming council</Button></>}>
      {usersQ.isLoading ? <div className="grid place-items-center py-10"><Spinner /></div> : (
        <div className="space-y-5">
          <p className="text-sm text-muted">Choose from existing accounts. A KK member needs a verified residency first; someone without an account can be added from <span className="font-medium text-fg">Add SK Officer</span>. Nothing changes until the turnover.</p>
          <div className="grid grid-cols-2 gap-4">
            <Input label="Term starts (year)" type="number" value={years.startYear} onChange={(e) => setYears((y) => ({ ...y, startYear: e.target.value }))} />
            <Input label="Term ends (year)" type="number" value={years.endYear} onChange={(e) => setYears((y) => ({ ...y, endYear: e.target.value }))} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {SEATS.map((s) => (
              <SearchSelect key={s.role} label={s.label} hint={s.kind} value={seat[s.role]} options={free(seat[s.role])}
                emptyLabel={s.role === 'sk_chairperson' ? 'Choose…' : 'Not yet appointed'} onChange={(v) => setSeat((x) => ({ ...x, [s.role]: v }))} />
            ))}
          </div>
          <div>
            <p className="label">SK Members (elected, up to {MAX_MEMBERS})</p>
            {members.length > 0 && (
              <ul className="mb-2 divide-y divide-border rounded-xl border border-border">
                {members.map((id) => (
                  <li key={id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                    <span className="text-fg">{nameOf(id)}</span>
                    <Button size="sm" variant="ghost" aria-label={`Remove ${nameOf(id)}`} onClick={() => setMembers((l) => l.filter((x) => x !== id))}><X className="h-4 w-4" /></Button>
                  </li>
                ))}
              </ul>
            )}
            {members.length < MAX_MEMBERS && (
              <SearchSelect key={members.length} value="" options={free('')} emptyLabel="Add an SK Member…" onChange={(v) => v && setMembers((l) => [...l, v])} />
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

function TurnoverForm({ term, outgoing, onClose, onDone }) {
  const [done, setDone] = useState(false);
  const [notes, setNotes] = useState('');
  const incomingIds = new Set(term.officials.map((o) => String(o.user)));
  const leaving = outgoing.filter((o) => !incomingIds.has(String(o._id)));
  const m = useMutation({
    mutationFn: () => api.post(`/council/terms/${term._id}/turnover`, { inventoryDone: done, notes }),
    onSuccess: (r) => { toast.success(r.data.message, { duration: 6000 }); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not complete the turnover.'),
  });
  return (
    <Modal open onClose={onClose} size="lg" title={`Turnover to the ${term.startYear}–${term.endYear} council`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!done} loading={m.isPending} onClick={() => m.mutate()}><ArrowRightLeft className="h-4 w-4" /> Complete the turnover</Button></>}>
      <div className="space-y-4 text-sm">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="font-semibold text-fg">Taking office</p>
            <ul className="mt-1 space-y-1">{term.officials.map((o) => <li key={String(o.user)} className="flex justify-between gap-3"><span className="text-fg">{o.name}</span><span className="text-muted">{o.position}</span></li>)}</ul>
          </div>
          <div>
            <p className="font-semibold text-fg">Leaving office</p>
            {leaving.length ? <ul className="mt-1 space-y-1">{leaving.map((o) => <li key={o._id} className="flex justify-between gap-3"><span className="text-fg">{o.firstName} {o.lastName}</span><span className="text-muted">{roleLabel(o.role)}</span></li>)}</ul>
              : <p className="mt-1 text-muted">No one.</p>}
          </div>
        </div>
        <p className="text-muted">Those leaving office become KK members and sign in to the member portal. Everything they recorded (funds, expenses, reports, programs, minutes) stays, with their names on it. The current council is kept under Past SK officials.</p>
        <label className="flex items-start gap-3 rounded-xl border border-border bg-surface2/50 p-3">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[rgb(var(--primary))]" checked={done} onChange={(e) => setDone(e.target.checked)} />
          <span><span className="font-semibold text-fg">The inventory is done.</span> <span className="text-muted">The outgoing officials turned over the properties, financial records, documents and money accountabilities of the SK (JMC No. 1, s. 2025, §6.0).</span></span>
        </label>
        <Textarea label="Notes (optional)" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Turnover meeting at the barangay hall, 30 November" />
      </div>
    </Modal>
  );
}

export default function AdminCouncil() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(null); // { term } | { term: null }
  const [incomingEdit, setIncomingEdit] = useState(null); // { term } | { term: null }
  const [turning, setTurning] = useState(false);
  const [save, setSave] = useState({ startYear: '', endYear: '' });
  const officialsQ = useQuery({ queryKey: ['members-roster', 'officials'], queryFn: async () => (await api.get('/auth/members')).data.users || [] });
  const termsQ = useQuery({ queryKey: ['council-terms'], queryFn: async () => (await api.get('/council/terms')).data.terms || [] });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['members-roster'] }); qc.invalidateQueries({ queryKey: ['council-terms'] }); };

  const officials = (officialsQ.data || []).filter((u) => SK_ROLES.includes(u.role) && u.isActive !== false)
    .sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role) || a.lastName.localeCompare(b.lastName));
  const saveM = useMutation({
    mutationFn: () => api.post('/council/terms/current', { startYear: Number(save.startYear), endYear: Number(save.endYear) }),
    onSuccess: (r) => { toast.success(r.data.message); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });
  const terms = termsQ.data || [];
  const incoming = terms.find((t) => t.status === 'incoming');
  const inOffice = terms.find((t) => t.status === 'active');
  const history = terms.filter((t) => t.status !== 'incoming');
  // records made by the handover are history: kept as they are
  const fixed = (t) => t.status === 'active' || Boolean(t.turnover?.at) || t.officials.some((o) => o.user);
  const delM = useMutation({
    mutationFn: (id) => api.delete(`/council/terms/${id}`),
    onSuccess: (r) => { toast.success(r.data.message); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not remove.'),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="SK Officials & Terms" />

      <Card>
        <CardContent>
          <h2 className="flex items-center gap-2 font-bold text-fg"><Landmark className="h-4 w-4 text-primary" /> Current officials</h2>
          <p className="mt-0.5 text-sm text-muted">Set each official’s term. After the last year, they are marked “Term ended”.</p>
          {officialsQ.isLoading ? <div className="grid place-items-center py-10"><Spinner /></div>
            : !officials.length ? <EmptyState icon={Landmark} title="No officials yet" description="Add SK officers first." />
            : <ul className="mt-2 divide-y divide-border">{officials.map((o) => <TermRow key={`${o._id}-${o.termStart}-${o.termEnd}`} o={o} onSaved={refresh} />)}</ul>}
          {officials.length > 0 && !inOffice && !incoming && (
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-border bg-surface2/50 p-4 sm:flex-row sm:items-end">
              <div className="flex-1 text-sm">
                <p className="font-semibold text-fg">End of term: save this council to the record</p>
                <p className="text-muted">Keeps the names and positions of today’s officials under their term, before the new council takes over.</p>
              </div>
              <div className="flex items-end gap-2">
                <Input aria-label="First year" type="number" placeholder="From" className="w-24" value={save.startYear} onChange={(e) => setSave((s) => ({ ...s, startYear: e.target.value }))} />
                <span className="pb-2.5 text-muted">–</span>
                <Input aria-label="Last year" type="number" placeholder="To" className="w-24" value={save.endYear} onChange={(e) => setSave((s) => ({ ...s, endYear: e.target.value }))} />
                <Button disabled={!save.startYear || !save.endYear} loading={saveM.isPending} onClick={() => saveM.mutate()}><Save className="h-4 w-4" /> Save</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-bold text-fg"><ArrowRightLeft className="h-4 w-4 text-primary" /> New council</h2>
            {!incoming && <Button size="sm" variant="outline" onClick={() => setIncomingEdit({ term: null })}><UserPlus className="h-4 w-4" /> Record the incoming council</Button>}
          </div>
          {!incoming ? (
            <p className="mt-1 text-sm text-muted">After an SK election, record who won and who will be appointed. When they take office, do the turnover: positions change in one step and the outgoing council is kept in the record.</p>
          ) : (
            <div className="mt-3 rounded-xl border border-border p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-fg">{incoming.startYear}–{incoming.endYear} <Badge variant="info" className="ml-1 align-middle">Waiting for turnover</Badge></p>
                  <p className="text-xs text-muted">No one’s access changes until the turnover.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setIncomingEdit({ term: incoming })}><Pencil className="h-4 w-4" /> Edit</Button>
                  <Button size="sm" variant="ghost" onClick={async () => { if (await confirm({ title: 'Remove the incoming council?', message: 'Only this draft is removed. No one’s position changes.', confirmLabel: 'Remove', danger: true })) delM.mutate(incoming._id); }}><Trash2 className="h-4 w-4" /> Remove</Button>
                  <Button size="sm" onClick={() => setTurning(true)}><ArrowRightLeft className="h-4 w-4" /> Turnover…</Button>
                </div>
              </div>
              <ul className="mt-3 space-y-1 text-sm">
                {incoming.officials.map((o) => <li key={String(o.user)} className="flex justify-between gap-3"><span className="text-fg">{o.name}</span><span className="text-muted">{o.position} · {o.kind === 'appointed' ? 'appointed' : 'elected'}</span></li>)}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-bold text-fg"><History className="h-4 w-4 text-primary" /> Past SK officials</h2>
            <Button size="sm" variant="outline" onClick={() => setEditing({ term: null })}><Plus className="h-4 w-4" /> Record past officials</Button>
          </div>
          {termsQ.isLoading ? <div className="grid place-items-center py-10"><Spinner /></div>
            : !history.length ? <EmptyState icon={History} title="No past councils recorded" description="Save the current council at the end of its term, or record older councils by hand." />
            : (
              <ul className="mt-3 grid gap-3 md:grid-cols-2">
                {history.map((t) => (
                  <li key={t._id} className="rounded-xl border border-border p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold text-fg">{t.startYear}–{t.endYear} {t.status === 'active' && <Badge variant="success" className="ml-1 align-middle">In office</Badge>}</p>
                      {!fixed(t) && <div className="flex gap-1">
                        <Button size="sm" variant="ghost" aria-label={`Edit the ${t.startYear}–${t.endYear} council`} onClick={() => setEditing({ term: t })}><Pencil className="h-4 w-4" /></Button>
                        <Button size="sm" variant="ghost" aria-label={`Remove the ${t.startYear}–${t.endYear} council`} onClick={async () => { if (await confirm({ title: 'Remove this council record?', message: `The ${t.startYear}–${t.endYear} record will be removed. The Audit Logs keep its names.`, confirmLabel: 'Remove', danger: true })) delM.mutate(t._id); }}><Trash2 className="h-4 w-4" /></Button>
                      </div>}
                    </div>
                    <ul className="mt-2 space-y-1 text-sm">
                      {t.officials.map((o, i) => <li key={i} className="flex justify-between gap-3"><span className="text-fg">{o.name}</span><span className="text-muted">{o.position}</span></li>)}
                    </ul>
                    {t.turnover?.at && <p className="mt-2 text-xs text-muted">Took office {new Date(t.turnover.at).toLocaleDateString('en-PH', { dateStyle: 'medium' })}; inventory confirmed.</p>}
                    {t.notes && <p className="mt-2 text-xs text-muted">{t.notes}</p>}
                  </li>
                ))}
              </ul>
            )}
        </CardContent>
      </Card>
      {incomingEdit && <IncomingForm term={incomingEdit.term} onClose={() => setIncomingEdit(null)} onDone={() => { setIncomingEdit(null); refresh(); }} />}
      {turning && incoming && <TurnoverForm term={incoming} outgoing={officials} onClose={() => setTurning(false)} onDone={() => { setTurning(false); refresh(); qc.invalidateQueries({ queryKey: ['admin-users'] }); }} />}
      {editing && <TermForm term={editing.term} onClose={() => setEditing(null)} onDone={() => { setEditing(null); refresh(); }} />}
    </div>
  );
}
