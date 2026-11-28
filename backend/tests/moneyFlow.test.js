// Test: dashboards and registers (Phase 8). Allocated → obligated → disbursed per program and in
// total; unpaid obligations; every percentage carries what it is a percentage of; registers come
// straight from the records with a stated total.
require('./setup')
jest.mock('../models/Program')
jest.mock('../models/Expense')
jest.mock('../models/Donation')
jest.mock('../models/BudgetAdjustment')
jest.mock('../models/AnnualBudget')
jest.mock('../utils/reconcile', () => ({ findDrift: jest.fn().mockResolvedValue([{ field: 'totalBudget' }]) }))
const Program = require('../models/Program')
const Expense = require('../models/Expense')
const Donation = require('../models/Donation')
const AnnualBudget = require('../models/AnnualBudget')
const { moneyFlow } = require('../utils/moneyFlow')
const { REGISTERS } = require('../controllers/registerController')

const chain = (v) => ({ select() { return this }, populate() { return this }, sort() { return this }, lean: async () => v })
const A = '64f3000000000000000000a1', B = '64f3000000000000000000b1'

beforeEach(() => {
  jest.clearAllMocks()
  AnnualBudget.findOne = jest.fn(() => chain(null))
  Program.find = jest.fn(() => chain([
    { _id: A, title: 'Liga', status: 'ongoing', budget: { mooe: 20000 } },
    { _id: B, title: 'Clean-up', status: 'proposed', budget: { mooe: 5000 } },
  ]))
  Expense.find = jest.fn(() => chain([
    { program: A, amount: 8000, paymentTracked: true, payments: [{ amount: 3000 }, { amount: 500, voided: true }] },
    { program: A, amount: 2000 }, // approved before payments were tracked: counts as paid
  ]))
})

test('allocated → obligated → disbursed, unpaid and uncommitted, per program and in total', async () => {
  const f = await moneyFlow(2026)
  const liga = f.programs.find((p) => p.title === 'Liga')
  expect(liga).toMatchObject({ allocated: 20000, obligated: 10000, disbursed: 5000, unpaid: 5000, uncommitted: 10000 })
  expect(f.total).toMatchObject({ allocated: 25000, obligated: 10000, disbursed: 5000, unpaid: 5000, uncommitted: 15000 })
  expect(f.mismatches).toBe(1)
})

test('every percentage says what it is a percentage of', async () => {
  const f = await moneyFlow(2026)
  expect(f.total.obligatedPct).toEqual({ value: 40, of: 'allocated', base: 25000 })
  expect(f.total.disbursedPct).toEqual({ value: 50, of: 'obligated', base: 10000 })
  const clean = f.programs.find((p) => p.title === 'Clean-up')
  expect(clean.disbursedPct).toEqual({ value: null, of: 'obligated', base: 0 }) // nothing obligated: no percentage, not 0%
})

test('the obligations register shows paid and unpaid per expense', async () => {
  Program.find = jest.fn(() => chain([{ _id: A }]))
  Expense.find = jest.fn(() => chain([
    { title: 'Jerseys', amount: 8000, paymentTracked: true, payments: [{ amount: 3000 }], program: { title: 'Liga' }, approvedAt: new Date() },
    { title: 'Balls', amount: 2000, program: { title: 'Liga' }, approvedAt: new Date() },
  ]))
  const rows = await REGISTERS.obligations(2026)
  expect(rows.map((r) => [r.title, r.paid, r.unpaid, r.status])).toEqual([
    ['Jerseys', 3000, 5000, 'Partly paid'],
    ['Balls', 2000, 0, 'Counted as paid (before payments were tracked)'],
  ])
})

test('the disbursements register lists each payment of the year by its voucher', async () => {
  Expense.find = jest.fn(() => chain([{ title: 'Jerseys', vendor: 'Sports Center', program: { title: 'Liga' }, payments: [
    { dvNumber: 'DV-1', date: new Date('2026-03-06T10:00:00+08:00'), amount: 3000, mode: 'check', reference: 'CHK 1' },
    { dvNumber: 'DV-0', date: new Date('2025-12-30T10:00:00+08:00'), amount: 100, mode: 'cash' },
    { dvNumber: 'DV-2', date: new Date('2026-04-01T10:00:00+08:00'), amount: 500, mode: 'cash', voided: true, voidReason: 'wrong DV' },
  ] }]))
  const rows = await REGISTERS.disbursements(2026)
  expect(rows.map((r) => [r.dvNumber, r.status])).toEqual([['DV-1', 'Paid'], ['DV-2', 'Voided: wrong DV']])
})

