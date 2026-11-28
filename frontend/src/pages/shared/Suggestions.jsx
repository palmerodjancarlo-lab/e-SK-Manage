// pages/shared/Suggestions.jsx — suggestions from KK members and SK officials (the ISO evaluators):
// a project idea, or where the SK's money should go. Everyone can send one and see the SK's reply;
// officials see all of them; the SK Chairperson approves (optionally starting a Proposed PPA) or
// declines with a reason. Used by the Member Portal, the SK Console and the Head Console.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Lightbulb, Wallet, Send, Check, X, Inbox, FolderKanban } from 'lucide-react';
import api from '../../lib/api';
import { useAuth } from '../../context/auth-store';
import { isHead, isKabataan, roleLabel } from '../../lib/roles';
import { cn, peso, timeAgo } from '../../lib/utils';
import { Badge, Button, Card, CardContent, EmptyState, Input, Modal, PageHeader, Select, Spinner, Textarea } from '../../components/ui';

const KIND = {
  project: { label: 'Project idea', icon: Lightbulb, hint: 'An activity or project the SK could do for the youth of Tawiran.' },
  budget: { label: 'Where the money should go', icon: Wallet, hint: 'What part of the SK budget should be used for, or which program needs more.' },
};
const STATUS = {
  pending: { label: 'Waiting for the SK', variant: 'warning' },
  approved: { label: 'Approved', variant: 'success' },
  declined: { label: 'Declined', variant: 'danger' },
};
const CATEGORIES = ['Education', 'Health', 'Sports', 'Livelihood', 'Environment', 'Youth Development', 'Peace and Order', 'Arts and Culture', 'Other'];
const BLANK = { kind: 'project', title: '', details: '', category: '', estimatedCost: '', program: '' };

