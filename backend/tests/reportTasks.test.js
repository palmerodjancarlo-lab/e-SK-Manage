// Test: the Chairperson assigns who prepares a report (the ISO evaluators); the officer is told
// and marks it done; nobody else can mark someone's assignment done.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/ReportTask')
jest.mock('../models/User')
jest.mock('../models/Notification')
jest.mock('../models/AuditLog')
const ReportTask = require('../models/ReportTask')
const User = require('../models/User')
const Notification = require('../models/Notification')
const AuditLog = require('../models/AuditLog')
const { createTask, markDone } = require('../controllers/reportTaskController')

const chair = { _id: 'c1', firstName: 'Head', lastName: 'Chair', role: 'sk_chairperson' }
const sec = { _id: '64b0000000000000000000f2', firstName: 'Ana', lastName: 'Sec', role: 'sk_secretary' }
const kag = { _id: 'k9', firstName: 'Ben', lastName: 'Kag', role: 'sk_kagawad' }
const makeReq = (body, user, params = {}) => httpMocks.createRequest({ body, user, params })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }

beforeEach(() => {
  jest.clearAllMocks()
  ReportTask.KINDS = ['annual_budget', 'utilization', 'abyip', 'cbydp']
  AuditLog.create = jest.fn().mockResolvedValue({})
  Notification.create = jest.fn().mockResolvedValue({})
})

test('the Chairperson assigns the ABYIP to the Secretary, who is notified', async () => {
  User.findOne = jest.fn(() => ({ select: () => Promise.resolve(sec) }))
  ReportTask.create = jest.fn().mockImplementation(async (d) => ({ _id: 't1', ...d }))
  const res = makeRes()
  await createTask(makeReq({ kind: 'abyip', fiscalYear: 2026, assignedTo: sec._id, dueDate: '2026-12-15' }, chair), res)
  expect(res._status).toBe(201)
  expect(ReportTask.create).toHaveBeenCalledWith(expect.objectContaining({ kind: 'abyip', assignedTo: sec._id }))
  expect(Notification.create).toHaveBeenCalledWith(expect.objectContaining({ user: sec._id, type: 'REPORT_ASSIGNED' }))
})

test('only someone who prepares reports can be assigned', async () => {
  User.findOne = jest.fn(() => ({ select: () => Promise.resolve(null) }))   // e.g. a Kagawad or a member
  const res = makeRes()
  await createTask(makeReq({ kind: 'abyip', fiscalYear: 2026, assignedTo: '64b0000000000000000000f9' }, chair), res)
  expect(res._status).toBe(400)
})

test('budget reports go only to the Treasurer; the ABYIP and CBYDP only to the Secretary (never the Chairperson)', async () => {
  User.findOne = jest.fn(() => ({ select: () => Promise.resolve(null) }))
  const expected = { annual_budget: 'sk_treasurer', utilization: 'sk_treasurer', abyip: 'sk_secretary', cbydp: 'sk_secretary' }
  for (const [kind, role] of Object.entries(expected)) {
    const res = makeRes()
    await createTask(makeReq({ kind, fiscalYear: 2026, assignedTo: '64b0000000000000000000f9' }, chair), res)
    expect(User.findOne).toHaveBeenLastCalledWith(expect.objectContaining({ role, isActive: true }))
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(role === 'sk_treasurer' ? /SK Treasurer/ : /SK Secretary/)
  }
  expect(ReportTask.create).not.toHaveBeenCalled()
})

test('only the assignee or the Chairperson marks it done', async () => {
  const task = { _id: 't1', kind: 'abyip', fiscalYear: 2026, assignedTo: sec._id, save: jest.fn() }
  ReportTask.findById = jest.fn().mockResolvedValue(task)
  let res = makeRes()
  await markDone(makeReq({}, kag, { id: '64b0000000000000000000a9' }), res)
  expect(res._status).toBe(403)
  res = makeRes()
  await markDone(makeReq({}, sec, { id: '64b0000000000000000000a9' }), res)
  expect(task.status).toBe('done')
})
