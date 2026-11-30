// lib/useExpenseFit.js — what the expense form needs to know before saving: what is left of the
// chosen PPA's appropriation for the expense's class (PS / MOOE / CO), and the cash on hand.
// The server runs the same check when the expense is recorded and again at approval.
import { useQuery } from '@tanstack/react-query';
import api from './api';
import { useBudgetRef, accountOf, CO_MIN } from './budget';

export const CLASS_NAME = { ps: 'Personal Services', mooe: 'MOOE', co: 'Capital Outlay' };
const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// What the form needs to know about an expense before it is saved
export default function useExpenseFit({ program, objectCode, amount }) {
  const ref = useBudgetRef();
  const cls = accountOf(ref.data, objectCode)?.cls || '';
  const ppaQ = useQuery({
    queryKey: ['budget-program', program],
    queryFn: async () => (await api.get(`/budget/program/${program}`)).data.program,
    enabled: !!program,
  });
  const cashQ = useQuery({ queryKey: ['fin-funds'], queryFn: async () => (await api.get('/finance/funds')).data });

  const p = ppaQ.data;
  const appropriated = p && cls ? p.appropriation?.[cls] || 0 : null;
  const spent = p && cls ? p.spentByClass?.[cls] || 0 : null;
  const left = appropriated == null ? null : Math.round((appropriated - spent) * 100) / 100;
  const cash = cashQ.data?.balance ?? null;
  const amt = Number(amount) || 0;

  // No PPA yet is allowed (it is linked before approval), so it is a reminder, not a problem
  const note = program ? '' : 'No program chosen. You can still record it; the Chairperson links it to a program before approving.';
  let problem = '';
  if (cls === 'co' && amt > 0 && amt < CO_MIN) problem = `Equipment (Capital Outlay) is only for items worth ${peso(CO_MIN)} or more. This one is ${peso(amt)}: choose “Supplies and materials” (under Supplies & activities) instead.`;
  else if (cash != null && amt > cash) problem = `Only ${peso(cash)} of funds is recorded. The Chairperson must record the money received first (Record fund).`;
  else if (!program) problem = '';
  else if (p && p.status === 'proposed') problem = `“${p.title}” is still Proposed. The Chairperson must approve it first (in Programs: attach the SK resolution or approved proposal, then move it to Ongoing) before money is spent from it.`;
  else if (p && cls && appropriated === 0) problem = `“${p.title}” has no ${CLASS_NAME[cls]} budget. Choose another item under What was bought, or the Chairperson can add money with a supplemental budget.`;
  else if (left != null && amt > left) problem = `This is ${peso(amt)} but only ${peso(Math.max(0, left))} of ${CLASS_NAME[cls]} is left in “${p.title}”. Money isn’t moved from other programs; the Chairperson can add money with a supplemental budget.`;

  return { p, cls, appropriated, spent, left, cash, amt, problem, note, loading: !!program && (ppaQ.isLoading || ref.isLoading) };
}

