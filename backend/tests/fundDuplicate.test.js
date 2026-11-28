// ============================================================
// File:    fundDuplicate.test.js
// Test:    Recording the same fund twice (double click, or the same deposit typed in again)
//          is refused unless the person confirms it really is a separate receipt.
// ============================================================
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Fund')
jest.mock('../models/Expense')
jest.mock('../models/AuditLog')
jest.mock('../models/User')
jest.mock('../models/Notification')
const User = require('../models/User')
const Fund = require('../models/Fund')
const Expense = require('../models/Expense')
const AuditLog = require('../models/AuditLog')
const { recordFund } = require('../controllers/financeController')

const head = { _id: '64b0000000000000000000c1', role: 'sk_chairperson', firstName: 'Jhustin', lastName: 'Rodil' }
const body = { source: 'SK Fund — 10% of the Barangay General Fund, FY 2026', sourceType: 'barangay_allocation', amount: 419284.5, dateReceived: '2026-11-16', receiptPhoto: 'https://res.cloudinary.com/demo/receipt.jpg' }
const makeRes = () => {
  const res = httpMocks.createResponse()
  res.json = jest.fn((d) => { res._json = d; return res })
  res.status = jest.fn((c) => { res._status = c; return res })
  return res
}
const lean = (v) => ({ select: () => ({ lean: () => Promise.resolve(v) }) })

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  Fund.create = jest.fn().mockImplementation(async (d) => ({ ...d, _id: 'f1', populate: jest.fn().mockResolvedValue(undefined) }))
  Fund.aggregate = jest.fn().mockResolvedValue([{ _id: null, total: 419284.5 }])
  Expense.aggregate = jest.fn().mockResolvedValue([])
  User.exists = jest.fn().mockResolvedValue(null) // no Treasurer account: the Chairperson's fund counts at once
})

test('the first record is saved', async () => {
  Fund.findOne = jest.fn().mockReturnValue(lean(null))
  const res = makeRes()
  await recordFund(httpMocks.createRequest({ user: head, body }), res)
  expect(res._status).toBe(201)
  expect(Fund.create).toHaveBeenCalledTimes(1)
})

test('an identical receipt recorded again within a day is refused with a clear message', async () => {
  Fund.findOne = jest.fn().mockReturnValue(lean({ _id: 'f1', source: body.source, amount: body.amount, createdAt: new Date() }))
  const res = makeRes()
  await recordFund(httpMocks.createRequest({ user: head, body }), res)
  expect(res._status).toBe(409)
  expect(res._json).toEqual(expect.objectContaining({ duplicate: true }))
  expect(Fund.create).not.toHaveBeenCalled()
  const q = Fund.findOne.mock.calls[0][0]
  expect(q).toEqual(expect.objectContaining({ isVoided: false, amount: 419284.5, sourceType: 'barangay_allocation' }))
})

test('a confirmed second receipt is saved', async () => {
  Fund.findOne = jest.fn()
  const res = makeRes()
  await recordFund(httpMocks.createRequest({ user: head, body: { ...body, allowDuplicate: true } }), res)
  expect(Fund.findOne).not.toHaveBeenCalled()
  expect(res._status).toBe(201)
})
