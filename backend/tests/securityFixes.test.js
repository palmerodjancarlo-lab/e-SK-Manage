// ============================================================
// File:    securityFixes.test.js
// Test:    Security audit fixes
//   M-1  kabataan don't receive other members' phone numbers or purok from an event
//   M-2  changing or resetting a password ends every older session
//   M-3  kept by design: the SK Chairperson approves every expense, including their own
// ============================================================
require('./setup')
// a mocked document that works whether the code awaits it directly or calls .populate() first
const doc = (d) => ({ populate: async () => d, then: (ok, bad) => Promise.resolve(d).then(ok, bad) })
const jwt = require('jsonwebtoken')
const httpMocks = require('node-mocks-http')
jest.mock('../models/User')
jest.mock('../models/Expense')
jest.mock('../models/Fund')
jest.mock('../models/Meeting')
jest.mock('../models/AuditLog')
const User = require('../models/User')
const Expense = require('../models/Expense')
const Fund = require('../models/Fund')
const Meeting = require('../models/Meeting')
const AuditLog = require('../models/AuditLog')
const { protect } = require('../middleware/authMiddleware')
const { approveExpense, rejectExpense } = require('../controllers/financeController')
const { getMeeting } = require('../controllers/meetingController')

const makeRes = () => {
  const res = httpMocks.createResponse()
  res.json = jest.fn((d) => { res._json = d; return res })
  res.status = jest.fn((c) => { res._status = c; return res })
  return res
}
const CHAIR = { _id: '64b0000000000000000000c1', role: 'sk_chairperson', firstName: 'Jhustin', lastName: 'Rodil' }
const TREAS = { _id: '64b0000000000000000000c2', role: 'sk_treasurer', firstName: 'Ana', lastName: 'Reyes' }

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
})

describe('M-2: a password change ends older sessions', () => {
  const run = async (user, issuedSecondsAgo) => {
    const token = jwt.sign({ id: user._id, iat: Math.floor(Date.now() / 1000) - issuedSecondsAgo }, process.env.JWT_SECRET)
    User.findById = jest.fn().mockReturnValue({ select: jest.fn().mockResolvedValue(user) })
    const req = httpMocks.createRequest({ headers: { authorization: `Bearer ${token}` } })
    const res = makeRes()
    const next = jest.fn()
    await protect(req, res, next)
    return { res, next }
  }

  test('a session started before the password was changed is refused', async () => {
    const { res, next } = await run({ ...TREAS, isActive: true, passwordChangedAt: new Date(Date.now() - 60e3) }, 3600)
    expect(res._status).toBe(401)
    expect(res._json.message).toMatch(/password was changed/)
    expect(next).not.toHaveBeenCalled()
  })

  test('a session started after the change still works', async () => {
    const { next } = await run({ ...TREAS, isActive: true, passwordChangedAt: new Date(Date.now() - 3600e3) }, 60)
    expect(next).toHaveBeenCalled()
  })

  test('accounts that never changed their password are unaffected', async () => {
    const { next } = await run({ ...TREAS, isActive: true, passwordChangedAt: null }, 3600)
    expect(next).toHaveBeenCalled()
  })
})

describe('M-3 replaced in Phase 5 (audit F-10): no one approves their own expense', () => {
  const expense = (recordedBy) => ({ _id: 'e1', title: 'Snacks', amount: 500, status: 'pending', isVoided: false, recordedBy, save: jest.fn().mockResolvedValue({}) })

  test('the Chairperson cannot approve an expense they recorded; the Treasurer can', async () => {
    const e = expense({ _id: CHAIR._id, role: 'sk_chairperson' })
    Expense.findById = jest.fn(() => doc(e))
    let res = makeRes()
    await approveExpense(httpMocks.createRequest({ user: CHAIR, params: { id: 'e1' } }), res)
    expect(res._status).toBe(403)
    expect(e.save).not.toHaveBeenCalled()
    res = makeRes()
    await approveExpense(httpMocks.createRequest({ user: TREAS, params: { id: 'e1' } }), res)
    expect(res._status).not.toBe(403)
  })

  test('the Treasurer cannot approve another official’s expense, only the Chairperson’s', async () => {
    Expense.findById = jest.fn(() => doc(expense({ _id: 'sec1', role: 'sk_secretary' })))
    const res = makeRes()
    await approveExpense(httpMocks.createRequest({ user: TREAS, params: { id: 'e1' } }), res)
    expect(res._status).toBe(403)
  })

  test('a voided expense cannot be rejected', async () => {
    Expense.findById = jest.fn(() => doc({ ...expense(TREAS._id), isVoided: true }))
    const res = makeRes()
    await rejectExpense(httpMocks.createRequest({ user: CHAIR, params: { id: 'e1' }, body: { reason: 'x' } }), res)
    expect(res._status).toBe(400)
  })
})

describe('M-1: kabataan see only their own entry on an event', () => {
  test('no other member’s contact number, purok or name is sent; counts are', async () => {
    const me = { _id: '64b00000000000000000aaa1', role: 'kabataan' }
    const other = { _id: '64b00000000000000000aaa2', firstName: 'Lia', lastName: 'Santos', contactNumber: '09171234567', purok: 'Purok 3' }
    const meeting = {
      toObject: () => ({
        title: 'Clean-up', qrToken: 'secret', minutes: { text: 'x' },
        rsvp: [{ user: other, status: 'going' }, { user: { _id: me._id }, status: 'maybe' }],
        volunteers: [{ user: other }],
        checkedIn: [{ user: other }],
      }),
    }
    const chain = { populate: jest.fn(() => chain), then: (ok, bad) => Promise.resolve(meeting).then(ok, bad) }
    Meeting.findById = jest.fn(() => chain)
    const res = makeRes()
    await getMeeting(httpMocks.createRequest({ user: me, params: { id: 'm1' } }), res)
    const sent = JSON.stringify(res._json)
    expect(sent).not.toMatch(/09171234567|Purok 3|Lia/)
    expect(sent).not.toMatch(/secret/)
    expect(res._json.meeting.counts).toEqual({ going: 1, maybe: 1, volunteers: 1, checkedIn: 1 })
    expect(res._json.meeting.rsvp).toHaveLength(1) // their own
  })
})
