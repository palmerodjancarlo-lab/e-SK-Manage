// Test: two-person control over money (Phase 5, audit F-10, F-17, F-25). The Treasurer records funds
// (JMC No. 1 s. 2025 §4.3.5.7); whoever records money never checks it; a fund counts only once the
// other person verifies it; the same receipt is not recorded twice without asking.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Fund')
jest.mock('../models/Expense')
jest.mock('../models/AuditLog')
jest.mock('../models/User')
jest.mock('../models/Notification')
jest.mock('../models/Program')
const Fund = require('../models/Fund')
const Expense = require('../models/Expense')
const AuditLog = require('../models/AuditLog')
const User = require('../models/User')
const Notification = require('../models/Notification')
const { checkError, checkerFor, COUNTED_FUND } = require('../utils/twoPerson')
const finance = require('../controllers/financeController')

const CHAIR = { _id: '64b0000000000000000000c1', role: 'sk_chairperson', firstName: 'Ana', lastName: 'Cruz' }
const TREAS = { _id: '64b0000000000000000000c2', role: 'sk_treasurer', firstName: 'Ben', lastName: 'Lopez' }
const SEC = { _id: '64b0000000000000000000c3', role: 'sk_secretary', firstName: 'Carla', lastName: 'Diaz' }
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const doc = (d) => ({ populate: async () => d, then: (ok, bad) => Promise.resolve(d).then(ok, bad) })
const lean = (v) => ({ select: () => ({ lean: async () => v }) })
const proof = 'https://res.cloudinary.com/demo/deposit.jpg'

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  User.exists = jest.fn().mockResolvedValue({ _id: TREAS._id }) // the SK has a Treasurer
  User.find = jest.fn(() => lean([{ _id: TREAS._id }]))
  Notification.insertMany = jest.fn().mockResolvedValue([])
  Fund.aggregate = jest.fn().mockResolvedValue([{ _id: null, total: 100000 }])
  Expense.aggregate = jest.fn().mockResolvedValue([])
  Fund.findOne = jest.fn(() => lean(null))
})

describe('who checks whom', () => {
  test('the Chairperson checks the Treasurer’s and other officials’ entries; the Treasurer checks the Chairperson’s', () => {
    expect(checkError(TREAS, CHAIR)).toBeNull()
    expect(checkError(SEC, CHAIR)).toBeNull()
    expect(checkError(CHAIR, TREAS)).toBeNull()
    expect(checkError(SEC, TREAS)).toMatch(/only the entries the Chairperson recorded/)
    expect(checkError(CHAIR, CHAIR)).toMatch(/someone else checks it/)
    expect(checkError(TREAS, TREAS)).toMatch(/someone else checks it/)
    expect(checkError(CHAIR, SEC)).toMatch(/Only the SK Chairperson or the SK Treasurer/)
    expect(checkError({ _id: 'old1', role: 'admin' }, CHAIR)).toMatch(/Treasurer checks entries recorded by the Chairperson/)
  })

  test('no active Treasurer account: the Chairperson’s entries need no second person (never locked out)', async () => {
    User.exists = jest.fn().mockResolvedValue(null)
    expect(await checkerFor('sk_chairperson')).toBeNull()
    expect(await checkerFor('sk_treasurer')).toBe('head')
  })
})

