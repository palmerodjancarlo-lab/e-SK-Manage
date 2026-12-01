// The SK's lists, kept in Administration → Maintenance (the pre-defense panel: lists are kept in a
// maintenance, not hard-coded): sitios, program categories, beneficiary groups, activity and event
// types, announcement categories. Until they load, the starting items are used.
import { useQuery } from '@tanstack/react-query';
import api from './api';
import { SITIOS } from './barangay';

export const DEFAULT_LISTS = {
  sitios: SITIOS,
  programCategories: ['Youth Development', 'Health', 'Livelihood', 'Education', 'Environment', 'Sports', 'Peace and Order', 'Other'],
  beneficiaryGroups: ['All KK members (15–30)', 'In-school youth', 'Out-of-school youth', 'Working youth', 'Youth with specific needs (PWD, indigenous, etc.)', 'SK officials'],
  activityTypes: ['Meeting', 'Workshop', 'Community Service', 'Training', 'Sports', 'Health', 'Livelihood', 'Other'],
  eventTypes: ['Meeting', 'Workshop', 'Event', 'Seminar', 'Livelihood', 'Sports'],
  announcementCategories: ['General', 'Sports', 'Suggestion', 'Events', 'Programs', 'Opportunities', 'Reminder', 'History'],
  postableAnnouncementCategories: ['General', 'Sports', 'Suggestion', 'Events', 'Opportunities', 'Reminder'],
};

export function useLists() {
  const q = useQuery({ queryKey: ['lists'], queryFn: async () => (await api.get('/public/lists')).data.lists, staleTime: 5 * 60 * 1000 });
  return { ...DEFAULT_LISTS, ...(q.data || {}) };
}

// The choices for a field: the shown items, plus the value(s) the record already has (a hidden or
// renamed-away item stays selectable for that record, so editing it doesn't drop the value)
export const withCurrent = (list, current) => {
  const extra = (Array.isArray(current) ? current : [current]).filter((v) => v && !list.includes(v));
  return extra.length ? [...list, ...extra] : list;
};
