// What is waiting for the signed-in official in the money steps (Phase 8): funds to verify, expenses
// to approve, payments to record, statements, budget adjustments, donations, members' questions.
// The server counts only what is this person's to do (two-person control included).
import { useQuery } from '@tanstack/react-query';
import { Landmark, Receipt, Banknote, FileSpreadsheet, ArrowRightLeft, HandHeart, MessageCircleQuestion, ShieldCheck } from 'lucide-react';
import api from './api';

export const useMoneyTodo = (enabled = true) => useQuery({ queryKey: ['money-todo'], retry: false, refetchInterval: 60000, enabled, queryFn: async () => (await api.get('/budget/todo')).data });

const n = (k, one, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

// ToDo items for the dashboard; base is '/admin' or '/sk'
export const moneyTodoItems = (t = {}, base) => [
  { key: 'mfund', icon: Landmark, show: t.fundsToVerify > 0, text: `Verify ${n(t.fundsToVerify, 'fund')} received`, detail: 'Check the proof; it counts as cash once verified', action: 'Verify', to: `${base}/finance?tab=funds` },
  { key: 'mexp', icon: Receipt, show: t.expensesToApprove > 0, text: `Approve ${n(t.expensesToApprove, 'expense')}`, detail: 'Recorded by someone else; you check it', action: 'Review', to: `${base}/finance?tab=expenses` },
  { key: 'mpay', icon: Banknote, show: t.unpaid > 0, text: `${n(t.unpaid, 'approved expense')} not fully paid`, detail: 'Record each payment with its Disbursement Voucher', action: 'Open', to: `${base}/finance?tab=expenses` },
  { key: 'mcert', icon: ShieldCheck, show: t.adjustmentsToCertify > 0, text: `Certify the funds for ${n(t.adjustmentsToCertify, 'supplemental budget')}`, detail: 'Funds actually available (JMC §4.3.3.2.1)', action: 'Open', to: `${base}/budget` },
  { key: 'madj', icon: ArrowRightLeft, show: t.adjustmentsToDecide > 0, text: `${n(t.adjustmentsToDecide, 'budget adjustment')} waiting for a step`, detail: 'SK decision, confirmation, or apply', action: 'Open', to: `${base}/budget` },
  { key: 'msub', icon: ArrowRightLeft, show: t.adjustmentsToSubmit > 0, text: `Submit ${n(t.adjustmentsToSubmit, 'supplemental budget')} for review`, detail: 'Post it, then send it to the Sangguniang Bayan within 10 days', action: 'Open', to: `${base}/budget` },
  { key: 'mrev', icon: FileSpreadsheet, show: t.statementsToReview > 0, text: `Review ${n(t.statementsToReview, 'quarterly statement')}`, detail: 'Prepared by another official', action: 'Open', to: `${base}/budget` },
  { key: 'mcer', icon: FileSpreadsheet, show: t.statementsToCertify > 0, text: `Certify or publish ${n(t.statementsToCertify, 'quarterly statement')}`, detail: 'Members see it once published and posted', action: 'Open', to: `${base}/budget` },
  { key: 'mdue', icon: FileSpreadsheet, show: !!t.quarterDue, text: t.quarterDue ? `Prepare the Q${t.quarterDue.quarter} ${t.quarterDue.fiscalYear} statement` : '', detail: 'The quarter has ended (JMC §4.3.6.2)', action: 'Open', to: `${base}/budget` },
  { key: 'mdon', icon: HandHeart, show: t.donationsToAccept > 0, text: `Accept or decline ${n(t.donationsToAccept, 'donation')}`, action: 'Open', to: `${base}/donations` },
  { key: 'mq', icon: MessageCircleQuestion, show: t.questionsOpen > 0, text: `Answer ${n(t.questionsOpen, 'budget question')} from members`, action: 'Open', to: `${base}/budget` },
];
