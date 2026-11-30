// Test: dashboards and Fund utilization. Budget → spent → left per program and in total (an approved
// expense is spent and paid: there is no separate payment step, 2026-11-29); every percentage carries
// what it is a percentage of; Fund utilization comes straight from the records with a stated total.
require('./setup')
jest.mock('../models/Program')
jest.mock('../models/Expense')
jest.mock('../models/Donation')
jest.mock('../models/AnnualBudget')
jest.mock('../models/Project')
jest.mock('../models/Activity')
jest.mock('../utils/reconcile', () => ({ findDrift: jest.fn().mockResolvedValue([{ field: 'totalBudget' }]) }))
const Program = require('../models/Program')
const Expense = require('../models/Expense')
const Donation = require('../models/Donation')
const AnnualBudget = require('../models/AnnualBudget')
const Project = require('../models/Project')
const Activity = require('../models/Activity')
const { moneyFlow } = require('../utils/moneyFlow')
const { REGISTERS } = require('../controllers/registerController')

const chain = (v) => ({ select() { return this }, populate() { return this }, sort() { return this }, lean: async () => v })
const A = '64f3000000000000000000a1', B = '64f3000000000000000000b1'

beforeEach(() => {
  jest.clearAllMocks()
  AnnualBudget.findOne = jest.fn(() => chain(null))
  Project.find = jest.fn(() => chain([]))
  Activity.find = jest.fn(() => chain([]))
  Program.find = jest.fn(() => chain([
    { _id: A, title: 'Liga', status: 'ongoing', budget: { mooe: 20000 } },
    { _id: B, title: 'Clean-up', status: 'proposed', budget: { mooe: 5000 } },
  ]))
  Expense.find = jest.fn(() => chain([
    { program: A, amount: 8000 },
    { program: A, amount: 2000 },
  ]))
})

test('budget → spent → left, per program and in total; no paid or unpaid figures', async () => {
  const f = await moneyFlow(2026)
  const liga = f.programs.find((p) => p.title === 'Liga')
  expect(liga).toMatchObject({ allocated: 20000, obligated: 10000, uncommitted: 10000 })
  expect(f.total).toMatchObject({ allocated: 25000, obligated: 10000, uncommitted: 15000 })
  expect(liga.disbursed).toBeUndefined()
  expect(f.total.unpaid).toBeUndefined()
  expect(f.mismatches).toBe(1)
})

test('every percentage says what it is a percentage of', async () => {
  const f = await moneyFlow(2026)
  expect(f.total.obligatedPct).toEqual({ value: 40, of: 'allocated', base: 25000 })
  const clean = f.programs.find((p) => p.title === 'Clean-up')
  expect(clean.obligatedPct).toEqual({ value: 0, of: 'allocated', base: 5000 })
})

test("Fund utilization lists the year's approved expenses, the same set the dashboard counts", async () => {
  Program.find = jest.fn(() => chain([{ _id: A }]))
  Expense.find = jest.fn(() => chain([
    { title: 'Jerseys', amount: 8000, program: { title: 'Liga' }, approvedAt: new Date('2026-03-06T10:00:00+08:00'), receiptNumber: '0912', approvedBy: { firstName: 'Ana', lastName: 'Cruz' } },
    { title: 'Office supplies', amount: 700, program: null, approvedAt: new Date('2026-05-01T10:00:00+08:00') },
  ]))
  const rows = await REGISTERS.expenses(2026)
  expect(rows.map((r) => [r.title, r.amount, r.program, r.receiptNumber, r.approvedBy])).toEqual([
    ['Jerseys', 8000, 'Liga', '0912', 'Ana Cruz'],
    ['Office supplies', 700, 'Not charged to a program', '', ''],
  ])
  const q = Expense.find.mock.calls[0][0]
  expect(q).toMatchObject({ status: 'approved', isVoided: false })
  expect(q.$or[0]).toEqual({ program: { $in: [A] } })
  expect(q.$or[1].program).toBeNull()
  expect(REGISTERS.disbursements).toBeUndefined()
  expect(REGISTERS.adjustments).toBeUndefined()
})

test('the donations list names the donor for officials, with acceptance and acknowledgement', async () => {
  Donation.find = jest.fn(() => chain([{ dateReceived: new Date(), donor: { name: 'Rural Bank', type: 'business' }, kind: 'cash', amount: 15000, status: 'accepted', acceptance: { reference: 'SK Res. 12' }, acknowledgement: { reference: 'AR 41' } }]))
  const rows = await REGISTERS.donations(2026)
  expect(rows[0]).toMatchObject({ donor: 'Rural Bank', kind: 'Cash', value: 15000, accepted: 'SK Res. 12', acknowledged: 'AR 41' })
})

// Dashboard charts (docs/UI_VISUALIZATION_PLAN.md): approved budget, monthly figures, physical progress
test('approved budget, unallocated, and the spent rate against the approved budget', async () => {
  AnnualBudget.findOne = jest.fn(() => chain({ status: 'approved', beginningBalance: 10000, tenPercentShare: 40000, otherReceipts: 0, supplements: [{ amount: 5000 }] }))
  const f = await moneyFlow(2026)
  expect(f.budget).toMatchObject({ status: 'approved', approved: 55000, unallocated: 30000 })
  expect(f.budget.obligatedOfBudget).toEqual({ value: 18.2, of: 'approved budget', base: 55000 })
  expect(f.budget.disbursedOfBudget).toBeUndefined()
})

