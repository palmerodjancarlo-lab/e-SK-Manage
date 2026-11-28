// KK members' questions about the budget (audit F-29): submitted → under review → responded →
// resolved; a follow-up reopens it. MemberQuestions is on the members' Budget page; QuestionsPanel is
// on the officials' Annual Budget page, where the SK Chairperson or SK Treasurer answers.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { MessageCircleQuestion } from 'lucide-react';
import api from '../../lib/api';
import { cn } from '../../lib/utils';
import { Card, CardContent, Badge, Button, Input, Select, Textarea, Spinner } from '../ui';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const STATUS = { submitted: ['warning', 'Sent'], under_review: ['info', 'Being looked at'], responded: ['success', 'Answered'], resolved: ['default', 'Resolved'] };

function Thread({ q }) {
  return (
    <ol className="space-y-2">
      {(q.thread || []).map((m, i) => (
        <li key={i} className={cn('rounded-xl px-3 py-2 text-sm', m.from === 'sk' ? 'bg-primary/[0.06] text-fg' : 'bg-surface2/70 text-fg')}>
          <p className="text-xs text-subtle">{m.from === 'sk' ? `SK${m.by?.firstName ? ` · ${m.by.firstName} ${m.by.lastName}` : ''}` : 'Question'} · {fmt(m.at)}</p>
          <p className="mt-0.5 whitespace-pre-line">{m.text}</p>
        </li>
      ))}
    </ol>
  );
}

export function MemberQuestions({ year }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['questions', 'mine'], queryFn: async () => (await api.get('/suggestions/questions')).data.questions || [] });
  const pubs = useQuery({ queryKey: ['publications', 'members', year], queryFn: async () => (await api.get('/publications', { params: { year } })).data.publications || [] });
  const [f, setF] = useState({ title: '', details: '', publication: '' });
  const [reply, setReply] = useState({});
  const refresh = () => qc.invalidateQueries({ queryKey: ['questions'] });
  const ask = useMutation({
    mutationFn: () => api.post('/suggestions/questions', f),
    onSuccess: (r) => { toast.success(r.data.message); setF({ title: '', details: '', publication: '' }); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not send.'),
  });
  const follow = useMutation({
    mutationFn: ([id, body]) => api.put(`/suggestions/questions/${id}/followup`, body),
    onSuccess: (r) => { toast.success(r.data.message); setReply({}); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not send.'),
  });
  return (
    <section>
      <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-fg">Ask the SK about the budget</h2>
      <p className="mt-1 text-sm text-muted">Something unclear in the figures? Ask here. The SK Chairperson or Treasurer answers, and you are notified.</p>
      <div className="mt-3 space-y-3 rounded-2xl border border-border bg-surface p-4">
        <Input label="Your question, in a few words" value={f.title} maxLength={120} onChange={(e) => setF((x) => ({ ...x, title: e.target.value }))} placeholder="e.g. What were the ₱3,000 supplies in March?" />
        <Textarea label="Details" rows={3} value={f.details} onChange={(e) => setF((x) => ({ ...x, details: e.target.value }))} />
        {(pubs.data || []).length > 0 && (
          <Select label="About a statement (optional)" value={f.publication} onChange={(e) => setF((x) => ({ ...x, publication: e.target.value }))}>
            <option value="">Not about a specific statement</option>
            {pubs.data.map((p) => <option key={p._id} value={p._id}>Quarter ending {p.statement.quarterEnding}</option>)}
          </Select>
        )}
        <Button loading={ask.isPending} disabled={f.title.trim().length < 4 || f.details.trim().length < 10} onClick={() => ask.mutate()}>Send question</Button>
      </div>
      {(q.data || []).length > 0 && (
        <ul className="mt-3 space-y-3">
          {q.data.map((x) => (
            <li key={x._id} className="space-y-2 rounded-2xl border border-border bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-2"><p className="font-semibold text-fg">{x.title}</p><Badge variant={STATUS[x.status][0]}>{STATUS[x.status][1]}</Badge></div>
              <Thread q={x} />
              {x.status === 'responded' && (
                <div className="space-y-2">
                  <Textarea label="Still unclear? Reply" rows={2} value={reply[x._id] || ''} onChange={(e) => setReply((r) => ({ ...r, [x._id]: e.target.value }))} />
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" loading={follow.isPending} disabled={(reply[x._id] || '').trim().length < 5} onClick={() => follow.mutate([x._id, { text: reply[x._id] }])}>Send reply</Button>
                    <Button size="sm" variant="ghost" loading={follow.isPending} onClick={() => follow.mutate([x._id, { resolved: true }])}>My question is answered</Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function QuestionsPanel({ role }) {
  const canAnswer = ['admin', 'sk_chairperson', 'sk_treasurer'].includes(role);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['questions', 'all'], queryFn: async () => (await api.get('/suggestions/questions')).data.questions || [] });
  const [answer, setAnswer] = useState({});
  const act = useMutation({
    mutationFn: ([id, body]) => api.put(`/suggestions/questions/${id}`, body),
    onSuccess: (r) => { toast.success(r.data.message); setAnswer({}); qc.invalidateQueries({ queryKey: ['questions'] }); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });
  const list = q.data || [];
  const open = list.filter((x) => x.status !== 'resolved').length;
  return (
    <Card>
      <CardContent>
        <h2 className="flex items-center gap-2 font-bold text-fg"><MessageCircleQuestion aria-hidden="true" className="h-5 w-5 text-primary" /> Members’ questions about the budget{open > 0 && <Badge variant="warning">{open} open</Badge>}</h2>
        <p className="text-sm text-muted">{canAnswer ? 'Answer in plain words; the member is notified. They can reply if it is still unclear.' : 'The SK Chairperson or Treasurer answers these.'}</p>
        {q.isLoading ? <div className="flex justify-center py-6"><Spinner className="h-5 w-5 text-primary" /></div>
          : !list.length ? <p className="mt-3 text-sm text-muted">No questions yet.</p> : (
            <ul className="mt-3 space-y-3">
              {list.map((x) => (
                <li key={x._id} className="space-y-2 rounded-xl border border-border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="font-semibold text-fg">{x.title}<span className="block text-xs font-normal text-subtle">{x.suggestedBy?.firstName} {x.suggestedBy?.lastName} · {fmt(x.createdAt)}{x.publication ? ` · about Q${x.publication.quarter} ${x.publication.fiscalYear}` : ''}</span></p>
                    <Badge variant={STATUS[x.status][0]}>{STATUS[x.status][1]}</Badge>
                  </div>
                  <Thread q={x} />
                  {canAnswer && x.status !== 'resolved' && (
                    <div className="space-y-2">
                      {x.status !== 'responded' && <Textarea label="Answer" rows={2} value={answer[x._id] || ''} onChange={(e) => setAnswer((a) => ({ ...a, [x._id]: e.target.value }))} />}
                      <div className="flex flex-wrap gap-2">
                        {x.status === 'submitted' && <Button size="sm" variant="ghost" loading={act.isPending} onClick={() => act.mutate([x._id, { action: 'review' }])}>Mark being looked at</Button>}
                        {x.status !== 'responded' && <Button size="sm" loading={act.isPending} disabled={(answer[x._id] || '').trim().length < 10} onClick={() => act.mutate([x._id, { action: 'respond', text: answer[x._id] }])}>Send answer</Button>}
                        {x.status === 'responded' && <Button size="sm" variant="ghost" loading={act.isPending} onClick={() => act.mutate([x._id, { action: 'resolve' }])}>Mark resolved</Button>}
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
      </CardContent>
    </Card>
  );
}
