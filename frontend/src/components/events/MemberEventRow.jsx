// One event for a KK member: the same row the officers see, and under it the member's own choices:
// Will you attend? (I'm going / Maybe / Can't go), Volunteer when the SK asks, Give feedback once it
// has started. Used on the member Home and Events pages.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Check, CalendarCheck, HelpCircle, XCircle, HandHeart, Users, MessageSquareText } from 'lucide-react';
import api from '../../lib/api';
import { useAuth } from '../../context/auth-store';
import { Badge, Button } from '../ui';
import { EventRow } from './EventRow';

// Going / Maybe / Can't go (the ISO evaluators asked for "not going" and "not available")
const RSVP_CHOICES = [
  { key: 'going', label: "I'm going", icon: CalendarCheck },
  { key: 'maybe', label: 'Maybe', icon: HelpCircle },
  { key: 'notgoing', label: "Can't go", icon: XCircle },
];

// m: a meeting with _past and _started (from useMemberMeetings); onFeedback(m) opens its feedback
export default function MemberEventRow({ m, onFeedback }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['sk-meetings-all'] });
  const rsvpM = useMutation({
    mutationFn: ({ id, status }) => api.put(`/meetings/${id}/rsvp`, { status }),
    onSuccess: (r) => { toast.success(r.data.message || 'Updated.'); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });
  const volunteerM = useMutation({
    mutationFn: (id) => api.put(`/meetings/${id}/volunteer`),
    onSuccess: (r) => { toast.success(r.data.message || 'Updated.'); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });

  const mine = (arr) => (arr || []).some((x) => (x.user?._id || x.user) === user?._id);
  const answer = (m.rsvp || []).find((x) => (x.user?._id || x.user) === user?._id)?.status || null;
  const checkedIn = mine(m.checkedIn);
  const vols = m.volunteers || [];
  const volunteering = mine(vols);
  const slots = m.volunteerSlots || 0;
  const full = slots > 0 && vols.length >= slots && !volunteering;
  const chips = <>
    {checkedIn && <Badge variant="success"><Check className="h-3 w-3" /> Checked in</Badge>}
    {!checkedIn && answer === 'going' && !m._past && <Badge variant="primary"><CalendarCheck className="h-3 w-3" /> Going</Badge>}
  </>;
  const volunteerBox = !m._past && m.needsVolunteers;
  const footer = (volunteerBox || m._started || !checkedIn) && (
    <div className="space-y-3">
      {volunteerBox && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface2/50 p-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1 text-xs font-bold text-primary"><HandHeart aria-hidden="true" className="h-3.5 w-3.5" /> Volunteers needed</p>
            {m.volunteerRole && <p className="truncate text-xs text-fg">{m.volunteerRole}</p>}
            <p className="flex items-center gap-1 text-xs text-muted"><Users aria-hidden="true" className="h-3 w-3" />{vols.length}{slots > 0 ? ` of ${slots}` : ''} signed up</p>
          </div>
          <Button size="sm" className="h-11 sm:h-9" variant={volunteering ? 'ghost' : 'outline'} loading={volunteerM.isPending} disabled={full}
            onClick={() => volunteerM.mutate(m._id)}>
            {volunteering ? <><Check className="h-4 w-4" /> Volunteering</> : full ? 'Slots full' : <><HandHeart className="h-4 w-4" /> Volunteer</>}
          </Button>
        </div>
      )}
      {m._started ? (
        <div className="flex flex-wrap items-center gap-2">
          {m._past && !checkedIn && <span className="text-xs font-medium text-subtle">This event has ended</span>}
          <Button size="sm" className="h-11 sm:h-9" variant="outline" onClick={() => onFeedback(m)}>
            <MessageSquareText className="h-4 w-4" /> Give feedback{(m.comments || []).length ? ` · ${m.comments.length}` : ''}
          </Button>
        </div>
      ) : !checkedIn && (
        <div role="group" aria-label="Will you attend?" className="grid grid-cols-3 items-center gap-1.5 sm:flex sm:flex-wrap">
          <span className="col-span-3 mr-1 text-xs font-medium text-muted sm:col-span-1">Will you attend?</span>
          {RSVP_CHOICES.map((c) => (
            <Button key={c.key} size="sm" className="h-11 px-2 sm:h-9 sm:px-3" variant={answer === c.key ? 'primary' : 'outline'} aria-pressed={answer === c.key}
              disabled={rsvpM.isPending} onClick={() => rsvpM.mutate({ id: m._id, status: c.key })}>
              {answer === c.key ? <Check className="hidden h-4 w-4 sm:block" /> : <c.icon className="hidden h-4 w-4 sm:block" />}<span className="whitespace-nowrap">{c.label}</span>
            </Button>
          ))}
        </div>
      )}
    </div>
  );
  return <EventRow m={m} past={m._past} chips={chips} footer={footer} />;
}
