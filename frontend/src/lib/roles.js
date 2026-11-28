// Central role model — mirrors the backend User ROLES enum.
// 'admin' is legacy and treated identically to sk_chairperson (the head).

export const ROLES = {
  ADMIN: 'admin',
  CHAIR: 'sk_chairperson',
  SECRETARY: 'sk_secretary',
  TREASURER: 'sk_treasurer',
  KAGAWAD: 'sk_kagawad',
  KABATAAN: 'kabataan',
  SYSTEM_ADMIN: 'system_admin', // technical administrator: accounts, terms, handover, audit logs
};

export const HEAD_ROLES = [ROLES.ADMIN, ROLES.CHAIR];
export const OFFICER_ROLES = [ROLES.SECRETARY, ROLES.TREASURER, ROLES.KAGAWAD];
export const SK_ROLES = [...HEAD_ROLES, ...OFFICER_ROLES];
// Who opens the Head Console. The technical administrator sees only SYSADMIN_PAGES there.
export const CONSOLE_ROLES = [...HEAD_ROLES, ROLES.SYSTEM_ADMIN];
export const SYSADMIN_PAGES = ['council', 'users', 'create-sk', 'logs', 'settings'];

export const isHead = (role) => HEAD_ROLES.includes(role);
export const isOfficer = (role) => OFFICER_ROLES.includes(role);
export const isKabataan = (role) => role === ROLES.KABATAAN;
export const isSysadmin = (role) => role === ROLES.SYSTEM_ADMIN;

const LABELS = {
  admin: 'SK Chairperson',
  sk_chairperson: 'SK Chairperson',
  sk_secretary: 'SK Secretary',
  sk_treasurer: 'SK Treasurer',
  sk_kagawad: 'SK Member', // called SK Kagawad before; the SK uses "SK Member"
  kabataan: 'Kabataan',
  system_admin: 'Technical administrator',
};

export const roleLabel = (role) => LABELS[role] || 'Member';

// Where each role lands after signing in.
export const homePath = (role) => {
  if (HEAD_ROLES.includes(role)) return '/admin';
  if (role === ROLES.SYSTEM_ADMIN) return '/admin/council';
  if (OFFICER_ROLES.includes(role)) return '/sk';
  return '/kabataan';
};
