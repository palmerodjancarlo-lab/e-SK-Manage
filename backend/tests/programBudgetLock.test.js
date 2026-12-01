// Test: once a year's Annual Budget is approved, a program's budget changes only through an applied
// budget adjustment (Phase 6, audit F-13). Before approval it is still edited directly.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../utils/referenceCode', () => ({ nextReferenceCode: async (y) => `${Number(y) || 2026}-001` }))
jest.mock('../models/AuditLog')
jest.mock('../models/Announcement')
jest.mock('../models/AnnualBudget')
jest.mock('../models/Project')
jest.mock('../utils/budgetLedger', () => ({ ...jest.requireActual('../utils/budgetLedger'), checkProgramBudget: jest.fn().mockResolvedValue(null) }))
const AnnualBudget = require('../models/AnnualBudget')
const AuditLog = require('../models/AuditLog')
const Announcement = require('../models/Announcement')
const Project = require('../models/Project')
const Program = require('../models/Program')
const ctrl = require('../controllers/programController')

const CHAIR = { _id: '64f0000000000000000000c1', role: 'sk_chairperson', firstName: 'Ana', lastName: 'Cruz' }
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
let program
beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  Announcement.updateMany = jest.fn().mockResolvedValue({})
  Announcement.exists = jest.fn().mockResolvedValue(true)
  Project.find = jest.fn(() => ({ select: () => ({ lean: async () => [] }) }))
  program = new Program({ _id: '64f0000000000000000000a1', title: 'Liga', category: 'Sports', fiscalYear: 2026, status: 'ongoing', createdBy: CHAIR._id, budget: { mooe: 20000 }, totalBudget: 20000 })
  program.save = jest.fn().mockResolvedValue(program)
  jest.spyOn(Program, 'findById').mockResolvedValue(program)
  jest.spyOn(Program, 'exists').mockResolvedValue(null) // no other program has the same title
})
afterEach(() => jest.restoreAllMocks())
const edit = async (body) => { const res = makeRes(); await ctrl.updateProgram(httpMocks.createRequest({ user: CHAIR, params: { id: program._id }, body: { title: 'Liga', ...body } }), res); return res }

test('approved year: once the program is approved (Ongoing), editing the budget is refused and points to Budget adjustments', async () => {
  AnnualBudget.exists = jest.fn().mockResolvedValue({ _id: 'ab' })
  const res = await edit({ budget: { mooe: 25000 }, budgetReason: 'More teams joined this year' })
  expect(res._status).toBe(409)
  expect(res._json.message).toMatch(/only be added to, by a supplemental budget.*isn’t moved from one program to another/)
  expect(program.save).not.toHaveBeenCalled()
  expect(program.budget.mooe).toBe(20000)
})

test('approved year: other details can still be edited', async () => {
  AnnualBudget.exists = jest.fn().mockResolvedValue({ _id: 'ab' })
  const res = await edit({ title: 'Liga ng Kabataan 2026' })
  expect(res._status).toBeUndefined()
  expect(program.title).toBe('Liga ng Kabataan 2026')
})

test('draft year: the budget is still edited directly, with its reason', async () => {
  AnnualBudget.exists = jest.fn().mockResolvedValue(null)
  const res = await edit({ budget: { mooe: 25000 }, budgetReason: 'More teams joined this year' })
  expect(res._status).toBeUndefined()
  expect(program.budget.mooe).toBe(25000)
})

test('approved year: a new program gets its budget when it is created (from the money not yet given out)', async () => {
  AnnualBudget.exists = jest.fn().mockResolvedValue({ _id: 'ab' })
  Program.create = jest.fn().mockImplementation(async (d) => ({ _id: 'p9', ...d }))
  require('../models/User').find = jest.fn(() => ({ select: () => ({ lean: async () => [] }) }))
  const res = makeRes()
  await ctrl.createProgram(httpMocks.createRequest({ user: CHAIR, body: { title: 'Clean-up drive', category: 'Environment', fiscalYear: 2026, budget: { mooe: 5000 } } }), res)
  expect(res._status).toBe(201)
  expect(Program.create.mock.calls[0][0]).toMatchObject({ status: 'proposed', budget: expect.objectContaining({ mooe: 5000 }) })
})

test('approved year: a program still Proposed can have its budget corrected, with its reason', async () => {
  AnnualBudget.exists = jest.fn().mockResolvedValue({ _id: 'ab' })
  program.status = 'proposed'
  const res = await edit({ budget: { mooe: 18000 }, budgetReason: 'Typed the wrong amount when creating it' })
  expect(res._status).toBeUndefined()
  expect(program.budget.mooe).toBe(18000)
  expect(program.budgetHistory.at(-1)).toMatchObject({ reason: 'Typed the wrong amount when creating it' })
})

// Money isn't moved between a program's projects once the program is approved (SK Chairperson, 2026-11-29)
describe('project budgets of an approved program', () => {
  const run = async (body) => { const res = makeRes(); await ctrl.updateProject(httpMocks.createRequest({ user: CHAIR, params: { id: 'p1' }, body }), res); return res }
  const project = (over = {}) => ({ _id: '64f0000000000000000000b1', program: program._id, title: 'Finals', status: 'planned', allocatedBudget: 10000, ...over })

  test('can’t be lowered (that would free money for another project)', async () => {
    Project.findById = jest.fn().mockResolvedValue(project())
    const res = await run({ allocatedBudget: 6000 })
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/can’t be lowered: money isn’t moved between projects.*savings/)
  })

  test('while the program is still Proposed, it can still be corrected', async () => {
    program.status = 'proposed'
    Project.findById = jest.fn().mockResolvedValue(project())
    // its activities are estimated at ₱8,000: the next check (not the lock) is what answers
    require('../models/Activity').find = jest.fn(() => ({ select: () => ({ lean: async () => [{ estimatedCost: 8000 }] }) }))
    const res = await run({ allocatedBudget: 6000 })
    expect(res._json.message).toMatch(/activities already add up to ₱8,000\.00/)
  })
})

// Members see a program's documents only when the Chairperson shared them and they are verified
// (e.g. the activity design with its itemized budget, for transparency; SK Chairperson, 2026-11-29)
test('the activity design is a document type', () => {
  expect(require('../utils/documentSchema').DOC_TYPES).toContain('activity_design')
})
