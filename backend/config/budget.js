// config/budget.js
// The SK's budget rules and the lists behind the program and expense dropdowns.
// Sources: the SK Tawiran Annual Budget F.Y. 2026, the barangay chart of accounts
// (photos sent by the SK), the SK Chairperson's explanations, and the pre-defense panel.

// Budget classes (expenditure classes). Every appropriation and every expense is one of these.
const CLASSES = [
  { key: 'ps', field: 'personnelServices', label: 'Personal Services (PS)',
    definition: 'Honoraria and other authorized compensation of SK officials. Limited to 25% of the funds available for the year.',
    examples: 'Honoraria of SK officials' },
  { key: 'mooe', field: 'mooe', label: 'Maintenance and Other Operating Expenses (MOOE)',
    definition: 'Allowable day-to-day operating costs that are not fixed assets — usually lower-priced and used up.',
    examples: 'Office and program supplies, food, training, travel and transportation, fuel, venue rental, printing, prizes, membership dues' },
  { key: 'co', field: 'capitalOutlay', label: 'Capital Outlay (CO)',
    definition: 'Fixed, tangible assets that last more than a year — usually higher-priced, like equipment, furniture and buildings.',
    examples: 'Air conditioning unit, sports equipment set, computers, furniture, construction or improvement of the SK office' },
]
const CLASS_KEYS = CLASSES.map((c) => c.key)
const classOf = (key) => CLASSES.find((c) => c.key === key) || null

// Personal Services may not exceed 25% of the funds available for the year
// (the SK's FY 2026 Annual Budget appropriates exactly 25%: ₱104,821.13 of ₱419,284.50).
const PS_CAP = 0.25

// Objects of expenditure — account titles and codes. Codes are copied from the barangay chart of
// accounts the SK sent; titles the SK's Annual Budget uses but whose codes are not in those photos
// are listed without a code (to be filled from the accounting book).
const ACCOUNTS = [
  // Personal Services
  { code: '5-01-02-050', title: 'Honoraria', cls: 'ps' },
  { code: '5-01-02-990', title: 'Other Bonuses and Allowances', cls: 'ps' },
  // MOOE
  { code: '5-02-01-010', title: 'Travelling Expenses - Local', cls: 'mooe' },
  { code: '5-02-02-010', title: 'Training Expenses', cls: 'mooe' },
  { code: '5-02-03-010', title: 'Office Supplies Expenses', cls: 'mooe' },
  { code: '5-02-03-030', title: 'Welfare Goods Expenses', cls: 'mooe' },
  { code: '5-02-03-040', title: 'Drugs and Medicines Expenses', cls: 'mooe' },
  { code: '5-02-03-050', title: 'Fuel, Oil and Lubricant Expenses', cls: 'mooe' },
  { code: '5-02-03-990', title: 'Other Supplies and Materials Expenses', cls: 'mooe' },
  { code: '', title: 'Transportation and Delivery Expenses', cls: 'mooe' },
  { code: '', title: 'Repairs and Maintenance', cls: 'mooe' },
  { code: '', title: 'Fidelity Bond Premiums', cls: 'mooe' },
  { code: '', title: 'Advertising Expenses', cls: 'mooe' },
  { code: '', title: 'Rent/Lease Expenses', cls: 'mooe' },
  { code: '', title: 'Membership Dues and Contributions to Organizations', cls: 'mooe' },
  { code: '', title: 'Donations', cls: 'mooe' },
  { code: '', title: 'Bank Charges', cls: 'mooe' },
  { code: '', title: 'Other Maintenance and Operating Expenses', cls: 'mooe' },
  // Capital Outlay
  { code: '1-07-02-990', title: 'Other Land Improvements', cls: 'co' },
  { code: '1-07-04-010', title: 'Buildings', cls: 'co' },
  { code: '1-07-04-990', title: 'Other Structures', cls: 'co' },
  { code: '1-07-05-020', title: 'Office Equipment', cls: 'co' },
  { code: '1-07-05-030', title: 'Information and Communication Technology Equipment', cls: 'co' },
  { code: '1-07-05-040', title: 'Communication Equipment', cls: 'co' },
  { code: '1-07-05-060', title: 'Disaster Response and Rescue Equipment', cls: 'co' },
  { code: '1-07-05-080', title: 'Sports Equipment', cls: 'co' },
  { code: '1-07-05-990', title: 'Other Machinery and Equipment', cls: 'co' },
  { code: '1-07-07-010', title: 'Furniture and Fixtures', cls: 'co' },
  { code: '1-07-07-020', title: 'Books', cls: 'co' },
  { code: '1-07-10-030', title: 'Construction in Progress - Buildings and Other Structures', cls: 'co' },
  { code: '1-07-99-990', title: 'Other Property, Plant and Equipment', cls: 'co' },
].map((a) => ({ ...a, key: a.code || a.title }))

// An expense's object of expenditure is stored as the account's key (its code, or its title when it has none)
const accountOf = (key) => ACCOUNTS.find((a) => a.key === key) || null

// Program groups used in the SK's Annual Budget and ABYIP (the "area" of a PPA)
const AREAS = [
  'General Administration Program',
  'Equitable Access to Quality Education',
  'Sports Development (Health and Anti-Drug Abuse)',
  'Youth Employment and Livelihood',
  'Environmental Protection',
  'Climate Change Adaptation',
  'Capacity Building',
  'Gender Sensitivity',
]

