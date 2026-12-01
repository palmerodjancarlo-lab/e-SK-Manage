// Test: scheduling rules the ISO evaluators asked for — no past dates for new events and PPAs,
// "Other" categories with the SK's own wording, and the ABYIP date of implementation written
// from the PPA's start and end dates.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../utils/referenceCode', () => ({ nextReferenceCode: async (y) => `${Number(y) || 2026}-001` }))
jest.mock('../models/Meeting')
jest.mock('../models/Program')
jest.mock('../models/AuditLog')
jest.mock('../utils/budgetLedger', () => ({ ...jest.requireActual('../utils/budgetLedger'), checkProgramBudget: jest.fn().mockResolvedValue(null) }))
const Meeting = require('../models/Meeting')
const Program = require('../models/Program')
const AuditLog = require('../models/AuditLog')
const { createMeeting, updateMeeting } = require('../controllers/meetingController')
const { createProgram } = require('../controllers/programController')
const { isBeforeToday, implementationText } = require('../utils/dates')

const sk = { _id: 's1', firstName: 'Sec', lastName: 'Retary', role: 'sk_secretary' }
const chair = { _id: 'c1', firstName: 'Head', lastName: 'Chair', role: 'sk_chairperson' }
const makeReq = (body, user, params = {}) => httpMocks.createRequest({ body, user, params, headers: {} })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const days = (n) => new Date(Date.now() + n * 864e5).toISOString()

beforeEach(() => { jest.clearAllMocks(); AuditLog.create = jest.fn().mockResolvedValue({}) })

test('isBeforeToday works by Philippine calendar day', () => {
  expect(isBeforeToday(days(-2))).toBe(true)
  expect(isBeforeToday(new Date().toISOString())).toBe(false)
  expect(isBeforeToday(days(3))).toBe(false)
})

test('an event can’t be created in the past', async () => {
  Meeting.create = jest.fn()
  const res = makeRes()
  await createMeeting(makeReq({ title: 'Clean-up', type: 'Event', date: days(-3) }, sk), res)
  expect(res._status).toBe(400)
  expect(Meeting.create).not.toHaveBeenCalled()
})

test('an event can’t be moved to a past date', async () => {
  Meeting.findById = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve({ _id: 'm1', date: days(5) }) }) }))
  Meeting.findByIdAndUpdate = jest.fn()
  const res = makeRes()
  await updateMeeting(makeReq({ date: days(-1) }, sk, { id: 'm1' }), res)
  expect(res._status).toBe(400)
  expect(Meeting.findByIdAndUpdate).not.toHaveBeenCalled()
})

test('a PPA can’t start in the past', async () => {
  Program.create = jest.fn()
  const res = makeRes()
  await createProgram(makeReq({ title: 'Tree Planting', startDate: days(-10) }, chair), res)
  expect(res._status).toBe(400)
  expect(Program.create).not.toHaveBeenCalled()
})

test('"Other" needs the SK’s own category, and the implementation date is written from the dates', async () => {
  Program.create = jest.fn().mockImplementation(async (d) => ({ _id: 'p1', ...d }))
  let res = makeRes()
  await createProgram(makeReq({ title: 'Coffee livelihood', category: 'Other' }, chair), res)
  expect(res._status).toBe(400)
  res = makeRes()
  await createProgram(makeReq({ title: 'Coffee livelihood', category: 'Other', categoryOther: 'Agriculture', startDate: days(1), endDate: days(1) }, chair), res)
  expect(res._status).toBe(201)
  const saved = Program.create.mock.calls[0][0]
  expect(saved.categoryOther).toBe('Agriculture')
  expect(saved.dateOfImplementation).toBe(implementationText(days(1), days(1)))
})

test('implementation text reads like the ABYIP', () => {
  expect(implementationText('2026-01-05', '2026-12-20')).toBe('January - December 2026')
  expect(implementationText('2026-03-01', '2026-03-30')).toBe('March 2026')
  expect(implementationText('2026-11-01', '2027-02-01')).toBe('November 2026 - February 2027')
})
