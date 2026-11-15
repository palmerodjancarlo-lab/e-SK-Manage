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

// Who can have points counted: an active kabataan whose residency is verified.
// Returns { eligible, reason }.
function pointsEligibility(user) {
  if (!user || user.role !== 'kabataan') return { eligible: false, reason: 'Points are only for kabataan members.' };
  if (user.isActive === false) return { eligible: false, reason: 'This account is deactivated.' };
  if (!user.idVerified) return { eligible: false, reason: 'Residency must be verified by the SK Chairperson first.' };
  return { eligible: true, reason: '' };
}

module.exports = { pointsEligibility, ageFrom };
