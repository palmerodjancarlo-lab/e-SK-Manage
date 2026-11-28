// Test: disbursements (Phase 5, audit F-06; JMC No. 1 s. 2025 §4.3.5.3: every payment out of the SK
// fund goes through a Disbursement Voucher). An approved expense is an obligation; cash leaves when
// it is paid, in one or more payments; older approved expenses count as paid.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Fund')
jest.mock('../models/Expense')
jest.mock('../models/AuditLog')
jest.mock('../models/User')
jest.mock('../models/Notification')
const Fund = require('../models/Fund')
const Expense = require('../models/Expense')
const RealExpense = jest.requireActual('../models/Expense')
const AuditLog = require('../models/AuditLog')
const finance = require('../controllers/financeController')

const TREAS = { _id: '64b0000000000000000000c2', role: 'sk_treasurer', firstName: 'Ben', lastName: 'Lopez' }
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
// funds ₱20,000; approved: ₱3,000 older (counts as paid) + ₱5,000 tracked, of which ₱2,000 paid
const balanceMocks = ({ funds = 20000, tracked = 5000, older = 3000, paid = 2000 } = {}) => {
  Fund.aggregate = jest.fn().mockResolvedValue([{ _id: null, total: funds }])
  Expense.aggregate = jest.fn()
    .mockResolvedValueOnce([{ _id: true, total: tracked }, { _id: false, total: older }])
    .mockResolvedValueOnce(paid ? [{ _id: null, total: paid }] : [])
    .mockResolvedValue([])
}
// a real Expense document (sub-documents, setters) whose save() touches no database
const expense = (over = {}) => {
  const e = new RealExpense({ title: 'Jerseys', amount: 5000, dateSpent: new Date('2026-03-05'), status: 'approved', paymentTracked: true, recordedBy: TREAS._id, ...over })
  e.save = jest.fn().mockResolvedValue(e)
  return e
}
const pay = (e, body) => {
  Expense.findById = jest.fn().mockResolvedValue(e)
  const res = makeRes()
  return finance.recordPayment(httpMocks.createRequest({ user: TREAS, params: { id: 'e1' }, body }), res).then(() => res)
}
const ok = { dvNumber: 'DV-2026-03-001', date: '2026-03-06', amount: 2000, mode: 'check', reference: 'CHK 004512' }

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  Expense.exists = jest.fn().mockResolvedValue(null)
})

test('cash on hand counts what was paid; what is owed is shown apart', async () => {
  balanceMocks()
  const b = await finance.__test_getBalance()
  expect(b).toEqual({ totalFunds: 20000, totalExpenses: 8000, totalPaid: 5000, unpaid: 3000, balance: 15000, free: 12000 })
})

describe('recording a payment', () => {
  test('a partial payment with its voucher and check number', async () => {
    balanceMocks()
    const e = expense()
    const res = await pay(e, ok)
    expect(res._status).toBe(201)
    expect(e.payments).toHaveLength(1)
    expect(e.payments[0]).toMatchObject({ dvNumber: 'DV-2026-03-001', amount: 2000, mode: 'check', reference: 'CHK 004512' })
    expect(e.statusHistory.at(-1)).toMatchObject({ action: 'paid' })
    expect(res._json.message).toMatch(/₱3,000\.00 is still unpaid/)
    expect(AuditLog.create.mock.calls[0][0].action).toBe('RECORD_PAYMENT')
  })

  test('needs the Disbursement Voucher number, how it was paid, and the check or transfer reference', async () => {
    balanceMocks()
    expect((await pay(expense(), { ...ok, dvNumber: '' }))._json.message).toMatch(/Disbursement Voucher number/)
    balanceMocks()
    expect((await pay(expense(), { ...ok, mode: '' }))._json.message).toMatch(/cash, check or bank transfer/)
    balanceMocks()
    expect((await pay(expense(), { ...ok, reference: '' }))._json.message).toMatch(/check number/)
    balanceMocks()
    expect((await pay(expense(), { ...ok, mode: 'cash', reference: '' }))._status).toBe(201)
  })

  test('never more than what is unpaid, nor more than the cash on hand', async () => {
    balanceMocks()
    const e = expense()
    e.payments.push({ dvNumber: 'DV-1', date: new Date(), amount: 4000, mode: 'cash', paidBy: TREAS._id })
    expect((await pay(e, { ...ok, amount: 1500 }))._json.message).toMatch(/Only ₱1,000\.00 of this expense is unpaid/)
    balanceMocks({ funds: 3500, older: 3000, paid: 0 })    // cash on hand ₱500
    expect((await pay(expense(), ok))._json.message).toMatch(/cash on hand is ₱500\.00/)
  })

  test('a voucher number is used once', async () => {
    balanceMocks()
    Expense.exists = jest.fn().mockResolvedValue({ _id: 'other' })
    const res = await pay(expense(), ok)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/already used/)
  })

  test('only an approved expense recorded from Phase 5 on is paid here', async () => {
    balanceMocks()
    expect((await pay(expense({ status: 'pending' }), ok))._status).toBe(400)
    balanceMocks()
    expect((await pay(expense({ paymentTracked: undefined }), ok))._json.message).toMatch(/already counts as paid/)
  })
})

describe('mistakes are voided, never deleted', () => {
  test('a payment is voided with a reason and stays in the record', async () => {
    balanceMocks()
    const e = expense()
    e.payments.push({ dvNumber: 'DV-1', date: new Date(), amount: 2000, mode: 'cash', paidBy: TREAS._id })
    const pid = String(e.payments[0]._id)
    Expense.findById = jest.fn().mockResolvedValue(e)
    let res = makeRes()
    await finance.voidPayment(httpMocks.createRequest({ user: TREAS, params: { id: 'e1', pid }, body: { reason: 'no' } }), res)
    expect(res._status).toBe(400)
    res = makeRes()
    await finance.voidPayment(httpMocks.createRequest({ user: TREAS, params: { id: 'e1', pid }, body: { reason: 'Wrong voucher; paid again under DV-2' } }), res)
    expect(e.payments).toHaveLength(1)
    expect(e.payments[0]).toMatchObject({ voided: true, voidReason: 'Wrong voucher; paid again under DV-2' })
    expect(AuditLog.create.mock.calls.at(-1)[0].action).toBe('VOID_PAYMENT')
  })

  test('an expense with payments can’t be voided until they are', async () => {
    const e = expense()
    e.payments.push({ dvNumber: 'DV-1', date: new Date(), amount: 2000, mode: 'cash', paidBy: TREAS._id })
    Expense.findById = jest.fn().mockResolvedValue(e)
    const res = makeRes()
    await finance.voidExpense(httpMocks.createRequest({ user: TREAS, params: { id: 'e1' }, body: { reason: 'Duplicate' } }), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/Void its payments first/)
    expect(e.isVoided).toBe(false)
  })
})

test('a payment dated today in the Philippines is accepted at any hour; tomorrow is refused', async () => {
  const phToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
  balanceMocks()
  expect((await pay(expense(), { ...ok, date: phToday }))._status).toBe(201)
  const tomorrow = new Date(Date.parse(`${phToday}T00:00:00Z`) + 864e5).toISOString().slice(0, 10)
  balanceMocks()
  expect((await pay(expense(), { ...ok, date: tomorrow }))._json.message).toMatch(/can’t be in the future/)
})
