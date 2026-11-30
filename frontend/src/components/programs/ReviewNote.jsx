// A project or activity the SK Secretary added, waiting for the SK Chairperson (backend utils/review.js):
// "Waiting for approval" with Approve / Send back for the Chairperson, or "Sent back" with what to fix.
// Shows nothing once it is approved.
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Clock, CornerUpLeft, Check } from 'lucide-react';
import api from '../../lib/api';
import { cn } from '../../lib/utils';
import { isDraft } from '../../lib/programAccess';
import { Button, Textarea } from '../ui';

const who = (u) => (u?.firstName ? `${u.firstName} ${u.lastName}` : 'the SK Secretary');

export default function ReviewNote({ item, kind, canDecide, onDone, className }) {
  const [sending, setSending] = useState(false);
  const [reason, setReason] = useState('');
  const url = `/programs/${kind === 'project' ? 'projects' : 'activities'}/${item._id}/review`;
  const m = useMutation({
    mutationFn: (body) => api.put(url, body),
    onSuccess: (r) => { toast.success(r.data.message || 'Saved.'); setSending(false); setReason(''); onDone?.(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save the review.'),
  });
  if (!isDraft(item)) return null;
  const returned = item.review.state === 'returned';
  const word = kind === 'project' ? 'project' : 'activity';

  return (
    <div className={cn('rounded-xl border px-3 py-2.5 text-sm', returned ? 'border-danger/30 bg-danger/5' : 'border-primary/25 bg-primary/5', className)} role="status">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="flex min-w-0 items-start gap-2">
          {returned ? <CornerUpLeft aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-danger" /> : <Clock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
          <span className="min-w-0">
            <b className="font-semibold text-fg">{returned ? 'Sent back to the SK Secretary' : 'Waiting for the SK Chairperson’s approval'}</b>
            <span className="block text-xs text-muted">
              {returned ? <>To fix: {item.review.note}. {canDecide ? 'The Secretary edits it to send it again.' : 'Edit it to send it again.'}</> : <>Added by {who(item.createdBy)}. It can’t start, take expenses or attendance, or be seen by members until approved.</>}
            </span>
          </span>
        </p>
        {canDecide && !returned && !sending && (
          <div className="flex shrink-0 gap-2">
            <Button size="sm" loading={m.isPending} onClick={() => m.mutate({ decision: 'approve' })}><Check className="h-4 w-4" /> Approve</Button>
            <Button size="sm" variant="outline" onClick={() => setSending(true)}><CornerUpLeft className="h-4 w-4" /> Send back</Button>
          </div>
        )}
      </div>
      {sending && (
        <div className="mt-3 space-y-2">
          <Textarea label={`What should the Secretary fix in this ${word}?`} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} hint="The Secretary sees this in their notifications. At least 10 characters." />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => { setSending(false); setReason(''); }}>Cancel</Button>
            <Button size="sm" loading={m.isPending} disabled={reason.trim().length < 10} onClick={() => m.mutate({ decision: 'return', reason: reason.trim() })}>Send back</Button>
          </div>
        </div>
      )}
    </div>
  );
}
