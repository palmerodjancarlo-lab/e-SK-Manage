// Quarterly statements for KK members (audit F-27; JMC No. 1 s. 2025 §4.3.6.1–4.3.6.3): prepared from
// the records → reviewed by another official → certified by the SK Chairperson (frozen) → published,
// with where it was posted. Members see published statements only.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { FileSpreadsheet, Plus, RefreshCw } from 'lucide-react';
import api from '../../lib/api';
import StatementTable from './StatementTable';
import { Card, CardContent, Badge, Button, Input, Select, Textarea, Modal, Spinner } from '../ui';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const who = (u) => (u?.firstName ? `${u.firstName} ${u.lastName}` : '');
const STATUS = { draft: ['warning', 'Prepared, to review'], under_review: ['info', 'Reviewed, to certify'], certified: ['primary', 'Certified, to publish'], published: ['success', 'Published'], replaced: ['default', 'Replaced by a correction'], withdrawn: ['default', 'Set aside'] };

export default function StatementsPanel({ year, role, userId }) {
  const head = role === 'admin' || role === 'sk_chairperson';
  const canPrepare = head || role === 'sk_treasurer' || role === 'sk_secretary';
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['publications', year], queryFn: async () => (await api.get('/publications', { params: { year } })).data.publications || [] });
  const [quarter, setQuarter] = useState('1');
  const [reason, setReason] = useState('');
  const [openId, setOpenId] = useState(null);
  const list = q.data || [];
  const published = list.find((p) => p.quarter === Number(quarter) && p.status === 'published');
  const prep = useMutation({
    mutationFn: () => api.post('/publications', { fiscalYear: year, quarter: Number(quarter), correctionReason: reason }),
    onSuccess: (r) => { toast.success(r.data.message); setReason(''); qc.invalidateQueries({ queryKey: ['publications'] }); setOpenId(r.data.publication._id); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not prepare it.'),
  });
  const open = openId && list.find((p) => p._id === openId);
  return (
    <Card>
      <CardContent>
        <h2 className="flex items-center gap-2 font-bold text-fg"><FileSpreadsheet aria-hidden="true" className="h-5 w-5 text-primary" /> Quarterly statements for members</h2>
        <p className="text-sm text-muted">The Statement of Actual Receipts and Expenditures (Annex H), worked out from the records. Another official reviews it, the SK Chairperson certifies it, and members see it once it is published and posted (JMC No. 1, s. 2025 §4.3.6.2).</p>
        {canPrepare && (
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="sm:w-48"><Select label="Quarter" value={quarter} onChange={(e) => setQuarter(e.target.value)}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>Q{n} {year}</option>)}</Select></div>
            {published && <div className="flex-1"><Input label="Reason for the correction (shown to members)" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. A payment was recorded in the wrong quarter" /></div>}
            <Button variant="outline" loading={prep.isPending} onClick={() => prep.mutate()}><Plus className="h-4 w-4" /> {published ? 'Prepare a correction' : 'Prepare from the records'}</Button>
          </div>
        )}
        {q.isLoading ? <div className="flex justify-center py-6"><Spinner className="h-5 w-5 text-primary" /></div>
          : list.length > 0 && (
            <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
              {list.map((p) => (
                <li key={p._id}>
                  <button type="button" onClick={() => setOpenId(p._id)} className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-surface2/60">
                    <span className="text-sm font-semibold text-fg">Q{p.quarter} {p.fiscalYear}{p.correctionReason ? ' (correction)' : ''}<span className="block text-xs font-normal text-subtle">Prepared by {who(p.prepared?.by)} · {fmt(p.prepared?.at)}</span></span>
                    <Badge variant={STATUS[p.status][0]}>{STATUS[p.status][1]}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
      </CardContent>
      {open && <StatementDetail p={open} head={head} canPrepare={canPrepare} userId={userId} onClose={() => setOpenId(null)} />}
    </Card>
  );
}

function StatementDetail({ p, head, canPrepare, userId, onClose }) {
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const [places, setPlaces] = useState('SK public disclosure board; barangay hall; ');
  const [reason, setReason] = useState('');
  const act = useMutation({
    mutationFn: ([path, body]) => api.put(`/publications/${p._id}/${path}`, body),
    onSuccess: (r) => { toast.success(r.data.message); qc.invalidateQueries({ queryKey: ['publications'] }); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });
  const mine = String(p.prepared?.by?._id || p.prepared?.by) === String(userId);
  return (
    <Modal open onClose={onClose} size="xl" title={`Statement of actual receipts and expenditures, Q${p.quarter} ${p.fiscalYear}`}
      description={`Quarter ending ${p.statement.quarterEnding}`} footer={<Button variant="outline" onClick={onClose}>Close</Button>}>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2"><Badge variant={STATUS[p.status][0]}>{STATUS[p.status][1]}</Badge>{p.correctionReason && <span className="text-xs text-muted">Correction: {p.correctionReason}</span>}</div>
        <StatementTable s={p.statement} />
        <dl className="grid gap-2 text-xs sm:grid-cols-2">
          <div><dt className="text-subtle">Prepared</dt><dd className="text-fg">{who(p.prepared?.by)} · {fmt(p.prepared?.at)}</dd></div>
          {p.reviewed?.at && <div><dt className="text-subtle">Reviewed</dt><dd className="text-fg">{who(p.reviewed.by)} · {fmt(p.reviewed.at)}{p.reviewed.note ? ` · ${p.reviewed.note}` : ''}</dd></div>}
          {p.certified?.at && <div><dt className="text-subtle">Certified</dt><dd className="text-fg">{who(p.certified.by)} · {fmt(p.certified.at)}</dd></div>}
          {p.published?.at && <div><dt className="text-subtle">Published and posted</dt><dd className="text-fg">{fmt(p.published.at)} · {p.published.places}</dd></div>}
        </dl>

        {['draft', 'under_review'].includes(p.status) && canPrepare && (
          <Button size="sm" variant="ghost" loading={act.isPending} onClick={() => act.mutate(['refresh', {}])}><RefreshCw className="h-4 w-4" /> Work it out again from the records</Button>
        )}
        {p.status === 'draft' && canPrepare && (mine
          ? <p className="text-xs text-muted">You prepared it, so another official reviews it.</p>
          : (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="flex-1"><Input label="Review note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Checked against the cash book and the vouchers" /></div>
              <Button size="sm" loading={act.isPending} onClick={() => act.mutate(['review', { note }])}>Mark reviewed</Button>
            </div>
          ))}
        {p.status === 'under_review' && head && <Button size="sm" loading={act.isPending} onClick={() => act.mutate(['certify', {}])}>Certify (the figures are then frozen)</Button>}
        {p.status === 'certified' && head && (
          <div className="space-y-2">
            <Textarea label="Where it was posted" rows={2} value={places} onChange={(e) => setPlaces(e.target.value)} hint="The SK public disclosure board and at least three conspicuous places in the barangay (§4.3.6.2)." />
            <Button size="sm" loading={act.isPending} onClick={() => act.mutate(['publish', { places }])}>Publish to members</Button>
          </div>
        )}
        {['draft', 'under_review', 'certified'].includes(p.status) && canPrepare && (
          <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-end">
            <div className="flex-1"><Input label="Set it aside (reason)" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
            <Button size="sm" variant="ghost" loading={act.isPending} disabled={reason.trim().length < 5} onClick={() => act.mutate(['withdraw', { reason }])}>Set aside</Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
