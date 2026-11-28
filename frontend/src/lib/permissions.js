// lib/permissions.js — who can do what in e-SK Manage (the ISO evaluators: "specify which role is
// authorized"). Mirrors the server's rules (backend/routes/*); the server is what enforces them.
// Role keys: C = SK Chairperson, S = SK Secretary, T = SK Treasurer, M = SK Member (Kagawad),
// K = KK member. `assigned`: SK officers may do it only on the PPAs the Chairperson assigned them
// (or whose committee they head).
export const ROLE_COLUMNS = [
  { key: 'C', label: 'SK Chairperson' },
  { key: 'S', label: 'SK Secretary' },
  { key: 'T', label: 'SK Treasurer' },
  { key: 'M', label: 'SK Member' },
  { key: 'K', label: 'KK member' },
];

const row = (action, roles, assigned = false) => ({ action, roles, assigned });

export const PERMISSIONS = [
  { area: 'Accounts and people', rows: [
    row('Add SK officer accounts', 'C'),
    row('See the Member Registry (kabataan and officials)', 'CST'),
    row('Verify a member’s residency (ID)', 'C'),
    row('Reset a KK member’s password (never an official’s)', 'C'),
    row('Appoint a KK member as an SK official', 'C'),
    row('Set officials’ terms and keep the record of past councils', 'C'),
    row('Change their own email and password, and their name until it is verified', 'CSTMK'),
  ] },
  { area: 'Programs (PPAs)', rows: [
    row('Create a PPA; set its budget, who it is for and whether members see it', 'C'),
    row('Assign the officers who may update a PPA', 'C'),
    row('Change a PPA’s budget (with a reason, kept in its budget history)', 'C'),
    row('Move a PPA to another stage', 'C'),
    row('Edit details, post progress, attach files, remove (to the Archive)', 'C', true),
    row('Ask the Chairperson to move the stage', '', true),
    row('See every PPA, its progress, budget and funding', 'CSTM'),
    row('See PPAs once Ongoing, with what they used and their supporters', 'K'),
  ] },
  { area: 'Events and attendance', rows: [
    row('Create, edit and remove events; turn on the QR check-in', 'CSM'),
    row('Keep the attendance: mark members present, remove, download the sheets', 'CS'),
    row('Write meeting minutes', 'CS'),
    row('RSVP, volunteer, check in with the QR code, give feedback', 'K'),
  ] },
  { area: 'Money', rows: [
    row('Enter the Annual Budget figures', 'CT'),
    row('Record money received (funds), and link a donation to a PPA', 'C'),
    row('Record an expense and attach its receipt', 'CT'),
    row('Approve, reject or void an expense', 'C'),
    row('See all funds, expenses and the ledger', 'CSTM'),
    row('Choose what members see (program budgets, receipts, money received)', 'C'),
    row('See the published budget, receipts and supporters', 'K'),
  ] },
  { area: 'Plans and reports', rows: [
    row('Prepare the Annual Budget, Utilization, ABYIP and CBYDP', 'CST'),
    row('Assign who prepares a report, and by when', 'C'),
    row('Remove a saved report (to the Archive)', 'C'),
  ] },
  { area: 'Announcements, points and rewards', rows: [
    row('Post and edit announcements', 'CS'),
    row('Give points by award (leadership, active participation)', 'CSM'),
    row('Manage rewards and avatar items; release redeemed rewards', 'CSM'),
    row('Redeem rewards; buy and wear avatar items', 'K'),
  ] },
  { area: 'Suggestions', rows: [
    row('Send a suggestion (a project idea or where money should go)', 'CSTMK'),
    row('See everyone’s suggestions', 'CSTM'),
    row('Approve or decline a suggestion', 'C'),
  ] },
  { area: 'Archive and records', rows: [
    row('Restore what they removed', 'CSTM'),
    row('Delete for good; archive a finished year', 'C'),
    row('Read the Audit Logs', 'C'),
  ] },
];

// 'yes' | 'assigned' | 'no' for one role on one row
export const access = (r, col) => (r.roles.includes(col) ? 'yes' : r.assigned && ['S', 'T', 'M'].includes(col) ? 'assigned' : 'no');
