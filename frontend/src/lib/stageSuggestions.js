// lib/stageSuggestions.js — PPAs whose next stage is due, for the SK Chairperson. The server works it
// out from the dates, the supporting document and the expenses; the Chairperson confirms each with
// one click, which posts a normal progress update (same rules, history and audit log).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from './api';

export function useStageSuggestions(enabled = true) {
  return useQuery({
    queryKey: ['stage-suggestions'],
    queryFn: async () => (await api.get('/programs/stage-suggestions')).data.suggestions || [],
    enabled,
    refetchOnWindowFocus: true,
  });
}

// The words on the confirm button
export const confirmLabel = (s) => (s.to === 'ongoing' ? 'Approve (Ongoing)' : `Mark ${s.toLabel}`);

export function useConfirmStage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s) => api.post(`/programs/${s._id}/updates`, { note: s.note, status: s.to }),
    onSuccess: (_r, s) => {
      toast.success(`“${s.title}” is now ${s.toLabel}.`);
      ['stage-suggestions', 'programs', 'annual-budget', 'budget', 'budget-overview', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update the stage.'),
  });
}
