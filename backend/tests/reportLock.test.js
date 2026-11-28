// Test: a finalized or submitted report is locked (audit F-04). It can be marked Submitted, and the
// Chairperson can reopen it with a reason; the locked copy is kept as an earlier version.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Report')
jest.mock('../models/AuditLog')
const Report = require('../models/Report')
const AuditLog = require('../models/AuditLog')
const { updateReport, reopenReport, saveReport } = require('../controllers/reportController')

const chair = { _id: 'c1', firstName: 'Ana', lastName: 'Cruz', role: 'sk_chairperson' }
const treas = { _id: 't1', firstName: 'Ben', lastName: 'Lopez', role: 'sk_treasurer' }
const makeReq = (user, body = {}) => httpMocks.createRequest({ user, body, params: { id: '64b0000000000000000000d1' } })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const report = (status) => ({
  _id: 'r1', type: 'utilization', title: 'Fund Utilization Report FY 2026', status, data: { totals: { spent: 47700 } }, summary: {}, versions: [],
  save: jest.fn().mockResolvedValue(), markModified: jest.fn(),
})

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
})

test('a finalized report cannot be changed', async () => {
  for (const status of ['finalized', 'submitted']) {
    const r = report(status)
    Report.findById = jest.fn().mockResolvedValue(r)
    const res = makeRes()
    await updateReport(makeReq(treas, { data: { totals: { spent: 1 } }, status }), res)
    expect(res._status).toBe(409)
    expect(r.save).not.toHaveBeenCalled()
    expect(r.data.totals.spent).toBe(47700)
  }
})

test('a finalized report can be marked Submitted, and nothing else changes', async () => {
  const r = report('finalized')
  Report.findById = jest.fn().mockResolvedValue(r)
  const res = makeRes()
  await updateReport(makeReq(chair, { status: 'submitted' }), res)
  expect(res._status).toBeUndefined()
  expect(r.status).toBe('submitted')
  expect(r.data.totals.spent).toBe(47700)
})

test('a draft can still be edited and finalized', async () => {
  const r = report('draft')
  Report.findById = jest.fn().mockResolvedValue(r)
  const res = makeRes()
  await updateReport(makeReq(treas, { data: { totals: { spent: 50000 } }, status: 'finalized' }), res)
  expect(r.status).toBe('finalized')
  expect(r.data.totals.spent).toBe(50000)
})

test('reopening needs a reason, keeps the locked copy, and is logged', async () => {
  const r = report('finalized')
  Report.findById = jest.fn().mockResolvedValue(r)
  let res = makeRes()
  await reopenReport(makeReq(chair, { reason: 'fix' }), res)
  expect(res._status).toBe(400)
  res = makeRes()
  await reopenReport(makeReq(chair, { reason: 'An expense was charged to the wrong program' }), res)
  expect(r.status).toBe('draft')
  expect(r.versions).toHaveLength(1)
  expect(r.versions[0]).toMatchObject({ status: 'finalized', data: { totals: { spent: 47700 } }, reopenedBy: 'c1' })
  expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'REOPEN_REPORT' }))
})

test('a draft does not need reopening', async () => {
  Report.findById = jest.fn().mockResolvedValue(report('draft'))
  const res = makeRes()
  await reopenReport(makeReq(chair, { reason: 'Some long enough reason here' }), res)
  expect(res._status).toBe(400)
})

test('an unknown status is refused when saving', async () => {
  Report.create = jest.fn()
  const res = makeRes()
  await saveReport(makeReq(chair, { title: 'X', status: 'approved' }), res)
  expect(res._status).toBe(400)
  expect(Report.create).not.toHaveBeenCalled()
})

test('only the Chairperson can reopen (route)', () => {
  const src = require('fs').readFileSync(require.resolve('../routes/financeRoutes.js'), 'utf8')
  const line = src.split('\n').find((l) => l.includes("'/reports/:id/reopen'"))
  expect(line).toContain("can('reports.reopen')")
})
