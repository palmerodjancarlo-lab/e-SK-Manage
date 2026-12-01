// Donations to the SK, cash or in kind (audit F-07). The Treasurer or Chairperson records one with its
// proof; the Chairperson accepts it (with the SK Resolution or how it was accepted) or declines it with
// a reason; the donor's acknowledgement is recorded. An accepted cash donation becomes a fund received,
// verified in Funds & Expenses. Nothing is deleted.
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { HandHeart, Plus, Paperclip, Check, X, FileCheck2, Package } from 'lucide-react';
import api from '../../lib/api';
import { peso, cn, localDateInput } from '../../lib/utils';
import { useAuth } from '../../context/auth-store';
import { useConfirm } from '../../context/confirm-store';
import { isHead, ROLES } from '../../lib/roles';
import { uploadProof } from '../../lib/scanDocument';
import { FILE_RULES, fileRuleText, fileProblem } from '../../lib/fileRules';
import MoneyHistory from '../../components/finance/MoneyHistory';
import { PageHeader, Badge, Button, Input, Select, Textarea, Modal, Spinner, EmptyState, Table, THead, TBody, TR, TH, TD, SortableTH, TablePagination } from '../../components/ui';
import TableTools from '../../components/ui/TableTools';
import useTableData from '../../lib/useTableData';
import RecordStamp from '../../components/ui/RecordStamp';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');
const STATUS = { offered: ['warning', 'Waiting for the Chairperson'], accepted: ['success', 'Accepted'], declined: ['default', 'Declined'] };
const DONOR_TYPES = [['individual', 'Individual'], ['organization', 'Organization'], ['business', 'Business'], ['government', 'Government office'], ['other', 'Other']];
const valueOf = (d) => (d.kind === 'cash' ? d.amount : d.estimatedValue);
const ACCESSORS = { date: (d) => new Date(d.dateReceived), donor: (d) => d.donor.name, value: (d) => (d.kind === 'cash' ? d.amount : d.estimatedValue), status: (d) => d.status };
const whatOf = (d) => (d.kind === 'cash' ? 'Cash' : [d.quantity && `${d.quantity} ${d.unit || ''}`.trim(), d.description].filter(Boolean).join(' '));

