// The SK's events as a KK member sees them, shared by the member Home and Events pages (one cache).
// Each event gets _past (ended, with the few hours' grace) and _started; oldest first.
import { useQuery } from '@tanstack/react-query';
import api from './api';
import { isPastEvent } from './events';

export function useMemberMeetings() {
  return useQuery({
    queryKey: ['sk-meetings-all'],
    queryFn: async () => {
      const list = (await api.get('/meetings')).data.meetings || [];
      const now = Date.now();
      return list.map((m) => ({ ...m, _past: isPastEvent(m, now), _started: new Date(m.date).getTime() <= now }))
        .sort((a, b) => new Date(a.date) - new Date(b.date));
    },
  });
}

// whether this member is in a list of { user } entries (check-ins, volunteers)
export const isMine = (arr, userId) => (arr || []).some((x) => (x.user?._id || x.user) === userId);
// this member's answer to "Will you attend?" (going / maybe / notgoing), or null
export const answerOf = (m, userId) => (m.rsvp || []).find((x) => (x.user?._id || x.user) === userId)?.status || null;
