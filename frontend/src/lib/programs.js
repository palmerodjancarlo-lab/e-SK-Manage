// Shared look for SK programs (PPAs) across the consoles and the kabataan portal.
import { Users, HeartPulse, Briefcase, GraduationCap, Leaf, Trophy, ShieldHalf, Shapes } from 'lucide-react';

// Projects and activities keep a simple status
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

// Status/stage = a coloured dot + the word (never colour alone)
export const STATUS_DOT = {
  planned: 'bg-info', ongoing: 'bg-warning', completed: 'bg-success', cancelled: 'bg-danger',
  proposed: 'bg-info', implemented: 'bg-success', liquidated: 'bg-primary',
};
export const statusLabel = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Planned');
// What members (and the public site) read: plain words instead of the accounting terms
const MEMBER_STAGE = { implemented: 'Carried out', liquidated: 'Accounts closed', completed: 'Carried out' };
export const memberStageLabel = (s) => MEMBER_STAGE[s] || statusLabel(s);
