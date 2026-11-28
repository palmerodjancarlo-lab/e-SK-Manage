// ============================================================
// File:    fundsReceived.test.js
// Test:    The Annual Budget (the plan) shows how much has actually been received in
//          Funds & Expenses (the cash) during the fiscal year — never money that wasn't recorded.
// ============================================================
require('./setup')
jest.mock('../models/Program')
jest.mock('../models/Expense')
jest.mock('../models/Fund')
jest.mock('../models/AnnualBudget')
jest.mock('../models/Setting')
const Setting = require('../models/Setting')
const Program = require('../models/Program')
const Expense = require('../models/Expense')
const Fund = require('../models/Fund')
const AnnualBudget = require('../models/AnnualBudget')
const { annualSummary } = require('../utils/budgetLedger')

const chain = (v) => ({ populate: () => ({ lean: () => Promise.resolve(v) }), select: () => ({ lean: () => Promise.resolve(v) }), lean: () => Promise.resolve(v) })

beforeEach(() => {
  jest.clearAllMocks()
  AnnualBudget.findOne = jest.fn().mockReturnValue(chain({ fiscalYear: 2026, tenPercentShare: 419284.5, beginningBalance: 0, otherReceipts: 0, status: 'approved' }))
  Program.find = jest.fn().mockReturnValue(chain([]))
  Program.aggregate = jest.fn().mockResolvedValue([])
  Expense.aggregate = jest.fn().mockResolvedValue([])
  // the 25%/15% caps are taken from the funds available unless a test sets the base (audit F-36)
  Setting.findOne = jest.fn(() => ({ select: () => ({ lean: async () => null }) }))
})

test('nothing recorded yet → received 0 of the planned funds', async () => {
  Fund.aggregate = jest.fn().mockResolvedValue([])
  const a = await annualSummary(2026)
  expect(a.available).toBe(419284.5)
  expect(a.received).toBe(0)
  expect(a.receivedCount).toBe(0)
})

test('counts only non-voided funds dated within the fiscal year (Philippine time)', async () => {
  Fund.aggregate = jest.fn().mockResolvedValue([{ _id: null, total: 200000, count: 1 }])
  const a = await annualSummary(2026)
  expect(a.received).toBe(200000)
  const match = Fund.aggregate.mock.calls[0][0][0].$match
  expect(match.isVoided).toBe(false)
  expect(match.dateReceived.$gte.toISOString()).toBe('2025-12-31T16:00:00.000Z')
  expect(match.dateReceived.$lt.toISOString()).toBe('2026-12-31T16:00:00.000Z')
})
