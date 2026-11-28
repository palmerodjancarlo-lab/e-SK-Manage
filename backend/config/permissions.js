// config/permissions.js
// One map of who may do what (audit F-15). A route asks for a permission key with `can('key')`
// instead of listing roles itself, so a change of rules is made here once, and the same map is
// what the permission tests check. The legacy role `admin` is treated as the SK Chairperson
// (middleware/authorize.js).
//
// Every route file uses this map (Phase 1: money, budget, reports; Phase 2: everything else).

const HEAD = ['admin', 'sk_chairperson']
const SYSADMIN = 'system_admin' // technical administrator, not an SK position (Phase 2)
const OFFICIALS = [...HEAD, 'sk_secretary', 'sk_treasurer', 'sk_kagawad']
const EVERYONE = [...OFFICIALS, 'kabataan']

const PERMISSIONS = {
  // Money
  'finance.view':            OFFICIALS,                       // funds, expenses, ledger
  'finance.record_receipt':  [...HEAD, 'sk_treasurer'],       // funds received (Treasurer keeps the fund records, F-17)
  'finance.verify_receipt':  [...HEAD, 'sk_treasurer'],       // the other person verifies (controller: never one's own; utils/twoPerson.js)
  'finance.edit_receipt':    HEAD,                            // describing details only (audit F-08)
  'finance.record_expense':  [...HEAD, 'sk_treasurer'],       // record an expense, attach its receipt
  'finance.approve':         [...HEAD, 'sk_treasurer'],       // approve or reject: the Chairperson others', the Treasurer the Chairperson's (F-10)
  'finance.reconcile':       HEAD,                            // recalculate saved totals (F-21)
  'finance.disburse':        [...HEAD, 'sk_treasurer'],       // record a payment (Disbursement Voucher) on an approved expense (F-06)
  // Donations (F-07): recorded by the Treasurer or Chairperson, accepted or declined by the Chairperson
  'donations.view':          OFFICIALS,
  'donations.record':        [...HEAD, 'sk_treasurer'],
  'donations.accept':        HEAD,
  'finance.void':            HEAD,                            // void a fund or expense, with a reason
  'finance.charge':          HEAD,                            // charge an expense to a program (approved ones: missing pieces only, F-09)
  // Annual Budget
  'budget.view':             OFFICIALS,
  'budget.prepare':          [...HEAD, 'sk_treasurer'],       // enter the figures (draft)
  'budget.approve':          HEAD,                            // mark approved, with the SK Resolution (audit F-05)
  'budget.reopen':           HEAD,                            // unlock a budget approved by mistake, with a reason
  // Adjustments to an approved budget (F-13): realignments and supplemental budgets
  'budget.adjust_request':   [...HEAD, 'sk_treasurer'],       // prepare a request (moves nothing)
  'budget.certify_funds':    ['sk_treasurer'],                // certify funds actually available (JMC §4.3.3.2.1)
  'budget.adjust_submit':    [...HEAD, 'sk_secretary'],       // record posting and submission for review (§4.3.3.3–4)
  'budget.adjust_decide':    HEAD,                            // record the SK's decision, the review result, and apply
  // What members see
  'transparency.view':       EVERYONE,
  'transparency.publish':    HEAD,                            // certify and publish statements; what members see
  'transparency.prepare':    [...HEAD, 'sk_treasurer', 'sk_secretary'], // prepare and review quarterly statements (§4.3.6.1)
  // Reports
  'reports.view':            OFFICIALS,
  'reports.prepare':         [...HEAD, 'sk_treasurer', 'sk_secretary'],
  'reports.reopen':          HEAD,                            // unlock a finalized report, copy kept (audit F-04)
  'reports.archive':         HEAD,
  'reports.assign':          HEAD,
  'reports.complete':        OFFICIALS,                       // mark one's own assignment done (checked in the controller)

  // Accounts, officials and terms (Phase 2). SYSADMIN is the technical administrator: accounts,
  // terms/handover and the audit trail only; never money, residency, points or SK work.
  'users.view':              [...HEAD, SYSADMIN],
  'accounts.manage':         [...HEAD, SYSADMIN],             // create SK accounts, edit details, activate, reset password, archive
  'officials.appoint':       HEAD,                            // KK member → Secretary/Treasurer/SK Member and back
  'residency.verify':        HEAD,                            // verify residency, open the private ID
  'terms.manage':            [...HEAD, SYSADMIN],             // terms, incoming officials, turnover
  'audit.view':              [...HEAD, SYSADMIN],
  'committees.manage':       HEAD,
  'settings.manage':         HEAD,                            // site settings, landing page

  // Programs (PPA)
  'ppa.view':                OFFICIALS,
  'ppa.manage':              HEAD,                            // create, budget, stage, projects, activities, archive
  'ppa.contribute':          OFFICIALS,                       // edit details / progress / files: the controller checks Secretary or committee head
  'ppa.photos':              OFFICIALS,
  'ppa.attendance':          OFFICIALS,
  'uploads.official':        OFFICIALS,                       // receipts, documents, program photos

  // Events, announcements, points
  'events.manage':           [...HEAD, 'sk_secretary', 'sk_kagawad'],
  'attendance.manage':       [...HEAD, 'sk_secretary'],
  'minutes.manage':          [...HEAD, 'sk_secretary'],
  'announcements.post':      [...HEAD, 'sk_secretary', 'sk_kagawad'], // SK Members edit only their own (controller)
  'announcements.pin':       [...HEAD, 'sk_secretary'],
  'registrations.view':      [...HEAD, 'sk_secretary', 'sk_kagawad'],
  'registrations.join':      ['kabataan'],
  'points.award':            [...HEAD, 'sk_secretary', 'sk_kagawad'],
  'rewards.manage':          [...HEAD, 'sk_secretary', 'sk_kagawad'],
  'rewards.redeem':          ['kabataan'],
  'avatar.use':              ['kabataan'],
  'suggestions.view':        OFFICIALS,
  'suggestions.review':      HEAD,
  // Members' questions about the budget (F-29)
  'questions.ask':           ['kabataan'],
  'questions.view':          EVERYONE,                        // members see only their own (controller)
  'questions.answer':        [...HEAD, 'sk_treasurer'],
  'archive.view':            OFFICIALS,                       // per-type rules in archiveController
  'archive.year_end':        HEAD,
}

// Does this user have the permission? (admin counts as the Chairperson)
const allows = (user, key) => {
  const roles = PERMISSIONS[key]
  if (!roles) throw new Error(`Unknown permission: ${key}`)
  const role = user?.role === 'admin' ? 'sk_chairperson' : user?.role
  return roles.includes(role) || roles.includes(user?.role)
}

module.exports = { PERMISSIONS, allows, HEAD, OFFICIALS, EVERYONE, SYSADMIN }
