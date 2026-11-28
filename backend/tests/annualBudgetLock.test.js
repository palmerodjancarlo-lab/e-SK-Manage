// Test: the Annual Budget is approved only by the SK Chairperson, with the SK Resolution and the signed
// copy, and is locked afterwards (audit F-05, F-30). Reopening needs a reason and stays in its history.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/AnnualBudget')
jest.mock('../models/AuditLog')
jest.mock('../utils/budgetLedger', () => ({
  ...jest.requireActual('../utils/budgetLedger'),
  checkAnnualBudget: jest.fn().mockResolvedValue(null),
  annualSummary: jest.fn().mockResolvedValue({ fiscalYear: 2026 }),
  snapshotOriginal: jest.fn().mockResolvedValue(null),
}))
const AnnualBudget = require('../models/AnnualBudget')
const AuditLog = require('../models/AuditLog')
const { saveAnnual, reopenAnnual } = require('../controllers/budgetController')

const chair = { _id: 'c1', firstName: 'Ana', lastName: 'Cruz', role: 'sk_chairperson' }
const treas = { _id: 't1', firstName: 'Ben', lastName: 'Lopez', role: 'sk_treasurer' }
const makeReq = (user, body = {}) => httpMocks.createRequest({ user, body, params: { year: '2026' }, headers: {} })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const DOC = { url: 'https://res.cloudinary.com/demo/annual-budget.pdf', name: 'Annual Budget FY 2026 (signed)' }
const draft = { fiscalYear: 2026, status: 'draft', beginningBalance: 0, tenPercentShare: 419284.5, otherReceipts: 0, document: { url: DOC.url } }

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  AnnualBudget.findOneAndUpdate = jest.fn().mockResolvedValue({})
})

test('the Treasurer saves figures but cannot approve', async () => {
  AnnualBudget.findOne = jest.fn().mockResolvedValue({ ...draft })
  let res = makeRes()
  await saveAnnual(makeReq(treas, { tenPercentShare: 420000, status: 'approved', resolution: { number: '2025-07', date: '2025-10-16' } }), res)
  expect(res._status).toBe(403)
  res = makeRes()
  await saveAnnual(makeReq(treas, { tenPercentShare: 420000 }), res)
  expect(res._status).toBeUndefined()
  expect(AnnualBudget.findOneAndUpdate).toHaveBeenCalled()
})

test('approving needs the resolution number and date, and the signed copy', async () => {
  AnnualBudget.findOne = jest.fn().mockResolvedValue({ ...draft })
  let res = makeRes()
  await saveAnnual(makeReq(chair, { status: 'approved' }), res)
  expect(res._status).toBe(400)
  expect(res._json.message).toMatch(/Resolution/)
  AnnualBudget.findOne = jest.fn().mockResolvedValue({ ...draft, document: {} })
  res = makeRes()
  await saveAnnual(makeReq(chair, { status: 'approved', resolution: { number: '2025-07', date: '2025-10-16' } }), res)
  expect(res._status).toBe(400)
  expect(res._json.message).toMatch(/signed Annual Budget/)
  expect(AnnualBudget.findOneAndUpdate).not.toHaveBeenCalled()
})

test('the Chairperson approves with the resolution; the step is kept in the history', async () => {
  AnnualBudget.findOne = jest.fn().mockResolvedValue({ ...draft })
  const res = makeRes()
  await saveAnnual(makeReq(chair, { status: 'approved', resolution: { number: '2025-07', date: '2025-10-16' } }), res)
  expect(res._status).toBeUndefined()
  const [, update] = AnnualBudget.findOneAndUpdate.mock.calls[0]
  expect(update.$set).toMatchObject({ status: 'approved', resolution: { number: '2025-07' } })
  expect(update.$push.history).toMatchObject({ action: 'approved', by: 'c1', reason: 'SK Resolution No. 2025-07' })
})

test('an approved budget is locked: figures, signed copy and status cannot change', async () => {
  const approved = { ...draft, status: 'approved', resolution: { number: '2025-07', date: new Date('2025-10-16') } }
  for (const body of [{ tenPercentShare: 500000 }, { status: 'draft' }, { document: DOC }]) {
    AnnualBudget.findOne = jest.fn().mockResolvedValue({ ...approved })
    const res = makeRes()
    await saveAnnual(makeReq(chair, body), res)
    expect(res._status).toBe(409)
  }
  expect(AnnualBudget.findOneAndUpdate).not.toHaveBeenCalled()
  // notes may still change
  AnnualBudget.findOne = jest.fn().mockResolvedValue({ ...approved })
  const res = makeRes()
  await saveAnnual(makeReq(chair, { tenPercentShare: 419284.5, notes: 'Appropriation Ordinance No. 1' }), res)
  expect(res._status).toBeUndefined()
})

test('reopening needs a reason and keeps the approval in the history', async () => {
  const ab = { ...draft, status: 'approved', approvedAt: new Date(), history: [{ action: 'approved' }], save: jest.fn().mockResolvedValue() }
  AnnualBudget.findOne = jest.fn().mockResolvedValue(ab)
  let res = makeRes()
  await reopenAnnual(makeReq(chair, { reason: 'typo' }), res)
  expect(res._status).toBe(400)
  res = makeRes()
  await reopenAnnual(makeReq(chair, { reason: 'The 10% share was typed wrong before approval' }), res)
  expect(ab.status).toBe('draft')
  expect(ab.history.map((h) => h.action)).toEqual(['approved', 'reopened'])
  expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'REOPEN_ANNUAL_BUDGET' }))
})

test('only the Chairperson can reopen (route)', () => {
  const src = require('fs').readFileSync(require.resolve('../routes/budgetRoutes.js'), 'utf8')
  const line = src.split('\n').find((l) => l.includes("'/annual/:year/reopen'"))
  expect(line).toContain("can('budget.reopen')")
})

test('approving keeps a copy of every PPA’s appropriation as approved (Phase 6, audit F-13)', async () => {
  const { snapshotOriginal } = require('../utils/budgetLedger')
  snapshotOriginal.mockClear()
  AnnualBudget.findOne = jest.fn().mockResolvedValue({ ...draft })
  const res = makeRes()
  await saveAnnual(makeReq(chair, { status: 'approved', resolution: { number: '12', date: '2026-01-15' }, document: { url: 'https://res.cloudinary.com/demo/ab.pdf' } }, { year: '2026' }), res)
  expect(res._status).toBeUndefined()
  expect(snapshotOriginal).toHaveBeenCalledWith(2026)
})
