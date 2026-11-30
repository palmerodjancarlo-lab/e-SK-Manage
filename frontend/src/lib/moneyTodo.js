// What is waiting for the signed-in official in the money steps (Phase 8): funds to verify, expenses
// to approve, payments to record, statements, budget adjustments, donations, members' questions.
// The server counts only what is this person's to do (two-person control included). The items
// themselves now reach officials in the notification bell (backend utils/reminders.js); the counts
// are still used for the dashboard's figures and the menu badges.
import { useQuery } from '@tanstack/react-query';
import api from './api';

export const useMoneyTodo = (enabled = true) => useQuery({ queryKey: ['money-todo'], retry: false, refetchInterval: 60000, enabled, queryFn: async () => (await api.get('/budget/todo')).data });