export default function Donations() {
  const { user } = useAuth();
  const head = isHead(user?.role);
  const canRecord = head || user?.role === ROLES.TREASURER;
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState(null);
  const [openMode, setOpenMode] = useState(null); // a row's Accept / Acknowledge opens the donation on that step
  const openOn = (id, mode = null) => { setOpen(id); setOpenMode(mode); };
  const q = useQuery({ queryKey: ['donations'], queryFn: async () => (await api.get('/donations')).data.donations || [] });
  const list = useMemo(() => q.data || [], [q.data]);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['donations'] }); qc.invalidateQueries({ queryKey: ['fin-funds'] }); qc.invalidateQueries({ queryKey: ['fin-summary'] }); };
  const waiting = list.filter((d) => d.status === 'offered').length;
  const accepted = list.filter((d) => d.status === 'accepted');
  const totals = { cash: accepted.filter((d) => d.kind === 'cash').reduce((s, d) => s + d.amount, 0), kind: accepted.filter((d) => d.kind === 'in_kind').reduce((s, d) => s + d.estimatedValue, 0) };
  const current = open && list.find((d) => d._id === open);
  const [search, setSearch] = useState('');
  const [show, setShow] = useState('all');
  const shown = useMemo(() => list.filter((d) => (show === 'all' || d.status === show)
    && (!search.trim() || [d.donor.name, d.description, d.program?.title, d.restriction].filter(Boolean).join(' ').toLowerCase().includes(search.trim().toLowerCase()))), [list, search, show]);
  const table = useTableData(shown, { accessors: ACCESSORS, initialSort: { key: 'date', dir: 'desc' }, pageSize: 15 });

  return (
    <>
      <PageHeader title="Donations"
        actions={canRecord && <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Record donation</Button>} />
      {list.length > 0 && (
        <p className="mb-4 text-sm text-muted">
          Accepted: <span className="font-semibold text-fg">{peso(totals.cash)}</span> in cash and about <span className="font-semibold text-fg">{peso(totals.kind)}</span> in kind.
          {waiting > 0 && <> {waiting} waiting for the Chairperson.</>}
        </p>
      )}
      {q.isLoading ? <div className="flex justify-center py-16" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div>
        : !list.length ? <EmptyState icon={HandHeart} title="No donations recorded yet" description={canRecord ? 'Record one with its proof: the deposit slip, deed of donation, delivery receipt or a photo.' : 'Donations the SK receives appear here.'} />
        : (
          <>
          <TableTools q={search} onQ={setSearch} placeholder="Search donor, item or program…" count={`${shown.length} of ${list.length}`}
            filter={{ label: 'Show donations', value: show, onChange: setShow, options: [['all', 'All donations'], ['offered', 'Waiting for the Chairperson'], ['accepted', 'Accepted'], ['declined', 'Declined']] }} />
          <Table label="Donations" stack footer={<TablePagination page={table.page} pageCount={table.pageCount} total={table.total} pageSize={table.pageSize} onPage={table.setPage} noun="donations" />}>
            <THead><TR>
              <SortableTH sortKey="date" sort={table.sort} onSort={table.toggleSort}>Date</SortableTH>
              <SortableTH sortKey="donor" sort={table.sort} onSort={table.toggleSort}>Donor</SortableTH>
              <TH>What</TH>
              <SortableTH sortKey="value" sort={table.sort} onSort={table.toggleSort} className="text-right">Value</SortableTH>
              <SortableTH sortKey="status" sort={table.sort} onSort={table.toggleSort}>Status</SortableTH>
              {(head || canRecord) && <TH className="text-right"><span className="sr-only">Actions</span></TH>}
            </TR></THead>
            <TBody>
              {table.pageRows.map((d) => (
                <TR key={d._id}>
                  <TD label="Date" className="whitespace-nowrap">{fmt(d.dateReceived)}</TD>
                  <TD label="Donor">
                    <button type="button" className="text-right font-semibold text-fg hover:text-primary hover:underline sm:text-left" onClick={() => openOn(d._id)}>{d.donor.name}</button>
                    {d.program?.title && <span className="block text-xs text-muted">For {d.program.title}</span>}
                  </TD>
                  <TD label="What"><span className="inline-flex items-center gap-1.5">{d.kind === 'in_kind' && <Package aria-hidden="true" className="h-3.5 w-3.5 text-muted" />}{whatOf(d)}</span></TD>
                  <TD label="Value" className="text-right font-semibold tabular-nums">{d.kind === 'in_kind' && 'about '}{peso(valueOf(d))}</TD>
                  <TD label="Status">
                    <div className="flex flex-wrap justify-end gap-1 sm:justify-start">
                      <Badge variant={STATUS[d.status][0]}>{STATUS[d.status][1]}</Badge>
                      {d.status === 'accepted' && !d.acknowledgement?.date && <Badge variant="warning">Not yet acknowledged</Badge>}
                    </div>
                  </TD>
                  {(head || canRecord) && (
                    <TD className="text-right">
                      {head && d.status === 'offered' ? (
                        <Button size="sm" onClick={() => openOn(d._id, 'accept')}><Check className="h-4 w-4" /> Accept</Button>
                      ) : canRecord && d.status === 'accepted' && !d.acknowledgement?.date ? (
                        <Button size="sm" variant="outline" onClick={() => openOn(d._id, 'ack')}><FileCheck2 className="h-4 w-4" /> Acknowledge</Button>
                      ) : null}
                    </TD>
                  )}
                </TR>
              ))}
            </TBody>
          </Table>
          </>
        )}
      {adding && <DonationForm onClose={() => setAdding(false)} onDone={() => { setAdding(false); refresh(); }} />}
      {current && <DonationDetail key={`${current._id}-${openMode || ''}`} d={current} head={head} canRecord={canRecord} initialMode={openMode} onClose={() => openOn(null)} onChanged={refresh} />}
    </>
  );
}

