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

// assigned: the roles that may do it only when given the job (a PPA the Chairperson assigned them,
// or an event's attendance they were asked to keep); true means the Secretary, Treasurer and SK Members
const row = (action, roles, assigned = '') => ({ action, roles, assigned: assigned === true ? 'STM' : assigned || '' });

// Checked against backend/config/permissions.js and the controllers' own rules (Dec 1, 2026)
export const PERMISSIONS = [
  { area: 'Accounts and people', rows: [
    row('Add SK officer accounts (one at a time or in bulk)', 'C'),
    row('See the Member Registry (kabataan and officials)', 'CST'),
    row('Verify a member’s residency (ID)', 'C'),
    row('Correct a person’s name, contact number, address or position', 'C'),
    row('Reset a KK member’s password (never an official’s)', 'C'),
    row('Appoint a KK member as an SK official, or end an appointment', 'C'),
    row('Set officials’ terms and keep the record of past councils', 'C'),
    row('Change their own email, password, photo and contact details', 'CSTMK'),
    row('Correct their own name until their residency is verified', 'K'),
  ] },
  { area: 'Programs, projects and activities', rows: [
    row('Create a PPA; set who it is for and whether members see it', 'C'),
    row('Change a PPA’s budget (with a reason, kept in its budget history)', 'CT'),
    row('Move a PPA to another stage, or cancel it with a reason', 'C'),
    row('Add projects and activities (the Secretary’s wait for the Chairperson’s approval)', 'CS'),
    row('Approve or send back the Secretary’s projects and activities', 'C'),
    row('Edit the details of an approved project or activity (not its budget or status)', 'CS'),
    row('Change a project’s allocated budget or an activity’s estimated cost', 'CT'),
    row('Change a project’s or activity’s status', 'C'),
    row('Choose a PPA’s Person responsible (an SK committee or an officer)', 'CS'),
    row('Keep the list of SK committees and who heads each one', 'C'),
    row('Post progress updates and attach files (the official responsible, or the head of the committee responsible)', 'CS', 'TM'),
    row('Move a PPA, project or activity to the Archive', 'C'),
    row('See every PPA, its progress, budget and spending', 'CSTM'),
    row('See PPAs once Ongoing, with what they used and their supporters', 'K'),
  ] },
  { area: 'Events and attendance', rows: [
    row('Create, edit and remove events; turn on the QR check-in', 'CSM'),
    row('Keep the attendance of events and program activities: mark members present, remove, download the sheets', 'CS', 'M'),
    row('Ask an SK Member to take the attendance at an event or a program activity', 'CS'),
    row('See the participation history: who attended which events and activities, and each member’s record', 'CSTM'),
    row('Write meeting minutes', 'CS'),
    row('RSVP, volunteer, check in with the QR code, give feedback', 'K'),
  ] },
  { area: 'Money', rows: [
    row('Enter the Annual Budget figures', 'CT'),
    row('Approve the Annual Budget (with the SK Resolution)', 'C'),
    row('Record money received (funds) with its proof', 'CT'),
    row('Verify money received (never one’s own)', 'CT'),
    row('Record an expense with its receipt (also from a project’s page)', 'CT'),
    row('Approve or reject an expense: the Chairperson others’, the Treasurer the Chairperson’s', 'CT'),
    row('Void a fund or an expense, with a reason', 'C'),
    row('Record donations; the Chairperson accepts or declines them', 'CT'),
    row('See all funds, expenses and the ledger', 'CSTM'),
    row('Answer members’ questions about the budget', 'CT'),
    row('See the published budget, receipts and supporters; ask about the budget', 'K'),
  ] },
  { area: 'Plans and reports', rows: [
    row('Prepare the Annual Budget, Fund Utilization, ABYIP and CBYDP', 'CT'),
    row('Prepare the Accomplishment Report', 'CS'),
    row('Read the saved reports', 'CSTM'),
    row('Assign who prepares a report, and by when', 'C'),
    row('Reopen a finalized report or remove one (to the Archive)', 'C'),
  ] },
  { area: 'Transparency', rows: [
    row('See “What members see”: the members’ Budget and Programs pages', 'CSTM'),
  ] },
  { area: 'Announcements, points and rewards', rows: [
    row('Post and edit announcements (an SK Member only their own)', 'CSM'),
    row('Give points by award (leadership, active participation)', 'CSM'),
    row('See members’ points and award levels', 'CSTM'),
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
    row('Read the Audit Logs; download all the records (Export data)', 'C'),
  ] },
  { area: 'Maintenance', rows: [
    row('Keep the lists: sitios, program categories, beneficiary groups, activity and event types, announcement categories', 'C'),
    row('Run the System check and recalculate the saved totals', 'C'),
  ] },
];

// 'yes' | 'assigned' | 'no' for one role on one row
export const access = (r, col) => (r.roles.includes(col) ? 'yes' : r.assigned.includes(col) ? 'assigned' : 'no');
