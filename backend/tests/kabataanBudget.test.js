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
const AnnualBudget = require('../models/AnnualBudget')
const Program = require('../models/Program')
const Expense = require('../models/Expense')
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

test('the copy stays hidden when the Chairperson switched it off; fund totals are never returned', async () => {
  AnnualBudget.findOne = jest.fn().mockReturnValue(lean({ status: 'approved', tenPercentShare: 480000, document: { url: 'https://res.cloudinary.com/x/ab.pdf', showToKabataan: false } }))
  const { _json: d } = await run()
  expect(d.document).toBeNull()
  expect(JSON.stringify(d)).not.toMatch(/480000|tenPercentShare|totalFunds|balance/)
})
