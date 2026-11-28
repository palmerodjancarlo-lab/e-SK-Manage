// Test: KK members see only the Fund Utilization reports the SK finalized — the newest copy per
// fiscal year, with only the printed figures (no drafts, no other report types).
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Report')
const Report = require('../models/Report')
const { listPublishedUtilization } = require('../controllers/reportController')

const doc = (year, spent, extra = {}) => ({ fiscalYear: year, asOf: 'November 20, 2026', funds: {}, groups: [], totals: { spent, appropriated: 100000 }, signatories: {}, ...extra })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }

test('only finalized utilization reports, newest per year, printed figures only', async () => {
  let filter
  Report.find = jest.fn((f) => {
    filter = f
    return { select: () => ({ sort: () => ({ lean: () => Promise.resolve([
      { _id: 'r3', fiscalYear: 2026, updatedAt: new Date('2026-11-20'), data: doc(2026, 50000, { privateNote: 'x' }) },
      { _id: 'r2', fiscalYear: 2026, updatedAt: new Date('2026-06-01'), data: doc(2026, 20000) },
      { _id: 'r1', fiscalYear: 2025, updatedAt: new Date('2025-12-20'), data: doc(2025, 90000) },
    ]) }) }) }
  })
  const res = makeRes()
  await listPublishedUtilization(httpMocks.createRequest({ user: { _id: 'k1', role: 'kabataan' } }), res)
  expect(filter).toEqual({ type: 'utilization', status: { $in: ['finalized', 'submitted'] } })
  expect(res._json.reports.map((r) => r._id)).toEqual(['r3', 'r1'])
  expect(res._json.reports[0].data.totals.spent).toBe(50000)
  expect(res._json.reports[0].data.privateNote).toBeUndefined()
})

test('the route is open to every signed-in member and comes before /reports/:id', () => {
  const src = require('fs').readFileSync(require.resolve('../routes/financeRoutes.js'), 'utf8')
  const lines = src.split('\n')
  const pub = lines.findIndex((l) => l.includes("'/reports/published/utilization'"))
  const byId = lines.findIndex((l) => l.includes("router.get('/reports/:id'"))
  expect(pub).toBeGreaterThan(-1)
  expect(pub).toBeLessThan(byId)
  expect(lines[pub]).toContain('protect')
  expect(lines[pub]).not.toContain('authorize(')
})
