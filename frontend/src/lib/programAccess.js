// Who may do what on a PPA, the same rules the Programs page has always used (and the API enforces):
// the Chairperson manages everything; the Secretary edits details, progress and files; the head of the
// PPA's committee, or the officer named as person responsible, may post updates and attach files.
import { useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/auth-store';
import { isHead, ROLES, roleLabel } from './roles';
import { useCommittees } from './budget';

export function useProgramAccess() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const committeesQ = useCommittees();
  const canManage = isHead(user?.role);
  const base = pathname.startsWith('/admin') ? '/admin' : '/sk';
  const canEdit = () => canManage || user?.role === ROLES.SECRETARY;
  const myCommittees = (committeesQ.data || []).filter((c) => c.head && String(c.head._id) === String(user?._id)).map((c) => c.name);
  const isResponsible = (p) => myCommittees.includes(p?.personResponsible) || (user?.role !== ROLES.CHAIR && p?.personResponsible === roleLabel(user?.role));
  const canContribute = (p) => canManage || canEdit(p) || isResponsible(p);
  return { user, base, canManage, canEdit, canContribute };
}

// Everything that shows a program's money or parts, refreshed after a change
export function useProgramRefresh() {
  const qc = useQueryClient();
  return () => ['programs', 'annual-budget', 'budget', 'money-flow', 'program-projects', 'project-activities', 'budget-program']
    .forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
}
