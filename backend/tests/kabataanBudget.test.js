// ============================================================
// File:    kabataanBudget.test.js
// Test:    What kabataan see of the budget (SK Chairperson's request): the signed Annual Budget
//          copy when it is shown, and each public program's approved spending broken down by
//          object of expenditure — never the recorded fund totals.
// ============================================================

require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/AnnualBudget')
jest.mock('../models/Program')
jest.mock('../models/Expense')
jest.mock('../models/Setting')
jest.mock('../models/Fund')
jest.mock('../models/Project')
jest.mock('../models/BudgetAdjustment')
const AnnualBudget = require('../models/AnnualBudget')
const Program = require('../models/Program')
const Expense = require('../models/Expense')
const Setting = require('../models/Setting')
const Fund = require('../models/Fund')
const { getKabataanBudget } = require('../controllers/budgetController')

const P1 = '64b0000000000000000000a1'
const P2 = '64b0000000000000000000a2'
const lean = (v) => ({ select: () => ({ lean: () => Promise.resolve(v) }) })
const makeRes = () => {
  const res = httpMocks.createResponse()
  res.json = jest.fn((d) => { res._json = d; return res })
  res.status = jest.fn((c) => { res._status = c; return res })
  return res
}
const run = async () => { const res = makeRes(); await getKabataanBudget(httpMocks.createRequest({ user: { role: 'kabataan' }, query: { year: '2026' } }), res); return res }

beforeEach(() => {
  jest.clearAllMocks()
  // the members' overview reads the money flow; its own tests are in moneyFlow.test.js
  jest.spyOn(require('../utils/moneyFlow'), 'moneyFlow').mockResolvedValue({ programs: [] })
  require('../models/BudgetAdjustment').find = jest.fn().mockReturnValue({ select: () => ({ sort: () => ({ lean: () => Promise.resolve([]) }) }) })
  Setting.findOne = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve(null) }) }))
  Expense.find = jest.fn(() => ({ select: () => ({ sort: () => ({ limit: () => ({ lean: () => Promise.resolve([]) }) }) }) }))
  Program.find = jest.fn().mockReturnValue(lean([
    { _id: P1, title: 'Kabataan Basketball League', area: 'Sports', status: 'ongoing', fiscalYear: 2026 },
    { _id: P2, title: 'Tree Planting', area: 'Environment', status: 'ongoing', fiscalYear: 2026 },
  ]))
  Expense.aggregate = jest.fn().mockResolvedValue([
    { _id: { program: P1, object: '5-01-02-050' }, total: 1500, count: 2 },   // Honoraria (referee)
    { _id: { program: P1, object: '5-02-03-990' }, total: 3200, count: 1 },   // Other supplies (balls)
    { _id: { program: P1, object: '' }, total: 400, count: 1 },               // not itemised yet
    { _id: { program: null, object: '' }, total: 60, count: 1 },              // not charged to a program
  ])
})

test('each program shows its spending broken down by object of expenditure, biggest first', async () => {
  AnnualBudget.findOne = jest.fn().mockReturnValue(lean(null))
  const { _json: d } = await run()
  expect(d.programs).toHaveLength(1) // Tree Planting has no spending yet
  const p = d.programs[0]
  expect(p.title).toBe('Kabataan Basketball League')
  expect(p.spent).toBe(5100)
  expect(p.breakdown.map((x) => x.label)).toEqual(['Other Supplies and Materials Expenses', 'Honoraria', 'Not yet itemised'])
  expect(d.notCharged).toBe(60)
})

test('only approved, non-voided spending of public programs is counted', async () => {
  AnnualBudget.findOne = jest.fn().mockReturnValue(lean(null))
  await run()
  const match = Expense.aggregate.mock.calls[0][0][0].$match
  expect(match.status).toBe('approved')
  expect(match.isVoided).toBe(false)
  const progQuery = Program.find.mock.calls[0][0]
  expect(progQuery.showToKabataan).toEqual({ $ne: false })
})

test('the signed Annual Budget copy is included when uploaded and shown', async () => {
  AnnualBudget.findOne = jest.fn().mockReturnValue(lean({ status: 'approved', document: { name: 'Annual Budget FY 2026 (signed)', url: 'https://res.cloudinary.com/x/ab.pdf', uploadedAt: new Date(), showToKabataan: true } }))
  const { _json: d } = await run()
  expect(d.document).toEqual(expect.objectContaining({ url: 'https://res.cloudinary.com/x/ab.pdf', approved: true }))
})

test('the copy stays hidden when the Chairperson switched it off; the approved budget is shown, recorded fund totals never', async () => {
  AnnualBudget.findOne = jest.fn().mockReturnValue(lean({ status: 'approved', tenPercentShare: 480000, document: { url: 'https://res.cloudinary.com/x/ab.pdf', showToKabataan: false } }))
  const { _json: d } = await run()
  expect(d.document).toBeNull()
  // the SK's approved budget is always shown to members (no switch since 2026-11-28)
  expect(d.overview.budget).toMatchObject({ total: 480000, tenPercentShare: 480000 })
  // what was actually received and the cash balance are never returned
  expect(JSON.stringify(d)).not.toMatch(/totalFunds|balance/)
})


