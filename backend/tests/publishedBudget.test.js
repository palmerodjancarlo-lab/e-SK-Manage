// ============================================================
// File:    publishedBudget.test.js
// Test:    The SK budget KK members see (audit F-11; SK Chairperson, 2026-11-28): it is always the
//          approved Annual Budget of the year (with applied supplemental budgets). No one types it
//          and no one can hide it: the old show/hide switch and its route are gone. Members still
//          never get the recorded fund totals or the cash balance.
// ============================================================
require('./setup')
const httpMocks = require('node-mocks-http')

jest.mock('../models/Fund')
jest.mock('../models/Expense')
jest.mock('../models/AuditLog')
jest.mock('../models/AnnualBudget')

const Fund     = require('../models/Fund')
const Expense  = require('../models/Expense')
const AuditLog = require('../models/AuditLog')
const AnnualBudget = require('../models/AnnualBudget')
const financeController = require('../controllers/financeController')
const { getSummary } = financeController

const chair = { _id: 'c1', firstName: 'Maria', lastName: 'Santos', role: 'sk_chairperson' }
const kab   = { _id: 'k1', firstName: 'Ana', lastName: 'Cruz', role: 'kabataan' }
const makeReq = (user, body = {}) => httpMocks.createRequest({ user, body, headers: {} })
const makeRes = () => {
  const res  = httpMocks.createResponse()
  res.json   = jest.fn((data) => { res._json = data; return res })
  res.status = jest.fn((code) => { res._status = code; return res })
  return res
}
const year = Number(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }).slice(0, 4))

let ab
beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  // funds ₱100,000 recorded; ₱30,000 approved (older expenses count as paid)
  Fund.aggregate = jest.fn().mockResolvedValue([{ _id: null, total: 100000 }])
  Expense.aggregate = jest.fn(async (p) => (JSON.stringify(p).includes('$unwind') ? [] : [{ _id: false, total: 30000 }]))
  Expense.countDocuments = jest.fn().mockResolvedValue(0)
  ab = { fiscalYear: year, status: 'approved', approvedAt: new Date(), beginningBalance: 0, tenPercentShare: 80000, otherReceipts: 0, supplements: [] }
  AnnualBudget.findOne = jest.fn(() => ({ lean: async () => ab }))
  // what members see as used is the year's spending, as on the Annual Budget page
  jest.spyOn(require('../utils/budgetLedger'), 'annualSummary').mockResolvedValue({ spent: { total: 30000 } })
})

describe('the budget figure members see', () => {
  test('is always shown, from the approved Annual Budget, with what is left', async () => {
    const res = makeRes()
    await getSummary(makeReq(kab), res)
    expect(res._json.kabataanView).toBe(true)
    expect(res._json.published).toEqual(expect.objectContaining({ amount: 80000, remaining: 50000, fiscalYear: year }))
  })

  test('includes applied supplemental budgets', async () => {
    ab.supplements = [{ amount: 8000 }]
    const res = makeRes()
    await getSummary(makeReq(kab), res)
    expect(res._json.published).toMatchObject({ amount: 88000, label: expect.stringMatching(/with supplemental budgets/) })
  })

  test('a budget not yet approved gives members no figure (only what was spent)', async () => {
    ab.status = 'draft'
    const res = makeRes()
    await getSummary(makeReq(kab), res)
    expect(res._json.published).toBeNull()
    expect(res._json.totalUtilized).toBe(30000)
  })

  test('members never get the recorded fund totals or the cash balance', async () => {
    const res = makeRes()
    await getSummary(makeReq(kab), res)
    expect(res._json.totalFunds).toBeUndefined()
    expect(res._json.balance).toBeUndefined()
  })

  test('officials see the same figure', async () => {
    const res = makeRes()
    await getSummary(makeReq(chair), res)
    expect(res._json.published).toMatchObject({ amount: 80000, fiscalYear: year })
  })

  test('no one can switch it off any more: the controller has no show/hide action', () => {
    expect(financeController.setPublishedBudget).toBeUndefined()
  })
})