// Program stages (the SK Chairperson's progress basis, replacing a typed percentage)
const STAGES = [
  { key: 'proposed',    label: 'Proposed',    description: 'In the plan. Becomes Ongoing once its supporting document (proposal, resolution or approved budget) is attached.' },
  { key: 'ongoing',     label: 'Ongoing',     description: 'Being carried out.' },
  { key: 'implemented', label: 'Completed',   description: 'Carried out and finished.' }, // key kept as saved; shown as Completed
  { key: 'liquidated',  label: 'Liquidated',  description: 'All its expenses are accounted for — none is still waiting for approval.' },
  { key: 'cancelled',   label: 'Cancelled',   description: 'Will not be carried out. Its appropriation no longer counts.' },
]
const STAGE_KEYS = STAGES.map((s) => s.key)
// The expense's simple category (supplies, transportation …) that follows its account (same as the
// expense form's lib/accountsPlain.js), so the breakdown by category stays right when it is set later
const CATEGORY_OF_ACCOUNT = {
  Honoraria: 'honorarium', 'Other Bonuses and Allowances': 'honorarium',
  'Travelling Expenses - Local': 'transportation', 'Transportation and Delivery Expenses': 'transportation', 'Fuel, Oil and Lubricant Expenses': 'transportation',
  'Rent/Lease Expenses': 'venue', 'Advertising Expenses': 'printing',
  'Office Supplies Expenses': 'supplies', 'Other Supplies and Materials Expenses': 'supplies', 'Welfare Goods Expenses': 'supplies', 'Drugs and Medicines Expenses': 'supplies',
}
const categoryForAccount = (a) => (!a ? '' : a.cls === 'co' ? 'equipment' : CATEGORY_OF_ACCOUNT[a.title] || 'other')
// The word shown for a stage (e.g. implemented → Completed)
const stageLabel = (key) => STAGES.find((s) => s.key === key)?.label || key
// Programs saved before the stages used these words
const LEGACY_STAGE = { planned: 'proposed', completed: 'implemented' }
const normalizeStage = (s) => LEGACY_STAGE[s] || (STAGE_KEYS.includes(s) ? s : 'proposed')
// Kabataan see a program only once it is under way (the SK: not while it is still a plan)
const PUBLIC_STAGES = ['ongoing', 'implemented', 'liquidated', 'completed']

// Who a PPA is for (the panel: categorize beneficiaries, with an open-age option)
const BENEFICIARY_GROUPS = [
  'All KK members (15–30)',
  'In-school youth',
  'Out-of-school youth',
  'Working youth',
  'Youth with specific needs (PWD, indigenous, etc.)',
  'SK officials',
]

// Person Responsible choices besides the committees the Chairperson keeps
const OFFICER_RESPONSIBLE = ['SK Chairperson', 'SK Secretary', 'SK Treasurer', 'SK Member']

// Committees the SK Chairperson named in the meeting, plus Infrastructure from the SK's papers.
// Only used to start the list; the Chairperson edits it.
const DEFAULT_COMMITTEES = ['Committee on Education', 'Committee on Sports', 'Committee on Health', 'Committee on Infrastructure']

const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? require('../utils/money').round(n) : 0 }
// Not more than 15% of the SK fund for the mandatory and continuing training fund (JMC No. 1 s. 2025 §4.3.4.2.4)
const TRAINING_CAP = 0.15
// A program's appropriation by class, and the total
// Capital Outlay is only for equipment and other assets worth ₱50,000 or more (the SK's rule, from the
// evaluators). Both each CO expense and a program's CO budget must reach it; cheaper items are
// recorded under MOOE (Supplies & activities).
const CO_MIN = 50000
const pesoText = (n) => `₱${Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const coExpenseError = (cls, amount) => (cls === 'co' && Number(amount) > 0 && Number(amount) < CO_MIN
  ? `Equipment (Capital Outlay) is only for items worth ${pesoText(CO_MIN)} or more. This one is ${pesoText(amount)}: choose “Supplies and materials” (under Supplies & activities) instead.`
  : null)
const coBudgetError = (budget) => {
  const co = num(budget && budget.capitalOutlay)
  return co > 0 && co < CO_MIN
    ? `The Equipment (Capital Outlay) budget must be ${pesoText(CO_MIN)} or more, or left at zero. Put cheaper items under Supplies & activities (MOOE).`
    : null
}

const appropriationOf = (p) => {
  const b = (p && p.budget) || {}
  const out = { ps: num(b.personnelServices), mooe: num(b.mooe), co: num(b.capitalOutlay) }
  out.total = require('../utils/money').sum([out.ps, out.mooe, out.co])
  return out
}

module.exports = {
  CLASSES, CLASS_KEYS, classOf, PS_CAP, ACCOUNTS, accountOf, AREAS,
  STAGES, STAGE_KEYS, LEGACY_STAGE, normalizeStage, stageLabel, PUBLIC_STAGES, categoryForAccount,
  BENEFICIARY_GROUPS, OFFICER_RESPONSIBLE, DEFAULT_COMMITTEES, appropriationOf, num,
  CO_MIN, coExpenseError, coBudgetError, TRAINING_CAP,
}
