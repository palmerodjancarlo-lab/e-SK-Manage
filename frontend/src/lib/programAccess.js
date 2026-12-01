// Who may do what on a PPA, the same rules the Programs page has always used (and the API enforces):
// the Chairperson manages everything; the Secretary edits details, progress and files; the head of the
// PPA's committee, or the officer named as person responsible, may post updates and attach files.
import { useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/auth-store';
import { isHead, ROLES, roleLabel } from './roles';
import { useCommittees } from './budget';

// a project or activity the Secretary added that the Chairperson hasn't approved yet
export const isDraft = (x) => ['pending', 'returned'].includes(x?.review?.state);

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
  // Projects and activities: the Chairperson or the Secretary adds them; the Secretary's wait for the
  // Chairperson's approval, and they change only their own until then (backend utils/review.js)
  const canDraft = canManage || user?.role === ROLES.SECRETARY;
  const ownDraft = (x) => user?.role === ROLES.SECRETARY && isDraft(x) && String(x?.createdBy?._id || x?.createdBy) === String(user?._id);
  // How a project or activity may be edited (team, 2026-12-01): 'all' (Chairperson), 'draft' (the
  // Secretary's own draft: all but the status), 'details' (the Secretary, once approved: not the budget
  // or status), 'budget' (the SK Treasurer, once approved), or null
  const editMode = (x) => {
    if (canManage) return 'all';
    if (ownDraft(x)) return 'draft';
    if (isDraft(x)) return null;
    if (user?.role === ROLES.SECRETARY) return 'details';
    if (user?.role === ROLES.TREASURER) return 'budget';
    return null;
  };
  const canChangeItem = (x) => !!editMode(x);
  const canRemoveItem = (x) => canManage || ownDraft(x);
  // a program's budget: the Chairperson, or the SK Treasurer who manages it with them
  const canEditBudget = canManage || user?.role === ROLES.TREASURER;
  return { user, base, canManage, canEdit, canContribute, canDraft, canChangeItem, canRemoveItem, editMode, canEditBudget };
}

// Everything that shows a program's money or parts, refreshed after a change
export function useProgramRefresh() {
  const qc = useQueryClient();
  return () => ['programs', 'annual-budget', 'budget', 'money-flow', 'program-projects', 'project-activities', 'budget-program']
    .forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
}
