// ============================================================
// File:    fundBalanceGuard.test.js
// Test:    A fund whose money was already spent can't be voided, and its amount can't be lowered
//          below what was spent: the balance must never go below zero.
// ============================================================
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Fund')
jest.mock('../models/Expense')
jest.mock('../models/AuditLog')
const Fund = require('../models/Fund')
const Expense = require('../models/Expense')
const AuditLog = require('../models/AuditLog')
const { voidFund, editFund } = require('../controllers/financeController')

const head = { _id: '64b0000000000000000000c1', role: 'sk_chairperson', firstName: 'Jhustin', lastName: 'Rodil' }
const makeRes = () => {
  const res = httpMocks.createResponse()
  res.json = jest.fn((d) => { res._json = d; return res })
  res.status = jest.fn((c) => { res._status = c; return res })
  return res
}
// Funds received 100,000; approved spending 70,000 → balance 30,000
const totals = () => {
  Fund.aggregate = jest.fn().mockResolvedValue([{ _id: null, total: 100000 }])
  Expense.aggregate = jest.fn().mockResolvedValue([{ _id: null, total: 70000 }])
}
const fund = (amount) => ({ _id: 'f1', source: 'SK Fund', amount, isVoided: false, editHistory: [], save: jest.fn().mockResolvedValue({}) })

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  totals()
})

test('voiding a fund that spending depends on is refused', async () => {
  const f = fund(100000)
  Fund.findById = jest.fn().mockResolvedValue(f)
  const res = makeRes()
  await voidFund(httpMocks.createRequest({ user: head, params: { id: 'f1' }, body: { reason: 'Wrong entry' } }), res)
  expect(res._status).toBe(400)
  expect(f.isVoided).toBe(false)
})

test('voiding a fund the balance can spare (a duplicate) is allowed', async () => {
  const f = fund(20000)
  Fund.findById = jest.fn().mockResolvedValue(f)
  const res = makeRes()
  await voidFund(httpMocks.createRequest({ user: head, params: { id: 'f1' }, body: { reason: 'Duplicate entry' } }), res)
  expect(res._status).toBeUndefined()
  expect(f.isVoided).toBe(true)
})

test('the amount, date and source of a recorded fund cannot be edited; void and re-record instead (audit F-08)', async () => {
  for (const body of [{ amount: 50000 }, { amount: 80000 }, { dateReceived: '2026-02-01' }, { source: 'Other' }, { sourceType: 'grant' }]) {
    const f = { ...fund(100000), dateReceived: new Date('2026-01-16'), sourceType: 'barangay_allocation' }
    Fund.findById = jest.fn().mockResolvedValue(f)
    const res = makeRes()
    await editFund(httpMocks.createRequest({ user: head, params: { id: 'f1' }, body }), res)
    expect(res._status).toBe(409)
    expect(res._json.message).toMatch(/void this fund/)
    expect(f.save).not.toHaveBeenCalled()
    expect(f.amount).toBe(100000)
  }
})

test('describing details can still be edited, and the unchanged amount may be sent back', async () => {
  const f = { ...fund(100000), purpose: '', statusHistory: [] }
  Fund.findById = jest.fn().mockResolvedValue(f)
  const res = makeRes()
  await editFund(httpMocks.createRequest({ user: head, params: { id: 'f1' }, body: { amount: 100000, purpose: 'First release' } }), res)
  expect(res._status).toBeUndefined()
  expect(f.purpose).toBe('First release')
  expect(f.statusHistory.map((h) => h.action)).toEqual(['edited'])
})
