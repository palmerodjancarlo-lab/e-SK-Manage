// The year's money flow from GET /budget/flow (allocated → obligated → disbursed, the approved
// budget, monthly figures, physical progress). Officials only. One query shared by every chart.
import { useQuery } from '@tanstack/react-query';
import api from './api';

export const useMoneyFlow = (year, enabled = true) => useQuery({
  queryKey: ['money-flow', year], retry: false, enabled,
  queryFn: async () => (await api.get('/budget/flow', { params: { year } })).data,
});

// What waits for the head's decision (approvals, verifications, certifications, reviews)
export const pendingApprovals = (t = {}) => ['fundsToVerify', 'expensesToApprove', 'adjustmentsToCertify', 'adjustmentsToDecide', 'statementsToReview', 'statementsToCertify', 'donationsToAccept']
  .reduce((s, k) => s + (Number(t[k]) || 0), 0);

// The fiscal years of the SK term in office (council terms), for the dashboards' year picker.
// Without a term in office: this year only.
export const useTermYears = () => {
  const q = useQuery({ queryKey: ['council-terms'], retry: false, queryFn: async () => (await api.get('/council/terms')).data.terms || [] });
  const now = new Date().getFullYear();
  const t = (q.data || []).find((x) => x.status === 'active');
  const years = t ? Array.from({ length: Math.max(1, t.endYear - t.startYear + 1) }, (_, i) => t.startYear + i).filter((y) => y <= now + 1) : [now];
  return { years: years.length ? years : [now], term: t ? `${t.startYear}–${t.endYear}` : null };
};