test('the donations register names the donor for officials, with acceptance and acknowledgement', async () => {
  Donation.find = jest.fn(() => chain([{ dateReceived: new Date(), donor: { name: 'Rural Bank', type: 'business' }, kind: 'cash', amount: 15000, status: 'accepted', acceptance: { reference: 'SK Res. 12' }, acknowledgement: { reference: 'AR 41' } }]))
  const rows = await REGISTERS.donations(2026)
  expect(rows[0]).toMatchObject({ donor: 'Rural Bank', kind: 'Cash', value: 15000, accepted: 'SK Res. 12', acknowledged: 'AR 41' })
})

// Dashboard charts (docs/UI_VISUALIZATION_PLAN.md): approved budget, monthly figures, physical progress
test('approved budget, unallocated, and both rates against the approved budget', async () => {
  AnnualBudget.findOne = jest.fn(() => chain({ status: 'approved', beginningBalance: 10000, tenPercentShare: 40000, otherReceipts: 0, supplements: [{ amount: 5000 }] }))
  const f = await moneyFlow(2026)
  expect(f.budget).toMatchObject({ status: 'approved', approved: 55000, unallocated: 30000 })
  expect(f.budget.disbursedOfBudget).toEqual({ value: 9.1, of: 'approved budget', base: 55000 })
  expect(f.budget.obligatedOfBudget).toEqual({ value: 18.2, of: 'approved budget', base: 55000 })
  expect(f.total.disbursedPct.of).toBe('obligated') // the Phase 8 rate is kept beside it
})

test('a budget that is not approved gives no approved figure and no rate', async () => {
  AnnualBudget.findOne = jest.fn(() => chain({ status: 'draft', tenPercentShare: 40000 }))
  const f = await moneyFlow(2026)
  expect(f.budget).toMatchObject({ status: 'draft', approved: null, unallocated: null })
  expect(f.budget.disbursedOfBudget.value).toBeNull()
})

test('monthly: obligated by approval date, disbursed by payment date (Manila time), other years apart', async () => {
  Expense.find = jest.fn(() => chain([
    { program: A, amount: 8000, approvedAt: new Date('2026-03-05T02:00:00Z'), paymentTracked: true,
      payments: [{ amount: 3000, date: new Date('2026-03-31T17:00:00Z') }, { amount: 1000, date: new Date('2027-01-10T02:00:00Z') }, { amount: 500, voided: true, date: new Date('2026-03-06') }] },
    { program: A, amount: 2000, dateSpent: new Date('2026-06-10T02:00:00Z') }, // before payments were tracked
  ]))
  const f = await moneyFlow(2026)
  const m = (n) => f.monthly[n - 1]
  expect(m(3)).toEqual({ month: 3, obligated: 8000, disbursed: 0 })
  expect(m(4)).toEqual({ month: 4, obligated: 0, disbursed: 3000 }) // 31 Mar 17:00 UTC = 1 Apr in Manila
  expect(m(6)).toEqual({ month: 6, obligated: 2000, disbursed: 2000 })
  expect(f.outsideYear).toBe(1000)
  const sum = (k) => f.monthly.reduce((s, x) => s + x[k], 0)
  expect(sum('obligated')).toBe(f.total.obligated)
  expect(sum('disbursed') + f.outsideYear).toBe(f.total.disbursed)
})

test('physical progress counts verified milestones only, and is null without milestones', async () => {
  Program.find = jest.fn(() => chain([
    { _id: A, title: 'Liga', status: 'ongoing', budget: { mooe: 20000 }, milestones: [{ weight: 40, verifiedAt: new Date() }, { weight: 60, doneAt: new Date() }] },
    { _id: B, title: 'Clean-up', status: 'proposed', budget: { mooe: 5000 } },
  ]))
  const f = await moneyFlow(2026)
  expect(f.programs.find((p) => p.title === 'Liga').progress).toBe(40)
  expect(f.programs.find((p) => p.title === 'Clean-up').progress).toBeNull()
})
