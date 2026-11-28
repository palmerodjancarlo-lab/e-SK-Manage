// Test: budget adjustments (Phase 6, audit F-13): realignment and supplemental budget requests inside
// Annual Budget. A request moves no money; each step is recorded; the program budgets change only
// when the Chairperson applies a request that passed every step, after every check is run again.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/AuditLog')
jest.mock('../utils/budgetLedger', () => ({
  ...jest.requireActual('../utils/budgetLedger'),
  checkAdjustment: jest.fn().mockResolvedValue({ errors: [], warnings: [], sources: [] }),
  snapshotOriginal: jest.fn().mockResolvedValue(null),
}))
const AuditLog = require('../models/AuditLog')
const ledger = require('../utils/budgetLedger')
const BudgetAdjustment = require('../models/BudgetAdjustment')
const AnnualBudget = require('../models/AnnualBudget')
const Program = require('../models/Program')
const ctrl = require('../controllers/adjustmentController')

const oid = (n) => `64e00000000000000000${String(n).padStart(4, '0')}`
const CHAIR = { _id: oid(1), role: 'sk_chairperson', firstName: 'Ana', lastName: 'Cruz' }
const TREAS = { _id: oid(2), role: 'sk_treasurer', firstName: 'Ben', lastName: 'Lopez' }
const SEC = { _id: oid(3), role: 'sk_secretary', firstName: 'Carla', lastName: 'Diaz' }
const A = oid(10), B = oid(11)
const DOC = 'https://res.cloudinary.com/demo/letter.pdf'
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const run = async (fn, user, body = {}, id = oid(50)) => { const res = makeRes(); await fn(httpMocks.createRequest({ user, body, params: { id } }), res); return res }
const lean = (v) => ({ lean: async () => v })

let doc
const make = (over = {}) => {
  doc = new BudgetAdjustment({
    _id: oid(50), fiscalYear: 2026, type: 'realignment', reason: 'The venue rental was cheaper than planned; the savings fund the finals.',
    lines: [{ fromProgram: A, fromClass: 'mooe', toProgram: B, toClass: 'mooe', amount: 5000 }],
    documents: [{ name: 'Request letter', url: DOC }], requestedBy: TREAS._id, history: [], ...over,
  })
  doc.save = jest.fn().mockResolvedValue(doc)
  jest.spyOn(BudgetAdjustment, 'findById').mockResolvedValue(doc)
  return doc
}
const approve = (u = CHAIR, over = {}) => run(ctrl.decide, u, { decision: 'approved', resolutionNumber: '15', resolutionDate: '2026-06-01', documentUrl: DOC, majority: true, ...over })

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  ledger.checkAdjustment.mockResolvedValue({ errors: [], warnings: [], sources: [] })
})
afterEach(() => jest.restoreAllMocks())

describe('making a request', () => {
  const body = { fiscalYear: 2026, type: 'realignment', lines: [{ fromProgram: A, fromClass: 'mooe', toProgram: B, toClass: 'mooe', amount: 5000 }], reason: 'The venue rental was cheaper than planned; the savings fund the finals.', documents: [{ name: 'Request letter', url: DOC }] }
  beforeEach(() => {
    jest.spyOn(BudgetAdjustment, 'create').mockImplementation(async (d) => ({ _id: oid(50), ...d, lines: d.lines }))
    jest.spyOn(Program, 'findById')
  })

  test('only for an approved Annual Budget; a draft is still edited directly', async () => {
    jest.spyOn(AnnualBudget, 'findOne').mockReturnValue(lean({ fiscalYear: 2026, status: 'draft' }))
    const res = await run(ctrl.createAdjustment, TREAS, body)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/still a draft/)
  })

  test('needs a reason, a supporting document, and for a supplemental budget where the money comes from', async () => {
    jest.spyOn(AnnualBudget, 'findOne').mockReturnValue(lean({ fiscalYear: 2026, status: 'approved' }))
    expect((await run(ctrl.createAdjustment, TREAS, { ...body, reason: 'savings' }))._json.message).toMatch(/Explain why/)
    expect((await run(ctrl.createAdjustment, TREAS, { ...body, documents: [] }))._json.message).toMatch(/supporting document/)
    const sup = { ...body, type: 'supplemental', lines: [{ toProgram: B, toClass: 'mooe', amount: 5000 }] }
    expect((await run(ctrl.createAdjustment, TREAS, sup))._json.message).toMatch(/§4\.3\.3\.2/)
  })

  test('the checks refuse what the source does not have; nothing is saved', async () => {
    jest.spyOn(AnnualBudget, 'findOne').mockReturnValue(lean({ fiscalYear: 2026, status: 'approved' }))
    ledger.checkAdjustment.mockResolvedValueOnce({ errors: ['“Liga” Supplies & activities: only ₱2,000.00 is not yet committed'], warnings: [], sources: [] })
    const res = await run(ctrl.createAdjustment, TREAS, body)
    expect(res._status).toBe(400)
    expect(BudgetAdjustment.create).not.toHaveBeenCalled()
  })

  test('a valid request is saved as requested and changes no program budget', async () => {
    jest.spyOn(AnnualBudget, 'findOne').mockReturnValue(lean({ fiscalYear: 2026, status: 'approved' }))
    const save = jest.spyOn(Program.prototype, 'save')
    const res = await run(ctrl.createAdjustment, TREAS, body)
    expect(res._status).toBe(201)
    expect(res._json.message).toMatch(/Nothing changes in the budget until it is approved and applied/)
    expect(BudgetAdjustment.create.mock.calls[0][0]).toMatchObject({ type: 'realignment', requestedBy: TREAS._id })
    expect(save).not.toHaveBeenCalled()
  })
})

