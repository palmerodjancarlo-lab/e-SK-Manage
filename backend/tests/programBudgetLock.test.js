// Test: once a year's Annual Budget is approved, a program's budget changes only through an applied
// budget adjustment (Phase 6, audit F-13). Before approval it is still edited directly.
require('./setup')
const httpMocks = require('node-mocks-http')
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
})
afterEach(() => jest.restoreAllMocks())
const edit = async (body) => { const res = makeRes(); await ctrl.updateProgram(httpMocks.createRequest({ user: CHAIR, params: { id: program._id }, body: { title: 'Liga', ...body } }), res); return res }

test('approved year: editing the budget is refused and points to Budget adjustments', async () => {
  AnnualBudget.exists = jest.fn().mockResolvedValue({ _id: 'ab' })
  const res = await edit({ budget: { mooe: 25000 }, budgetReason: 'More teams joined this year' })
  expect(res._status).toBe(409)
  expect(res._json.message).toMatch(/changes only through a budget adjustment/)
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

test('approved year: a new program with a budget is refused (save it with none, then fund it by adjustment)', async () => {
  AnnualBudget.exists = jest.fn().mockResolvedValue({ _id: 'ab' })
  const res = makeRes()
  await ctrl.createProgram(httpMocks.createRequest({ user: CHAIR, body: { title: 'Clean-up drive', fiscalYear: 2026, budget: { mooe: 5000 } } }), res)
  expect(res._status).toBe(409)
  expect(res._json.message).toMatch(/Save the program with no budget/)
})