describe('funds received (F-17)', () => {
  const body = { source: 'SK Fund, FY 2026', sourceType: 'barangay_allocation', amount: 419284.5, dateReceived: '2026-03-01', receiptPhoto: proof }

  test('the Treasurer records a fund; it waits for the Chairperson, who is told', async () => {
    Fund.create = jest.fn(async (d) => ({ ...d, _id: 'f1', populate: async () => {} }))
    const res = makeRes()
    await finance.recordFund(httpMocks.createRequest({ user: TREAS, body }), res)
    expect(res._status).toBe(201)
    expect(Fund.create.mock.calls[0][0].needsVerification).toBe(true)
    expect(res._json.message).toMatch(/counts once the SK Chairperson verifies it/)
    expect(User.find.mock.calls[0][0].role.$in).toEqual(['admin', 'sk_chairperson'])
  })

  test('only verified funds count as money received, everywhere money is added up', () => {
    expect(COUNTED_FUND).toEqual({ isVoided: false, needsVerification: { $ne: true } })
    const fs = require('fs')
    const files = ['controllers/financeController.js', 'controllers/budgetController.js', 'controllers/programController.js', 'controllers/reportController.js', 'utils/budgetLedger.js']
    for (const f of files) {
      const src = fs.readFileSync(require.resolve(`../${f}`), 'utf8')
      const reads = src.match(/Fund\.(find|aggregate)\([^\n]*\n?[^\n]*/g) || []
      for (const r of reads) {
        // the officials' Funds list shows funds waiting for verification too (so they can be checked)
        if (/populate\('createdBy updatedBy'/.test(r)) continue
        if (r.includes('isVoided: false')) expect([f, r.includes('needsVerification: { $ne: true }')]).toEqual([f, true])
      }
    }
  })

  test('the other person verifies; the recorder cannot', async () => {
    const fund = { _id: 'f1', amount: 1000, source: 'Sponsor', isVoided: false, needsVerification: true, recordedBy: TREAS, statusHistory: [], save: jest.fn().mockResolvedValue() }
    Fund.findById = jest.fn(() => doc(fund))
    let res = makeRes()
    await finance.verifyFund(httpMocks.createRequest({ user: TREAS, params: { id: 'f1' } }), res)
    expect(res._status).toBe(403)
    expect(fund.save).not.toHaveBeenCalled()
    res = makeRes()
    await finance.verifyFund(httpMocks.createRequest({ user: CHAIR, params: { id: 'f1' } }), res)
    expect(res._status).toBeUndefined()
    expect(fund.needsVerification).toBe(false)
    expect(fund.verifiedBy).toBe(CHAIR._id)
    expect(fund.statusHistory.at(-1)).toMatchObject({ action: 'approved', detail: 'Verified: the money was received' })
    expect(AuditLog.create.mock.calls[0][0].action).toBe('VERIFY_FUND')
  })

  test('a fund verified before (or saved before Phase 5) is not verified again', async () => {
    Fund.findById = jest.fn(() => doc({ _id: 'f2', isVoided: false, recordedBy: CHAIR, save: jest.fn() }))
    const res = makeRes()
    await finance.verifyFund(httpMocks.createRequest({ user: TREAS, params: { id: 'f2' } }), res)
    expect(res._status).toBe(400)
  })
})

describe('the same receipt twice (F-25)', () => {
  const body = { title: 'Snacks', amount: 500, dateSpent: '2026-10-10', receiptPhoto: proof, receiptNumber: 'OR-1234', vendor: 'Aling Nena Store' }
  beforeEach(() => {
    Expense.create = jest.fn(async (d) => ({ ...d, _id: 'e9', populate: async () => {} }))
  })

  test('the same receipt number from the same seller is asked about first', async () => {
    Expense.find = jest.fn(() => lean([{ title: 'Snacks for the assembly', amount: 500, receiptNumber: 'or-1234', vendor: 'aling nena store', receiptPhoto: 'https://res.cloudinary.com/demo/other.jpg' }]))
    const res = makeRes()
    await finance.recordExpense(httpMocks.createRequest({ user: TREAS, body }), res)
    expect(res._status).toBe(409)
    expect(res._json).toMatchObject({ duplicate: true })
    expect(res._json.message).toMatch(/receipt No\. or-1234/)
    expect(Expense.create).not.toHaveBeenCalled()
  })

  test('the same receipt file is asked about too; confirming records it', async () => {
    Expense.find = jest.fn(() => lean([{ title: 'Snacks', amount: 500, receiptNumber: '', vendor: '', receiptPhoto: proof }]))
    let res = makeRes()
    await finance.recordExpense(httpMocks.createRequest({ user: TREAS, body: { ...body, receiptNumber: '' } }), res)
    expect(res._status).toBe(409)
    res = makeRes()
    await finance.recordExpense(httpMocks.createRequest({ user: TREAS, body: { ...body, allowDuplicate: true } }), res)
    expect(res._status).toBe(201)
  })

  test('the same receipt number from a different seller is not a duplicate', async () => {
    Expense.find = jest.fn(() => lean([{ title: 'Tarpaulin', amount: 800, receiptNumber: 'OR-1234', vendor: 'Print Shop', receiptPhoto: 'https://res.cloudinary.com/demo/x.jpg' }]))
    const res = makeRes()
    await finance.recordExpense(httpMocks.createRequest({ user: TREAS, body }), res)
    expect(res._status).toBe(201)
  })
})
