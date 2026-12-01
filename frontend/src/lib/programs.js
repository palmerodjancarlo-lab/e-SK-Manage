// Shared look for SK programs (PPAs) across the consoles and the kabataan portal.
import { Users, HeartPulse, Briefcase, GraduationCap, Leaf, Trophy, ShieldHalf, Shapes } from 'lucide-react';

// Projects and activities keep a simple status, shown with the program's words (planned = Proposed)
export const PROGRAM_STATUSES = ['planned', 'ongoing', 'completed', 'cancelled'];

// Programs move through stages (the SK Chairperson's progress basis, instead of a typed %)
export const PROGRAM_STAGES = ['proposed', 'ongoing', 'implemented', 'liquidated', 'cancelled'];
export const STAGE_FLOW = ['proposed', 'ongoing', 'implemented', 'liquidated'];
const LEGACY = { planned: 'proposed', completed: 'implemented' };
export const stageOf = (s) => LEGACY[s] || (PROGRAM_STAGES.includes(s) ? s : 'proposed');
// Kabataan see programs once they are under way
export const PUBLIC_STAGES = ['ongoing', 'implemented', 'liquidated'];

const CAT_ICON = {
  'Youth Development': Users, Health: HeartPulse, Livelihood: Briefcase, Education: GraduationCap,
  Environment: Leaf, Sports: Trophy, 'Peace and Order': ShieldHalf,
};
export const programIcon = (category) => CAT_ICON[category] || Shapes;
// The category to show: the SK's own wording when it is "Other"
export const categoryLabel = (p) => (p?.category === 'Other' && p?.categoryOther) || p?.category || '';

// Status/stage = a coloured dot + the word (never colour alone)
// "120 people · In-school youth, Out-of-school youth · 8 sitio teams" — who a program or project serves
export const beneficiaryText = (x) => [x?.beneficiaryCount != null ? `${Number(x.beneficiaryCount).toLocaleString()} people` : '', (x?.beneficiaryGroups || []).join(', '), x?.targetBeneficiaries].filter(Boolean).join(' · ');

export const STATUS_DOT = {
  planned: 'bg-info', ongoing: 'bg-warning', completed: 'bg-success', cancelled: 'bg-danger',
  proposed: 'bg-info', implemented: 'bg-success', liquidated: 'bg-primary',
};
// "implemented" is saved as before but shown as Completed (the SK's word)
const STAGE_WORD = { implemented: 'Completed', planned: 'Proposed' };
export const statusLabel = (s) => STAGE_WORD[s] || (s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Planned');
// What members (and the public site) read: plain words instead of the accounting terms
const MEMBER_STAGE = { implemented: 'Completed', liquidated: 'Liquidated', completed: 'Completed' };
export const memberStageLabel = (s) => MEMBER_STAGE[s] || statusLabel(s);

// Stages only move forward (the panel; the server enforces the same). The stages a program may
// move to from `current`: the later ones, and Cancelled only while Proposed or Ongoing.
export const nextStages = (current) => {
  if (current === 'cancelled') return [];
  const later = STAGE_FLOW.slice(STAGE_FLOW.indexOf(current) + 1);
  return ['proposed', 'ongoing'].includes(current) ? [...later, 'cancelled'] : later;
};
// …and for a project or activity (Proposed/Planned → Ongoing → Completed): the statuses its form
// may offer, starting with the one it has now
const WORK_FLOW = ['planned', 'ongoing', 'completed'];
export const statusChoices = (current) => {
  if (!current) return PROGRAM_STATUSES; // a new one
  if (current === 'cancelled') return ['cancelled'];
  const from = WORK_FLOW.slice(WORK_FLOW.indexOf(current));
  return ['planned', 'ongoing'].includes(current) ? [...from, 'cancelled'] : from;
};

// Is moving from `from` to `to` going back (only the Chairperson's correction, with a reason, may)?
export const isBackStage = (from, to) => !!to && to !== from && !nextStages(from).includes(to);
export const isBackStatus = (from, to) => !!from && !!to && to !== from && !statusChoices(from).includes(to);