describe('the steps', () => {
  test('a supplemental budget from available funds needs the Treasurer’s certification covering it', async () => {
    make({ type: 'supplemental', lines: [{ toProgram: B, toClass: 'mooe', amount: 8000 }], sourceOfFunds: { basis: 'certified_available', description: 'Actual 10% share higher than the estimate' } })
    expect((await approve())._json.message).toMatch(/must first certify/)
    await run(ctrl.certify, TREAS, { amount: 6000 })
    expect(doc.certification.amount).toBe(6000)
    expect((await approve())._json.message).toMatch(/certified ₱6,000\.00; this supplemental budget is ₱8,000\.00/)
  })

  test('the SK’s approval needs the resolution number, date, signed copy and a majority', async () => {
    make()
    expect((await approve(CHAIR, { resolutionNumber: '' }))._status).toBe(400)
    expect((await approve(CHAIR, { majority: false }))._json.message).toMatch(/majority/)
    expect((await approve(CHAIR, { documentUrl: '' }))._json.message).toMatch(/signed SK Resolution/)
    await approve()
    expect(doc.status).toBe('sk_approved')
  })

  test('a realignment is not ready until it is recorded who confirmed the resolution is enough (not assumed)', async () => {
    make()
    await approve()
    expect((await run(ctrl.setRoute, CHAIR, { route: 'resolution_confirmed', authority: 'MBO' }))._status).toBe(400)
    await run(ctrl.setRoute, CHAIR, { route: 'resolution_confirmed', authority: 'Municipal Budget Office', reference: 'Letter No. 2026-041', date: '2026-06-03' })
    expect(doc.status).toBe('ready')
    expect(doc.routeConfirmation.authority).toBe('Municipal Budget Office')
  })

  test('a supplemental budget goes through posting, submission and the Sanggunian’s review', async () => {
    make({ type: 'supplemental', lines: [{ toProgram: B, toClass: 'mooe', amount: 8000 }], sourceOfFunds: { basis: 'new_revenue', description: 'Grant from the provincial government' } })
    await approve()
    expect(doc.status).toBe('sk_approved')
    expect((await run(ctrl.recordReview, CHAIR, { result: 'operative', date: '2026-06-20', reference: 'SB Res. 88' }))._status).toBe(400) // not yet submitted
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
    await run(ctrl.recordSubmission, SEC, { postingDate: today, submissionDate: today, reference: 'Transmittal No. 5' })
    expect(doc.status).toBe('for_review')
    expect((await run(ctrl.recordReview, CHAIR, { result: 'deemed_approved' }))._json.message).toMatch(/60 days of review end/)
    await run(ctrl.recordReview, CHAIR, { result: 'returned', date: today, reference: 'SB letter', conditions: 'SKBP Form No. 2 missing' })
    expect(doc.status).toBe('sk_approved')
    await run(ctrl.recordSubmission, SEC, { postingDate: today, submissionDate: today })
    expect(doc.review.result).toBe('')
    expect(doc.status).toBe('for_review')
    await run(ctrl.recordReview, CHAIR, { result: 'operative', date: today, reference: 'SB Res. 88' })
    expect(doc.status).toBe('ready')
  })

  test('declared inoperative: it can never be applied', async () => {
    make({ type: 'supplemental', lines: [{ toProgram: B, toClass: 'mooe', amount: 8000 }], sourceOfFunds: { basis: 'new_revenue', description: 'Grant' } })
    await approve()
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
    await run(ctrl.recordSubmission, SEC, { postingDate: today, submissionDate: today })
    await run(ctrl.recordReview, CHAIR, { result: 'inoperative_entire', date: today, reference: 'SB Res. 90' })
    expect(doc.status).toBe('inoperative')
    expect((await run(ctrl.applyAdjustment, CHAIR))._json.message).toMatch(/already inoperative/)
  })
})