test('members see the year’s approved expenses with their receipts, unless the SK hides them', async () => {
  AnnualBudget.findOne = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve(null) }) }))
  Expense.find = jest.fn(() => ({ select: () => ({ sort: () => ({ limit: () => ({ lean: () => Promise.resolve([
    { _id: 'e1', title: 'Basketballs', amount: 3200, dateSpent: new Date('2026-03-02'), program: P1, receiptPhoto: 'https://res.cloudinary.com/demo/or-1.jpg', receiptNumber: 'OR 1', vendor: 'Sports Center' },
  ]) }) }) }) }))
  let res = await run()
  expect(res._json.showReceipts).toBe(true)
  expect(res._json.expenses[0]).toMatchObject({ title: 'Basketballs', program: 'Kabataan Basketball League', receipt: 'https://res.cloudinary.com/demo/or-1.jpg' })
  Setting.findOne = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve({ showReceipts: false }) }) }))
  res = await run()
  expect(res._json.expenses).toEqual([])
})


test('the money received is listed only when the Chairperson turns it on', async () => {
  AnnualBudget.findOne = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve(null) }) }))
  Fund.find = jest.fn(() => ({ select: () => ({ sort: () => ({ limit: () => ({ lean: () => Promise.resolve([
    { _id: 'f1', source: 'Barangay Tawiran — 10% share', sourceType: 'barangay_allocation', amount: 209642.25, dateReceived: new Date('2026-01-16'), purpose: 'SK Fund' },
  ]) }) }) }) }))
  let res = await run()
  expect(res._json.showFundsReceived).toBe(false)
  expect(res._json.received).toEqual([])
  expect(Fund.find).not.toHaveBeenCalled()
  Setting.findOne = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve({ showFundsReceived: true }) }) }))
  res = await run()
  expect(res._json.received[0]).toMatchObject({ source: 'Barangay Tawiran — 10% share', amount: 209642.25 })
})

// Members' overview (docs/UI_VISUALIZATION_PLAN.md §3.5): approved records only, nothing private
describe('member overview', () => {
  const Project = require('../models/Project')
  const BudgetAdjustment = require('../models/BudgetAdjustment')
  const flowMod = require('../utils/moneyFlow')
  const HIDDEN = '64b0000000000000000000a9'
  beforeEach(() => {
    AnnualBudget.findOne = jest.fn().mockReturnValue(lean({ status: 'approved', beginningBalance: 1000, tenPercentShare: 40000, otherReceipts: 0, supplements: [{ amount: 5000 }] }))
    jest.spyOn(flowMod, 'moneyFlow').mockResolvedValue({ programs: [
      { _id: P1, title: 'Kabataan Basketball League', stage: 'ongoing', allocated: 20000, obligated: 5100, disbursed: 3000, progress: 40 },
      { _id: HIDDEN, title: 'Hidden program', stage: 'proposed', allocated: 9000, obligated: 0, disbursed: 0, progress: null },
    ], mismatches: 3 })
    Project.find = jest.fn().mockReturnValue(lean([{ program: P1, title: 'Finals', allocatedBudget: 8000, status: 'planned' }]))
    BudgetAdjustment.find = jest.fn().mockReturnValue({ select: () => ({ sort: () => ({ lean: () => Promise.resolve([
      { _id: 'a1', type: 'realignment', lines: [{ fromProgram: HIDDEN, toProgram: P1, amount: 2000 }], skDecision: { resolutionNumber: '2026-07', resolutionDate: new Date('2026-06-01') }, applied: { at: new Date('2026-06-05') }, reason: 'internal reason' },
    ]) }) }) })
  })
  afterEach(() => jest.restoreAllMocks())

  test('approved budget with its sources, program money and progress, project budgets', async () => {
    Setting.findOne = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve({}) }) }))
    const { _json: d } = await run()
    const o = d.overview
    expect(o.budget).toMatchObject({ total: 46000, beginningBalance: 1000, tenPercentShare: 40000, supplements: 5000 })
    expect(o.programs.map((p) => p.title)).toEqual(['Kabataan Basketball League']) // only programs members can see
    expect(o.programs[0]).toMatchObject({ allocated: 20000, obligated: 5100, disbursed: 3000, progress: 40 })
    expect(o.programs[0].projects).toEqual([{ title: 'Finals', allocated: 8000, status: 'planned' }])
    expect(o).not.toHaveProperty('mismatches')
  })

  test('applied adjustments only, a hidden program unnamed, no reasons', async () => {
    const { _json: d } = await run()
    expect(BudgetAdjustment.find).toHaveBeenCalledWith({ fiscalYear: 2026, status: 'applied' })
    const a = d.overview.adjustments[0]
    expect(a).toMatchObject({ type: 'realignment', resolution: '2026-07', total: 2000 })
    expect(a.lines).toEqual([{ from: 'another program', to: 'Kabataan Basketball League', amount: 2000 }])
    expect(JSON.stringify(d.overview)).not.toContain('internal reason')
    expect(JSON.stringify(d.overview)).not.toContain('Hidden program')
  })

  test('budgets hidden by the Chairperson stay hidden', async () => {
    Setting.findOne = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve({ showProgramBudgets: false }) }) }))
    const { _json: d } = await run()
    expect(d.overview.budget.allocated).toBeNull()
    expect(d.overview.programs[0].allocated).toBeNull()
    expect(d.overview.programs[0].projects).toEqual([])
    expect(Project.find).not.toHaveBeenCalled()
  })

  test('the budget figure and its sources are always shown once the budget is approved', async () => {
    const { _json: d } = await run() // nothing set: no switch exists any more
    expect(d.overview.budget).toMatchObject({ total: 46000, tenPercentShare: 40000 })
    expect(d.overview.programs).toHaveLength(1)
  })

  test('a budget that is not approved shows nothing from the plan', async () => {
    AnnualBudget.findOne = jest.fn().mockReturnValue(lean({ status: 'draft', tenPercentShare: 40000 }))
    const { _json: d } = await run()
    expect(d.overview).toMatchObject({ approved: false, budget: null, programs: [], adjustments: [] })
  })
})
