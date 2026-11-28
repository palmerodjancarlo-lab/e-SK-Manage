// The programs KK members see (GET /programs/public): under way, shown to kabataan, each with its
// projects and their activities, what was used, and (when the SK shows budgets) each budget.
import { useQuery } from '@tanstack/react-query';
import api from './api';
import { peso } from './utils';
import { stageOf } from './programs';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');

export const usePublicPrograms = () => useQuery({
  queryKey: ['public-programs'],
  queryFn: async () => ((await api.get('/programs/public')).data.programs || []).map((g) => ({ ...g, status: stageOf(g.status) })),
});

// "₱9,800.00 used of ₱30,000.00" when the SK shows budgets; "₱9,800.00 used" otherwise
export const usedText = (spent, budget) => (budget > 0 ? `${peso(spent || 0)} used of ${peso(budget)}` : `${peso(spent || 0)} used`);
export const datesText = (a, b) => (a && b ? (fmt(a) === fmt(b) ? fmt(a) : `${fmt(a)} – ${fmt(b)}`) : a ? `From ${fmt(a)}` : 'Dates to be announced');
export const dayText = fmt;
// projects and activities keep planned / ongoing / completed; shown in the program's words
export const asStage = (s) => (s === 'planned' ? 'proposed' : s === 'completed' ? 'implemented' : s);
