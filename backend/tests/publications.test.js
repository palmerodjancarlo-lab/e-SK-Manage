// Test: quarterly statements for KK members (Phase 7, audit F-27; JMC No. 1 s. 2025 §4.3.6.1–4.3.6.3,
// Annex H). Worked out from the records; prepared → reviewed by another official → certified by the
// Chairperson (frozen) → published with where it was posted; members see published ones only; a
// correction replaces a published statement and says why.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Fund')
jest.mock('../models/Expense')
jest.mock('../models/AnnualBudget')
jest.mock('../models/Program')
jest.mock('../models/AuditLog')
const Fund = require('../models/Fund')
const Expense = require('../models/Expense')
const AnnualBudget = require('../models/AnnualBudget')
const Program = require('../models/Program')
const AuditLog = require('../models/AuditLog')
const Publication = require('../models/Publication')
const { buildStatement } = require('../utils/statement')
const ctrl = require('../controllers/publicationController')

const CHAIR = { _id: '64f1000000000000000000c1', role: 'sk_chairperson', firstName: 'Ana', lastName: 'Cruz' }
const TREAS = { _id: '64f1000000000000000000c2', role: 'sk_treasurer', firstName: 'Ben', lastName: 'Lopez' }
const SEC = { _id: '64f1000000000000000000c3', role: 'sk_secretary', firstName: 'Carla', lastName: 'Diaz' }
const KAB = { _id: '64f1000000000000000000c4', role: 'kabataan', firstName: 'Juan', lastName: 'Santos' }
const lean = (v) => ({ select() { return this }, populate() { return this }, sort() { return this }, lean: async () => v })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const run = async (fn, user, body = {}, id) => { const res = makeRes(); await fn(httpMocks.createRequest({ user, body, params: { id }, query: body }), res); return res }
const PH = (s) => new Date(`${s}T10:00:00+08:00`)

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  AnnualBudget.findOne = jest.fn(() => lean({ fiscalYear: 2026, status: 'approved', beginningBalance: 5000, tenPercentShare: 419284.5, otherReceipts: 0 }))
  Program.find = jest.fn(() => lean([{ budget: { mooe: 60000, personnelServices: 20000 } }]))
  Fund.find = jest.fn(() => lean([
    { sourceType: 'barangay_allocation', amount: 200000, dateReceived: PH('2026-02-10') },
    { sourceType: 'barangay_allocation', amount: 219284.5, dateReceived: PH('2026-05-03') },
    { sourceType: 'donation', amount: 15000, dateReceived: PH('2026-04-02') },
  ]))
  Expense.find = jest.fn(() => lean([
    // paid in two parts: Q1 and Q2
    { amount: 8000, budgetClass: 'mooe', objectCode: '5-02-03-990', paymentTracked: true, payments: [{ amount: 3000, date: PH('2026-03-06') }, { amount: 5000, date: PH('2026-04-06') }, { amount: 999, date: PH('2026-04-07'), voided: true }] },
    // approved before payments were tracked: counts on its approval date
    { amount: 2000, budgetClass: 'ps', objectCode: '', approvedAt: PH('2026-01-20'), dateSpent: PH('2026-01-18') },
    // approved but not paid yet: not an actual expenditure
    { amount: 4000, budgetClass: 'mooe', objectCode: '5-02-03-990', paymentTracked: true, payments: [] },
    // paid in another year
    { amount: 700, budgetClass: 'mooe', paymentTracked: true, payments: [{ amount: 700, date: PH('2025-12-30') }] },
  ]))
})

describe('the statement, from the records', () => {
  test('Q1: receipts and amounts paid by quarter; later quarters left empty', async () => {
    const s = await buildStatement(2026, 1)
    const ten = s.receipts.find((r) => /Ten percent/.test(r.label))
    expect(ten).toMatchObject({ estimate: 419284.5, actual: [200000, null, null, null], total: 200000 })
    const mooe = s.expenditures.find((e) => e.cls === 'mooe')
    expect(mooe).toMatchObject({ estimate: 60000, actual: [3000, null, null, null], total: 3000 })
    const ps = s.expenditures.find((e) => e.cls === 'ps')
    expect(ps.total).toBe(2000)
    expect(s.endingBalance).toBe(5000 + 200000 - 3000 - 2000)
  })

  test('Q2: the year so far; a voided payment and unpaid approvals do not count', async () => {
    const s = await buildStatement(2026, 2)
    const mooe = s.expenditures.find((e) => e.cls === 'mooe')
    expect(mooe.actual).toEqual([3000, 5000, null, null])
    expect(s.receipts.find((r) => r.label === 'Donations')).toMatchObject({ actual: [0, 15000, null, null], total: 15000 })
    expect(s.totalReceipts).toBe(434284.5)
    expect(s.totalExpenditures).toBe(10000)
    expect(s.endingBalance).toBe(429284.5)
    expect(mooe.variance).toBe(52000)
  })
})