describe('applying', () => {
  const progA = () => { const p = new Program({ _id: A, title: 'Venue', fiscalYear: 2026, createdBy: CHAIR._id, budget: { mooe: 20000 }, totalBudget: 20000 }); p.save = jest.fn().mockResolvedValue(p); return p }
  const progB = () => { const p = new Program({ _id: B, title: 'Finals', fiscalYear: 2026, createdBy: CHAIR._id, budget: { mooe: 10000 }, totalBudget: 10000 }); p.save = jest.fn().mockResolvedValue(p); return p }

  test('not before every step is recorded', async () => {
    make()
    await approve()
    expect((await run(ctrl.applyAdjustment, CHAIR))._json.message).toMatch(/not ready/)
  })

  test('checks again, keeps the approved budget, then moves the money and records it on both programs', async () => {
    make()
    await approve()
    await run(ctrl.setRoute, CHAIR, { route: 'resolution_confirmed', authority: 'Municipal Budget Office', reference: 'Letter 041', date: '2026-06-03' })
    const pa = progA(), pb = progB()
    jest.spyOn(Program, 'find').mockResolvedValue([pa, pb])
    ledger.checkAdjustment.mockResolvedValueOnce({ errors: ['Personal Services would total ₱150,000.00, over 25%'], warnings: [], sources: [] })
    expect((await run(ctrl.applyAdjustment, CHAIR))._status).toBe(400)
    expect(pa.save).not.toHaveBeenCalled()
    const res = await run(ctrl.applyAdjustment, CHAIR)
    expect(res._status).toBeUndefined()
    expect(ledger.snapshotOriginal).toHaveBeenCalledWith(2026)
    expect([pa.budget.mooe, pb.budget.mooe]).toEqual([15000, 15000])
    expect(pb.budgetHistory.at(-1).reason).toBe('Realignment per SK Resolution No. 15')
    expect(doc.status).toBe('applied')
    expect(doc.applied.changes.map((c) => [c.cls, c.from, c.to])).toEqual([['mooe', 20000, 15000], ['mooe', 10000, 15000]])
    expect(AuditLog.create.mock.calls.at(-1)[0].action).toBe('APPLY_BUDGET_ADJUSTMENT')
  })

  test('an applied supplemental budget adds to the year’s funds available', async () => {
    make({ type: 'supplemental', lines: [{ toProgram: B, toClass: 'mooe', amount: 8000 }], sourceOfFunds: { basis: 'new_revenue', description: 'Provincial grant' } })
    await approve()
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
    await run(ctrl.recordSubmission, SEC, { postingDate: today, submissionDate: today })
    await run(ctrl.recordReview, CHAIR, { result: 'operative', date: today, reference: 'SB Res. 88' })
    const pb = progB()
    jest.spyOn(Program, 'find').mockResolvedValue([pb])
    const upd = jest.spyOn(AnnualBudget, 'updateOne').mockResolvedValue({})
    await run(ctrl.applyAdjustment, CHAIR)
    expect(pb.budget.mooe).toBe(18000)
    expect(upd.mock.calls[0][1].$push.supplements).toMatchObject({ amount: 8000, source: 'Provincial grant' })
    expect(ledger.checkAdjustment.mock.calls.at(-1)[0].extra).toBe(8000)
  })
})

describe('withdrawing and who may act', () => {
  test('whoever requested it, or the Chairperson, withdraws it with a reason; the record is kept', async () => {
    make()
    expect((await run(ctrl.withdraw, { ...TREAS, _id: oid(99) }, { reason: 'Not needed any more' }))._status).toBe(403)
    await run(ctrl.withdraw, TREAS, { reason: 'Not needed any more' })
    expect(doc.status).toBe('withdrawn')
    expect((await approve())._json.message).toMatch(/already withdrawn/)
  })

  test('the permission map: only the Treasurer certifies; only the Chairperson decides and applies', () => {
    const { PERMISSIONS } = require('../config/permissions')
    expect(PERMISSIONS['budget.certify_funds']).toEqual(['sk_treasurer'])
    expect(PERMISSIONS['budget.adjust_decide']).toEqual(['admin', 'sk_chairperson'])
    const src = require('fs').readFileSync(require.resolve('../routes/budgetRoutes.js'), 'utf8')
    expect(src).toMatch(/'\/adjustments\/:id\/apply',\s+protect, can\('budget\.adjust_decide'\)/)
    expect(src).not.toMatch(/router\.delete\('\/adjustments/)
  })
})