function SuggestForm({ onSent, member }) {
  const [form, setForm] = useState(BLANK);
  const on = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  // Members pick from the programs they can see; officials from every PPA
  const ppaQ = useQuery({
    queryKey: member ? ['public-programs'] : ['budget', 'overview'],
    queryFn: async () => (member ? (await api.get('/programs/public')).data.programs : (await api.get('/budget/overview')).data.programs) || [],
    enabled: form.kind === 'budget',
  });
  const m = useMutation({
    mutationFn: () => api.post('/suggestions', { ...form, estimatedCost: form.estimatedCost === '' ? null : Number(form.estimatedCost) }),
    onSuccess: (r) => { toast.success(r.data.message); setForm(BLANK); onSent(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not send your suggestion.'),
  });
  const submit = (e) => { e.preventDefault(); m.mutate(); };
  return (
    <Card>
      <CardContent>
        <h2 className="font-bold text-fg">Suggest a project</h2>
        <p className="mt-0.5 text-sm text-muted">An activity or project the SK could do for the youth of Tawiran. The SK Chairperson reads every suggestion and replies here.</p>
        <form onSubmit={submit} className="mt-4 space-y-4">
          <Input label="Title" name="title" value={form.title} onChange={on} maxLength={120}
            placeholder="e.g. Free basketball clinic for kids" />
          <Textarea label="Details" name="details" value={form.details} onChange={on} rows={4} maxLength={2000}
            placeholder={form.kind === 'project' ? 'What is it, who is it for, and why would it help?' : 'What should the money be used for, and why?'} />
          <div className="grid gap-4 sm:grid-cols-2">
            {form.kind === 'project' ? (
              <Select label="Category (optional)" name="category" value={form.category} onChange={on}>
                <option value="">Choose…</option>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </Select>
            ) : (
              <Select label="Which program? (optional)" name="program" value={form.program} onChange={on}>
                <option value="">Not about one program</option>
                {(ppaQ.data || []).map((p) => <option key={p._id} value={p._id}>{p.title}</option>)}
              </Select>
            )}
            <Input label="Estimated cost in ₱ (optional)" name="estimatedCost" type="number" min="0" step="0.01" inputMode="decimal"
              value={form.estimatedCost} onChange={on} placeholder="e.g. 5000" />
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={m.isPending}><Send className="h-4 w-4" /> Send to the SK</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function SuggestionCard({ s, showBy, canReview, onReview }) {
  const k = KIND[s.kind] || KIND.project;
  const st = STATUS[s.status] || STATUS.pending;
  return (
    <li className="rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-muted"><k.icon aria-hidden="true" className="h-3.5 w-3.5" /> {k.label}{s.category ? ` · ${s.category}` : ''}</p>
          <h3 className="mt-1 font-bold text-fg">{s.title}</h3>
        </div>
        <Badge variant={st.variant}>{st.label}</Badge>
      </div>
      <p className="mt-2 whitespace-pre-wrap text-sm text-fg">{s.details}</p>
      <p className="mt-2 text-xs text-muted">
        {[showBy && s.suggestedBy && `${s.suggestedBy.firstName} ${s.suggestedBy.lastName} (${roleLabel(s.suggestedBy.role)}${s.suggestedBy.purok ? `, ${s.suggestedBy.purok}` : ''})`,
          s.program?.title && `About: ${s.program.title}`,
          s.estimatedCost != null && `Estimated ${peso(s.estimatedCost)}`,
          timeAgo(s.createdAt)].filter(Boolean).join(' · ')}
      </p>
      {s.status !== 'pending' && (
        <div className={cn('mt-3 rounded-lg p-3 text-sm', s.status === 'approved' ? 'bg-success/[0.07]' : 'bg-danger/[0.06]')}>
          <p className="font-semibold text-fg">Reply from {s.reviewedBy ? `${s.reviewedBy.firstName} ${s.reviewedBy.lastName}` : 'the SK'}</p>
          {s.response && <p className="mt-0.5 text-fg">{s.response}</p>}
          {s.createdProgram && <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-primary"><FolderKanban className="h-3.5 w-3.5" /> Now a proposed program: {s.createdProgram.title || s.title}</p>}
        </div>
      )}
      {canReview && s.status === 'pending' && (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
          <Button size="sm" onClick={() => onReview(s, 'approve')}><Check className="h-4 w-4" /> Approve</Button>
          <Button size="sm" variant="outline" onClick={() => onReview(s, 'decline')}><X className="h-4 w-4" /> Decline</Button>
        </div>
      )}
    </li>
  );
}

function ReviewModal({ review, onClose, onDone }) {
  const { s, decision } = review;
  const [response, setResponse] = useState('');
  const [createPpa, setCreatePpa] = useState(s.kind === 'project');
  const m = useMutation({
    mutationFn: () => api.put(`/suggestions/${s._id}/review`, { decision, response, createPpa }),
    onSuccess: (r) => { toast.success(r.data.message); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });
  const approve = decision === 'approve';
  return (
    <Modal open onClose={onClose} title={approve ? 'Approve this suggestion' : 'Decline this suggestion'} description={s.title}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant={approve ? 'primary' : 'danger'} loading={m.isPending} onClick={() => m.mutate()}>{approve ? 'Approve' : 'Decline'}</Button></>}>
      <div className="space-y-4">
        <Textarea label={approve ? 'Reply (optional)' : 'Reason (they will see this)'} value={response} onChange={(e) => setResponse(e.target.value)} rows={3} maxLength={1000}
          placeholder={approve ? 'e.g. Thank you! We will include this in next month’s activities.' : 'e.g. The budget for this year is already allocated. We will consider it for next year.'} />
        {approve && s.kind === 'project' && (
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[rgb(var(--primary))]" checked={createPpa} onChange={(e) => setCreatePpa(e.target.checked)} />
            <span className="text-sm"><span className="font-semibold text-fg">Start it as a Proposed PPA</span><span className="block text-muted">It appears in Programs & Projects with no budget yet. Set its budget and dates there.</span></span>
          </label>
        )}
      </div>
    </Modal>
  );
}

export default function Suggestions() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const member = isKabataan(user?.role);
  const head = isHead(user?.role);
  const [tab, setTab] = useState(member ? 'mine' : 'all');
  const [filter, setFilter] = useState('pending');
  const [review, setReview] = useState(null);

  const mineQ = useQuery({ queryKey: ['suggestions', 'mine'], queryFn: async () => (await api.get('/suggestions/mine')).data.suggestions });
  const allQ = useQuery({ queryKey: ['suggestions', 'all'], queryFn: async () => (await api.get('/suggestions')).data, enabled: !member });
  const refresh = () => qc.invalidateQueries({ queryKey: ['suggestions'] });

  const all = (allQ.data?.suggestions || []).filter((s) => filter === 'all' || s.status === filter);
  const counts = allQ.data?.counts || {};
  const list = tab === 'mine' ? mineQ.data || [] : all;
  const loading = tab === 'mine' ? mineQ.isLoading : allQ.isLoading;

  return (
    <div className="space-y-6">
      <PageHeader title="Suggestions"
        description={member ? 'Suggest a project for the youth of Tawiran.' : head ? undefined : 'The SK Chairperson approves or declines each one.'} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        {/* the Chairperson's job here is to review: the list comes first for them */}
        {!head && <div><SuggestForm onSent={refresh} member={member} /></div>}
        <div className={cn('space-y-4', head && 'lg:col-span-2')}>
          {!member && (
            <div className="flex flex-wrap items-center gap-2">
              {!head && (
                <div className="inline-flex gap-1 rounded-xl bg-surface2 p-1" role="tablist" aria-label="Which suggestions">
                  {[['all', 'Everyone’s'], ['mine', 'Mine']].map(([k, l]) => (
                    <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                      className={cn('min-h-[44px] rounded-lg px-3 text-sm font-semibold', tab === k ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>{l}</button>
                  ))}
                </div>
              )}
              {tab === 'all' && (
                <div className="w-48"><Select aria-label="Show" value={filter} onChange={(e) => setFilter(e.target.value)}>
                  <option value="pending">Waiting ({counts.pending || 0})</option>
                  <option value="approved">Approved ({counts.approved || 0})</option>
                  <option value="declined">Declined ({counts.declined || 0})</option>
                  <option value="all">All</option>
                </Select></div>
              )}
            </div>
          )}
          {member && <h2 className="font-bold text-fg">Your suggestions</h2>}
          {loading ? <div className="grid place-items-center py-12"><Spinner /></div>
            : !list.length ? <EmptyState icon={Inbox} title={tab === 'mine' ? 'No suggestions yet' : 'Nothing here'} description={tab === 'mine' ? 'Your suggestions and the SK’s replies will show up here.' : 'Suggestions from members and officials will show up here.'} />
            : <ul className="space-y-3">{list.map((s) => <SuggestionCard key={s._id} s={s} showBy={tab !== 'mine'} canReview={head && tab !== 'mine'} onReview={(x, decision) => setReview({ s: x, decision })} />)}</ul>}
        </div>
      </div>
      {review && <ReviewModal review={review} onClose={() => setReview(null)} onDone={() => { setReview(null); refresh(); qc.invalidateQueries({ queryKey: ['budget'] }); }} />}
    </div>
  );
}
