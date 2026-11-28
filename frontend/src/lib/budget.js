// The SK's budget rules and dropdown lists (served by the API from backend/config/budget.js),
// plus the Annual Budget summary and the committees list.
import { useQuery } from '@tanstack/react-query';
import api from './api';

export const useBudgetRef = () => useQuery({
  queryKey: ['budget-reference'],
  queryFn: async () => (await api.get('/budget/reference')).data,
  staleTime: 30 * 60 * 1000,
});

export const useAnnualBudget = (year, { enabled = true } = {}) => useQuery({
  queryKey: ['annual-budget', Number(year)],
  queryFn: async () => (await api.get('/budget/annual', { params: { year } })).data,
  enabled: enabled && !!year,
});

export const useCommittees = () => useQuery({
  queryKey: ['committees'],
  queryFn: async () => (await api.get('/committees')).data.committees || [],
  staleTime: 5 * 60 * 1000,
});

// Short class names for chips and table headers
export const CLASS_SHORT = { ps: 'PS', mooe: 'MOOE', co: 'CO' };
// What each class means, for screens: officials without accounting training read these
// Capital Outlay (equipment) is only for items worth ₱50,000 or more; the server checks the same
export const CO_MIN = 50000;
export const CLASS_PLAIN = { ps: 'Staff pay (PS)', mooe: 'Supplies & activities (MOOE)', co: 'Equipment (CO)' };
export const CLASS_ORDER = ['ps', 'mooe', 'co'];
export const CLASS_FIELD = { ps: 'personnelServices', mooe: 'mooe', co: 'capitalOutlay' };

// "5-02-03-010 · Office Supplies Expenses" — or just the title for accounts with no code yet
export const accountLabel = (a) => (a ? (a.code ? `${a.code} · ${a.title}` : a.title) : '');
export const accountOf = (ref, key) => (ref?.accounts || []).find((a) => a.key === key) || null;
export const accountsByClass = (ref) => CLASS_ORDER.map((k) => ({
  cls: (ref?.classes || []).find((c) => c.key === k),
  accounts: (ref?.accounts || []).filter((a) => a.cls === k),
}));

// Person Responsible choices: the committees, then the officer titles
export const responsibleOptions = (committees = [], ref) => [
  ...committees.map((c) => c.name),
  ...(ref?.officerResponsible || ['SK Chairperson', 'SK Secretary', 'SK Treasurer', 'SK Member']),
].filter((v, i, a) => a.indexOf(v) === i);