function DonationForm({ onClose, onDone }) {
  const confirm = useConfirm();
  const progQ = useQuery({ queryKey: ['budget', 'overview'], queryFn: async () => (await api.get('/budget/overview')).data.programs || [] });
  const [f, setF] = useState({ kind: 'cash', donorName: '', donorType: 'individual', contact: '', showDonorName: false, amount: '', description: '', quantity: '', unit: '', estimatedValue: '', dateReceived: localDateInput(), program: '', restriction: '', custodian: '', proof: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const m = useMutation({
    mutationFn: () => api.post('/donations', {
      kind: f.kind, donor: { name: f.donorName, type: f.donorType, contact: f.contact }, showDonorName: f.showDonorName,
      amount: Number(f.amount), description: f.description, quantity: Number(f.quantity) || null, unit: f.unit, estimatedValue: Number(f.estimatedValue),
      dateReceived: f.dateReceived, program: f.program || null, restriction: f.restriction, custodian: f.custodian, proof: f.proof,
    }),
    onSuccess: (r) => { toast.success(r.data.message); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });
  const pick = async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    const bad = fileProblem(file, FILE_RULES.receipt); if (bad) { toast.error(bad); return; }
    setBusy(true);
    try { const url = await uploadProof(file); setF((x) => ({ ...x, proof: url })); toast.success('Proof attached.'); }
    catch (err) { toast.error(err.response?.data?.message || 'Upload failed.'); }
    finally { setBusy(false); }
  };
  const cash = f.kind === 'cash';
  const ready = f.donorName.trim() && f.proof && (cash ? Number(f.amount) > 0 : f.description.trim());
  const progName = (progQ.data || []).find((p) => p._id === f.program)?.title;
  const summary = () => [['Donor', f.donorName.trim()], ['Named publicly', f.showDonorName ? 'Yes' : 'No, shown as anonymous'], ['Date given', fmt(f.dateReceived)],
    ...(cash ? [['Amount', peso(Number(f.amount))]] : [['What', [f.quantity, f.unit, f.description.trim()].filter(Boolean).join(' ')], ['Estimated value', Number(f.estimatedValue) > 0 ? peso(Number(f.estimatedValue)) : ''], ['Kept by', f.custodian]]),
    ['For', progName || 'General use'], ['Condition', f.restriction.trim()]];
  return (
    <Modal open onClose={onClose} size="lg" title="Record a donation"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={m.isPending} disabled={!ready} onClick={async () => { if (await confirm({ title: 'Record this donation?', message: 'Check it against the receipt or deed of donation.', confirmLabel: 'Record donation', details: summary() })) m.mutate(); }}>Save</Button></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface2 p-1" role="group" aria-label="Kind of donation">
          {[['cash', 'Cash'], ['in_kind', 'In kind (items)']].map(([k, label]) => (
            <button key={k} type="button" aria-pressed={f.kind === k} onClick={() => setF((x) => ({ ...x, kind: k }))}
              className={cn('min-h-[36px] rounded-lg text-sm font-semibold', f.kind === k ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>{label}</button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Donor" value={f.donorName} onChange={set('donorName')} placeholder="Name of the person or group" />
          <Select label="Donor is" value={f.donorType} onChange={set('donorType')}>{DONOR_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
          <Input label="Contact (officials only)" value={f.contact} onChange={set('contact')} placeholder="Phone or email" />
          <Input label="Date given" type="date" max={localDateInput()} value={f.dateReceived} onChange={set('dateReceived')} />
        </div>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-surface2/50 p-3 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[rgb(var(--primary))]" checked={f.showDonorName} onChange={set('showDonorName')} />
          <span><span className="font-semibold text-fg">The donor agreed to be named publicly</span><span className="block text-xs text-muted">Otherwise members and reports see “anonymous donor”.</span></span>
        </label>
        {cash
          ? <Input label="Amount (₱)" type="number" min="0" step="0.01" inputMode="decimal" value={f.amount} onChange={set('amount')} />
          : (
            <div className="grid gap-4 sm:grid-cols-[1fr_6rem_6rem]">
              <Input label="What was given" value={f.description} onChange={set('description')} placeholder="e.g. Basketballs" />
              <Input label="Quantity" type="number" min="0" value={f.quantity} onChange={set('quantity')} />
              <Input label="Unit" value={f.unit} onChange={set('unit')} placeholder="pcs" />
              <Input label="Estimated value (₱)" type="number" min="0" step="0.01" value={f.estimatedValue} onChange={set('estimatedValue')} />
              <Input label="Kept by" value={f.custodian} onChange={set('custodian')} placeholder="e.g. SK Treasurer" />
            </div>
          )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="For a program (optional)" value={f.program} onChange={set('program')}
            hint={f.kind === 'cash' ? 'Money donated goes to the SK’s savings. It isn’t spent right away: it can fund this program later, through a supplemental budget.' : undefined}>
            <option value="">General use</option>
            {(progQ.data || []).map((p) => <option key={p._id} value={p._id}>{p.title}</option>)}
          </Select>
          <Input label="Condition set by the donor (optional)" value={f.restriction} onChange={set('restriction')} placeholder="e.g. For prizes only" />
        </div>
        <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-border px-3 py-3 text-sm text-muted hover:border-primary/50">
          <Paperclip aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
          <span className="min-w-0 flex-1"><span className="block">{busy ? 'Uploading…' : f.proof ? 'Proof attached. Choose another to replace it' : 'Attach the proof'}</span><span className="block text-xs text-subtle">Deposit slip, deed of donation, delivery receipt or a photo. {fileRuleText(FILE_RULES.receipt)}</span></span>
          <input type="file" accept={FILE_RULES.receipt.accept} className="sr-only" aria-label="Attach the proof" onChange={pick} />
        </label>
      </div>
    </Modal>
  );
}

function DonationDetail({ d, head, canRecord, initialMode = null, onClose, onChanged }) {
  const [mode, setMode] = useState(initialMode); // 'accept' | 'decline' | 'ack' | 'use'
  const [text, setText] = useState('');
  const [date, setDate] = useState(localDateInput());
  const [use, setUse] = useState({ custodian: d.custodian || '', usedFor: d.usedFor || '' });
  const act = useMutation({
    mutationFn: () => ({
      accept: () => api.put(`/donations/${d._id}/accept`, { reference: text }),
      decline: () => api.put(`/donations/${d._id}/decline`, { reason: text }),
      ack: () => api.put(`/donations/${d._id}/acknowledge`, { reference: text, date }),
      use: () => api.put(`/donations/${d._id}/use`, use),
    }[mode])(),
    onSuccess: (r) => { toast.success(r.data.message); setMode(null); setText(''); onChanged(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });
  const who = (u) => (u?.firstName ? `${u.firstName} ${u.lastName}` : '');
  return (
    <Modal open onClose={onClose} size="md" title={d.donor.name} description={`${d.kind === 'cash' ? 'Cash' : 'In kind'} · ${fmt(d.dateReceived)}`}
      footer={<Button variant="outline" onClick={onClose}>Close</Button>}>
      <div className="space-y-4 text-sm">
        <dl className="grid grid-cols-2 gap-3">
          <div><dt className="text-xs text-subtle">What</dt><dd className="font-medium text-fg">{whatOf(d)}</dd></div>
          <div><dt className="text-xs text-subtle">{d.kind === 'cash' ? 'Amount' : 'Estimated value'}</dt><dd className="font-semibold tabular-nums text-fg">{peso(valueOf(d))}</dd></div>
          <div><dt className="text-xs text-subtle">Status</dt><dd><Badge variant={STATUS[d.status][0]}>{STATUS[d.status][1]}</Badge></dd></div>
          <div><dt className="text-xs text-subtle">Named publicly</dt><dd className="text-fg">{d.showDonorName ? 'Yes' : 'No (anonymous donor)'}</dd></div>
          {d.donor.contact && <div><dt className="text-xs text-subtle">Contact</dt><dd className="text-fg">{d.donor.contact}</dd></div>}
          {d.program?.title && <div><dt className="text-xs text-subtle">For</dt><dd className="text-fg">{d.program.title}</dd></div>}
          {d.restriction && <div className="col-span-2"><dt className="text-xs text-subtle">Condition</dt><dd className="text-fg">{d.restriction}</dd></div>}
          {d.status === 'accepted' && <div className="col-span-2"><dt className="text-xs text-subtle">Accepted</dt><dd className="text-fg">{d.acceptance?.reference} · {fmt(d.acceptance?.at)}{who(d.acceptance?.by) && ` · ${who(d.acceptance.by)}`}</dd></div>}
          {d.status === 'declined' && <div className="col-span-2"><dt className="text-xs text-subtle">Declined because</dt><dd className="text-fg">{d.declineReason}</dd></div>}
          {d.acknowledgement?.date && <div className="col-span-2"><dt className="text-xs text-subtle">Acknowledged</dt><dd className="text-fg">{d.acknowledgement.reference} · {fmt(d.acknowledgement.date)}</dd></div>}
          {d.kind === 'in_kind' && d.status === 'accepted' && <div className="col-span-2"><dt className="text-xs text-subtle">Kept by · used for</dt><dd className="text-fg">{d.custodian || '—'} · {d.usedFor || '—'}</dd></div>}
          {d.fund && <div className="col-span-2"><dt className="text-xs text-subtle">In Funds &amp; Expenses</dt><dd className="text-fg">{d.fund.needsVerification ? 'Recorded as received; waiting for verification' : 'Recorded as received and verified'}</dd></div>}
        </dl>
        <RecordStamp record={d} />
        {d.proof && <a href={d.proof} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"><Paperclip className="h-4 w-4" /> View proof</a>}

        {!mode && (
          <div className="flex flex-wrap gap-2">
            {head && d.status === 'offered' && <><Button size="sm" onClick={() => setMode('accept')}><Check className="h-4 w-4" /> Accept</Button><Button size="sm" variant="outline" onClick={() => setMode('decline')}><X className="h-4 w-4" /> Decline</Button></>}
            {canRecord && d.status === 'accepted' && !d.acknowledgement?.date && <Button size="sm" variant="outline" onClick={() => setMode('ack')}><FileCheck2 className="h-4 w-4" /> Record acknowledgement</Button>}
            {canRecord && d.status === 'accepted' && d.kind === 'in_kind' && <Button size="sm" variant="ghost" onClick={() => setMode('use')}>Kept by / used for</Button>}
          </div>
        )}
        {(mode === 'accept' || mode === 'decline' || mode === 'ack') && (
          <div className="space-y-3 rounded-xl border border-border p-3">
            {mode === 'ack'
              ? <div className="grid gap-3 sm:grid-cols-2"><Input label="Acknowledgement receipt / letter No." value={text} onChange={(e) => setText(e.target.value)} /><Input label="Date given to the donor" type="date" max={localDateInput()} value={date} onChange={(e) => setDate(e.target.value)} /></div>
              : <Textarea label={mode === 'accept' ? 'How it was accepted' : 'Why it is declined'} rows={2} value={text} onChange={(e) => setText(e.target.value)}
                  placeholder={mode === 'accept' ? 'e.g. SK Resolution No. 12, s. 2026' : 'e.g. The donor asked for advertising in exchange'} />}
            {mode === 'accept' && d.kind === 'cash' && <p className="text-xs text-muted">The money is then recorded as received in Funds &amp; Expenses, where the other person verifies it.</p>}
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => { setMode(null); setText(''); }}>Cancel</Button>
              <Button size="sm" variant={mode === 'decline' ? 'danger' : 'primary'} loading={act.isPending} disabled={text.trim().length < (mode === 'ack' ? 1 : mode === 'accept' ? 3 : 5)} onClick={() => act.mutate()}>
                {mode === 'accept' ? 'Accept' : mode === 'decline' ? 'Decline' : 'Save'}
              </Button>
            </div>
          </div>
        )}
        {mode === 'use' && (
          <div className="space-y-3 rounded-xl border border-border p-3">
            <Input label="Kept by" value={use.custodian} onChange={(e) => setUse((u) => ({ ...u, custodian: e.target.value }))} />
            <Textarea label="Used for" rows={2} value={use.usedFor} onChange={(e) => setUse((u) => ({ ...u, usedFor: e.target.value }))} />
            <div className="flex justify-end gap-2"><Button size="sm" variant="ghost" onClick={() => setMode(null)}>Cancel</Button><Button size="sm" loading={act.isPending} onClick={() => act.mutate()}>Save</Button></div>
          </div>
        )}
        <MoneyHistory history={d.statusHistory} />
      </div>
    </Modal>
  );
}
