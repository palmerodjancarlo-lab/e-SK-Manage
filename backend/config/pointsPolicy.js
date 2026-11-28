// config/pointsPolicy.js
// Who can earn points. How many points each activity gives is in config/awardMatrix.js —
// every member earns the same amount (the SK's matrix: equal opportunity, no bonuses).

// Age from birthDate (null-safe)
function ageFrom(birthDate) {
  if (!birthDate) return null;
  const b = new Date(birthDate);
  if (Number.isNaN(b.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age--;
  return age;
}

// The Katipunan ng Kabataan is residents aged 15 to 30 (RA 10742 as amended by RA 11768; to be
// confirmed against the official text, docs/FINANCIAL_WORKFLOW_AUDIT.md §5). Past 30 a member is a
// former KK member: the account and history stay, but no new points are earned. SK officials are
// never affected by this (their term follows their appointment, not their age).
const KK_MAX_AGE = 30;
const isFormerKK = (user) => user?.role === 'kabataan' && (ageFrom(user.birthDate) ?? 0) > KK_MAX_AGE;

// Membership status shown in the Member Registry
function kkStatus(user) {
  if (!user) return 'unknown';
  if (user.role !== 'kabataan') return 'official';
  if (isFormerKK(user)) return 'former';
  if (user.isActive === false) return 'inactive';
  return user.idVerified ? 'active' : 'pending';
}

// Who can have points counted: an active kabataan whose residency is verified.
// `earning: true` (check-ins, awards) also refuses former KK members (past 30); they can still
// spend points they already earned. Returns { eligible, reason }.
function pointsEligibility(user, { earning = false } = {}) {
  if (!user || user.role !== 'kabataan') return { eligible: false, reason: 'Points are only for kabataan members.' };
  if (user.isActive === false) return { eligible: false, reason: 'This account is deactivated.' };
  if (earning && isFormerKK(user)) return { eligible: false, reason: `Over ${KK_MAX_AGE}: no longer a KK member, so no new points are earned. Earlier points stay.` };
  if (!user.idVerified) return { eligible: false, reason: 'Residency must be verified by the SK Chairperson first.' };
  return { eligible: true, reason: '' };
}

module.exports = { pointsEligibility, ageFrom, kkStatus, isFormerKK, KK_MAX_AGE };