test('a budget that is not approved gives no approved figure and no rate', async () => {
  AnnualBudget.findOne = jest.fn(() => chain({ status: 'draft', tenPercentShare: 40000 }))
  const f = await moneyFlow(2026)
  expect(f.budget).toMatchObject({ status: 'draft', approved: null, unallocated: null })
  expect(f.budget.obligatedOfBudget.value).toBeNull()
})

test('monthly: spent by approval date (Manila time), other years apart', async () => {
  Expense.find = jest.fn(() => chain([
    { program: A, amount: 8000, approvedAt: new Date('2026-03-31T17:00:00Z') }, // 1 Apr in Manila
    { program: A, amount: 2000, dateSpent: new Date('2026-06-10T02:00:00Z') },  // no approval date: its date
    { program: A, amount: 1000, approvedAt: new Date('2027-01-10T02:00:00Z') },  // approved in another year
  ]))
  const f = await moneyFlow(2026)
  const m = (n) => f.monthly[n - 1]
  expect(m(3)).toEqual({ month: 3, obligated: 0 })
  expect(m(4)).toEqual({ month: 4, obligated: 8000 })
  expect(m(6)).toEqual({ month: 6, obligated: 2000 })
  expect(f.outsideYear).toBe(1000)
  expect(f.monthly.reduce((s, x) => s + x.obligated, 0) + f.outsideYear).toBe(f.total.obligated)
})

test('physical progress comes from completed activities, projects weighted by their budget', async () => {
  Project.find = jest.fn(() => chain([
    { _id: 'j1', program: A, status: 'ongoing', allocatedBudget: 15000 },
    { _id: 'j2', program: A, status: 'ongoing', allocatedBudget: 5000 },
  ]))
  Activity.find = jest.fn(() => chain([
    { project: 'j1', status: 'completed' }, { project: 'j1', status: 'planned' }, // 50%
    { project: 'j2', status: 'completed' }, { project: 'j2', status: 'cancelled' }, // 100%
  ]))
  const f = await moneyFlow(2026)
  // 15000/20000 × 50 + 5000/20000 × 100 = 62.5
  expect(f.programs.find((p) => p.title === 'Liga')).toMatchObject({ progress: 62.5, progressBasis: 'budget' })
})

test('without projects: verified milestones only, and null without milestones', async () => {
  Program.find = jest.fn(() => chain([
    { _id: A, title: 'Liga', status: 'ongoing', budget: { mooe: 20000 }, milestones: [{ weight: 40, verifiedAt: new Date() }, { weight: 60, doneAt: new Date() }] },
    { _id: B, title: 'Clean-up', status: 'proposed', budget: { mooe: 5000 } },
  ]))
  const f = await moneyFlow(2026)
  expect(f.programs.find((p) => p.title === 'Liga').progress).toBe(40)
  expect(f.programs.find((p) => p.title === 'Clean-up').progress).toBeNull()
})

// Every page counts the same spending (2026-11-29). Money isn't moved between programs during the
// year: a program cancelled after approval keeps its whole budget (what it didn't use becomes
// savings); one cancelled while Proposed gives it back.
test("cancelled programs and uncharged spending in the year's totals", async () => {
  const C = '64f3000000000000000000c1', D = '64f3000000000000000000d1'
  const approvedThenCancelled = [{ from: '', to: 'proposed' }, { from: 'proposed', to: 'ongoing' }, { from: 'ongoing', to: 'cancelled' }]
  Program.find = jest.fn(() => chain([
    { _id: A, title: 'Liga', status: 'ongoing', budget: { mooe: 20000 } },
    { _id: B, title: 'Clean-up', status: 'cancelled', budget: { mooe: 5000 }, statusHistory: [{ from: '', to: 'proposed' }, { from: 'proposed', to: 'cancelled' }] }, // never approved: gives it back
    { _id: C, title: 'Livelihood', status: 'cancelled', budget: { mooe: 50000 }, statusHistory: approvedThenCancelled },          // ₱3,000 spent before cancelling
    { _id: D, title: 'Fun run', status: 'cancelled', budget: { mooe: 8000 }, statusHistory: approvedThenCancelled },              // nothing spent
  ]))
  Expense.find = jest.fn(() => chain([
    { program: A, amount: 8000, budgetClass: 'mooe', approvedAt: new Date('2026-03-01T10:00:00+08:00') },
    { program: C, amount: 3000, budgetClass: 'mooe', approvedAt: new Date('2026-04-01T10:00:00+08:00') },
    { program: null, amount: 700, budgetClass: 'mooe', approvedAt: new Date('2026-05-01T10:00:00+08:00') },
  ]))
  const f = await moneyFlow(2026)
  expect(f.programs.map((p) => [p.title, p.allocated, p.obligated])).toEqual([['Livelihood', 50000, 3000], ['Liga', 20000, 8000], ['Fun run', 8000, 0]])
  expect(f.total).toMatchObject({ allocated: 78000, obligated: 11700, notCharged: { obligated: 700 } })
})
