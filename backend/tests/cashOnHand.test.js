// Test: an approved expense is spent and paid; there is no separate payment step (groupmate review,
// 2026-11-29). Cash on hand is the money received (verified) less the approved expenses, and the
// payment routes are gone.
require('./setup')
jest.mock('../models/Fund')
jest.mock('../models/Expense')
const Fund = require('../models/Fund')
const Expense = require('../models/Expense')
const finance = require('../controllers/financeController')

test('cash on hand = money received less approved expenses', async () => {
  Fund.aggregate = jest.fn().mockResolvedValue([{ _id: null, total: 20000 }])
  Expense.aggregate = jest.fn().mockResolvedValue([{ _id: null, total: 8000 }])
  const b = await finance.__test_getBalance()
  expect(b).toEqual({ totalFunds: 20000, totalExpenses: 8000, balance: 12000, free: 12000 })
  expect(JSON.stringify(Expense.aggregate.mock.calls[0][0])).toMatch(/"status":"approved"/)
})

test('there are no payment routes or payment handlers any more', () => {
  const src = require('fs').readFileSync(require.resolve('../routes/financeRoutes.js'), 'utf8')
  expect(src).not.toMatch(/payments/)
  expect(finance.recordPayment).toBeUndefined()
  expect(require('../config/permissions').PERMISSIONS['finance.disburse']).toBeUndefined()
})
