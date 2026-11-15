// ============================================================
// File:    annualBudgetReport.test.js
// Test:    The SK Annual Budget document (Parts I–IV) and the ABYIP's totals, using
//          figures from the SK's signed FY 2026 Annual Budget. (The Annual Budget replaced
//          the old Financial report.)
// ============================================================

require('./setup')
const httpMocks = require('node-mocks-http')

jest.mock('../models/Program')
jest.mock('../models/AnnualBudget')
jest.mock('../models/User')
jest.mock('../models/Fund')

const Program = require('../models/Program')
const AnnualBudget = require('../models/AnnualBudget')
const User = require('../models/User')
const Fund = require('../models/Fund')
const { getAnnualBudgetPrefill, getAbyipPrefill } = require('../controllers/reportController')

const chair = { _id: 'c1', firstName: 'Jhustin', lastName: 'Rodil', role: 'sk_chairperson' }
const makeReq = (query = {}) => httpMocks.createRequest({ query, user: chair })
const makeRes = () => {
  const res = httpMocks.createResponse()
  res.json = jest.fn((d) => { res._json = d; return res })
  res.status = jest.fn((c) => { res._status = c; return res })
  return res
}
const chain = (v) => { const o = { sort: () => o, lean: () => o, populate: () => o, select: () => o, then: (a, b) => Promise.resolve(v).then(a, b) }; return o }

const GA = 'General Administration Program'
const PPAS = [
  { _id: 'p1', title: 'Honoraria', area: GA, referenceCode: '5-01-02-050', budget: { personnelServices: 104821.13 }, expectedResults: 'SK Officials are motivated' },
  { _id: 'p2', title: 'Office Supplies Expenses', area: GA, referenceCode: '5-02-03-010', budget: { mooe: 23000 } },
  { _id: 'p3', title: 'Purchase of 1 unit Air Conditioning Unit', area: GA, referenceCode: '1-07-05-020', budget: { capitalOutlay: 47200 } },
  { _id: 'p4', title: 'Table Games Tournament', area: 'Sports Development (Health and Anti-Drug Abuse)', budget: { mooe: 9300 } },
  { _id: 'p5', title: 'School Supplies', area: 'Equitable Access to Quality Education', budget: { mooe: 32000 } },
]

beforeEach(() => {
  jest.clearAllMocks()
  AnnualBudget.findOne = jest.fn(() => chain({ fiscalYear: 2026, beginningBalance: 0, tenPercentShare: 419284.5, otherReceipts: 0, status: 'approved' }))
  Program.find = jest.fn(() => chain(PPAS))
  User.findOne = jest.fn(({ role }) => chain(
    role === 'sk_treasurer' ? { firstName: 'Dianne', lastName: 'Mantala' }
      : role === 'sk_secretary' ? { firstName: 'Rovelyn', lastName: 'Moralde' }
        : { firstName: 'Jhustin', lastName: 'Rodil' }))
})

describe('Annual Budget document', () => {
  test('Parts I–IV add up and the ending balance is funds available less the expenditure program', async () => {
    const res = makeRes()
    await getAnnualBudgetPrefill(makeReq({ year: '2026' }), res)
    const d = res._json
    expect(d.receipts.totalAvailable).toBe(419284.5)
    expect(d.receipts.beginningBalance).toBe('') // blank, as on the SK's form
    expect(d.generalAdmin.total).toBe(175021.13)
    expect(d.youth.total).toBe(41300)
    expect(d.totalExpenditure).toBe(216321.13)
    expect(d.endingBalance).toBe(202963.37)
  })

  test('a PPA sits on its account line; one named after the account fills the line itself', async () => {
    const res = makeRes()
    await getAnnualBudgetPrefill(makeReq({ year: '2026' }), res)
    const [ps, mooe, co] = res._json.generalAdmin.classes
    const hon = ps.lines.find((l) => l.title === 'Honoraria')
    expect(hon.amount).toBe(104821.13)
    expect(hon.items).toHaveLength(0)
    expect(hon.expectedResults).toBe('SK Officials are motivated')
    expect(mooe.lines.find((l) => l.title === 'Office Supplies Expenses').amount).toBe(23000)
    const oe = co.lines.find((l) => l.title === 'Office Equipment')
    expect(oe.items.map((i) => i.ppa)).toEqual(['Purchase of 1 unit Air Conditioning Unit'])
    expect(co.total).toBe(47200)
  })

  test('youth PPAs are grouped a, b, c… in the SK’s order, each under its class', async () => {
    const res = makeRes()
    await getAnnualBudgetPrefill(makeReq({ year: '2026' }), res)
    const g = res._json.youth.groups
    expect(g.map((x) => `${x.letter}. ${x.area}`)).toEqual(['a. Equitable Access to Quality Education', 'b. Sports Development (Health and Anti-Drug Abuse)'])
    expect(g[1].classes[0]).toMatchObject({ cls: 'mooe', rows: [expect.objectContaining({ ppa: 'Table Games Tournament', amount: 9300 })] })
  })

  test('cancelled PPAs are left out and signatories follow the SK’s signed budget', async () => {
    const res = makeRes()
    await getAnnualBudgetPrefill(makeReq({ year: '2026' }), res)
    expect(Program.find).toHaveBeenCalledWith({ fiscalYear: 2026, status: { $ne: 'cancelled' } })
    expect(res._json.signatories).toMatchObject({ preparedBy: 'Dianne Mantala', preparedByTitle: 'SK Treasurer', certifiedBy: 'Rovelyn Moralde', certifiedByTitle: 'SK Secretary', approvedByTitle: 'SK Chairperson' })
  })

  test('without an Annual Budget, Parts I–II are empty and the ending balance is negative', async () => {
    AnnualBudget.findOne = jest.fn(() => chain(null))
    const res = makeRes()
    await getAnnualBudgetPrefill(makeReq({ year: '2026' }), res)
    expect(res._json.annualBudgetSet).toBe(false)
    expect(res._json.receipts.totalAvailable).toBe(0)
    expect(res._json.endingBalance).toBe(-216321.13)
  })
})

describe('ABYIP funding header', () => {
  test('uses the Annual Budget’s figures and lists General Administration first', async () => {
    const res = makeRes()
    await getAbyipPrefill(makeReq({ year: '2026' }), res)
    expect(res._json.fromAnnualBudget).toBe(true)
    expect(res._json.fundingHeader).toMatchObject({ tenPercentGF: 419284.5, fundRaising: 0, totalAvailable: 419284.5, beginningBalance: '' })
    expect(res._json.areas[0].area).toBe(GA)
    expect(Fund.find).not.toHaveBeenCalled()
  })

  test('falls back to the year’s recorded funds when no Annual Budget is set', async () => {
    AnnualBudget.findOne = jest.fn(() => chain(null))
    Fund.find = jest.fn().mockResolvedValue([{ sourceType: 'barangay_allocation', amount: 150000 }, { sourceType: 'donation', amount: 5000 }])
    const res = makeRes()
    await getAbyipPrefill(makeReq({ year: '2026' }), res)
    expect(res._json.fromAnnualBudget).toBe(false)
    expect(res._json.fundingHeader).toMatchObject({ beginningBalance: '', tenPercentGF: 150000, fundRaising: 5000, totalAvailable: 155000 })  // the beginning balance is never computed from older records, so it can't turn negative
  })
})