describe('the workflow', () => {
  let doc
  const make = (over = {}) => {
    doc = new Publication({ _id: '64f1000000000000000000d1', fiscalYear: 2026, quarter: 1, statement: { totalReceipts: 1 }, prepared: { by: TREAS._id, at: new Date() }, history: [], ...over })
    doc.save = jest.fn().mockResolvedValue(doc)
    jest.spyOn(Publication, 'findById').mockResolvedValue(doc)
    return doc
  }
  afterEach(() => jest.restoreAllMocks())

  test('prepared from the records; not for a quarter that has not started; one at a time', async () => {
    jest.spyOn(Publication, 'findOne').mockReturnValue(lean(null))
    jest.spyOn(Publication, 'create').mockImplementation(async (d) => ({ _id: 'p1', ...d }))
    expect((await run(ctrl.preparePublication, TREAS, { fiscalYear: 2099, quarter: 1 }))._json.message).toMatch(/not started/)
    const res = await run(ctrl.preparePublication, TREAS, { fiscalYear: 2026, quarter: 1 })
    expect(res._status).toBe(201)
    expect(Publication.create.mock.calls[0][0].statement.receipts).toBeDefined()
  })

  test('whoever prepared it cannot review it; only the Chairperson certifies', async () => {
    make()
    expect((await run(ctrl.reviewPublication, TREAS, {}, doc._id))._status).toBe(403)
    await run(ctrl.reviewPublication, SEC, { note: 'Checked against the cash book' }, doc._id)
    expect(doc.status).toBe('under_review')
    expect((await run(ctrl.certifyPublication, TREAS, {}, doc._id))._status).toBe(403)
    await run(ctrl.certifyPublication, CHAIR, {}, doc._id)
    expect(doc.status).toBe('certified')
  })

  test('certified figures are frozen; publishing needs where it was posted', async () => {
    make({ status: 'certified' })
    expect((await run(ctrl.refreshPublication, TREAS, {}, doc._id))._json.message).toMatch(/frozen/)
    expect((await run(ctrl.publishPublication, CHAIR, { places: 'board' }, doc._id))._json.message).toMatch(/three conspicuous places/)
    await run(ctrl.publishPublication, CHAIR, { places: 'SK FPDP board, barangay hall, health center, chapel' }, doc._id)
    expect(doc.status).toBe('published')
    expect(AuditLog.create.mock.calls.at(-1)[0].action).toBe('PUBLISH_STATEMENT')
  })

  test('a published quarter is corrected by a new statement with its reason, which replaces it when published', async () => {
    jest.spyOn(Publication, 'findOne').mockImplementation((q) => lean(q.status === 'published' ? { _id: 'old1' } : null))
    jest.spyOn(Publication, 'create').mockImplementation(async (d) => ({ _id: 'p2', ...d }))
    expect((await run(ctrl.preparePublication, TREAS, { fiscalYear: 2026, quarter: 1 }))._json.message).toMatch(/needs the reason/)
    await run(ctrl.preparePublication, TREAS, { fiscalYear: 2026, quarter: 1, correctionReason: 'A ₱3,000 payment was recorded in the wrong quarter' })
    expect(Publication.create.mock.calls[0][0]).toMatchObject({ replaces: 'old1', correctionReason: expect.stringMatching(/wrong quarter/) })
    make({ status: 'certified', replaces: '64f1000000000000000000e1', correctionReason: 'wrong quarter' })
    const upd = jest.spyOn(Publication, 'updateOne').mockResolvedValue({})
    await run(ctrl.publishPublication, CHAIR, { places: 'SK FPDP board, barangay hall, health center, chapel' }, doc._id)
    expect(upd.mock.calls[0][1].$set.status).toBe('replaced')
  })

  test('KK members get published statements only, with names but no account ids', async () => {
    const find = jest.spyOn(Publication, 'find').mockReturnValue(lean([{ _id: 'p1', fiscalYear: 2026, quarter: 1, statement: {}, prepared: { by: { firstName: 'Ben', lastName: 'Lopez' }, at: new Date() }, reviewed: { by: { firstName: 'Carla', lastName: 'Diaz' } }, certified: { by: { firstName: 'Ana', lastName: 'Cruz' } }, published: { at: new Date(), places: 'board' } }]))
    const res = await run(ctrl.listPublications, KAB, { year: '2026' })
    expect(find.mock.calls[0][0]).toMatchObject({ status: 'published' })
    expect(res._json.publications[0]).toMatchObject({ prepared: { name: 'Ben Lopez' }, certified: { name: 'Ana Cruz' } })
    expect(JSON.stringify(res._json)).not.toMatch(/history/)
  })
})
