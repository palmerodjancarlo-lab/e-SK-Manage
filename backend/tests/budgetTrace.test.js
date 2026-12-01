// Test: every PPA budget change is traceable — who, when, from → to, and a required reason
// (the ISO evaluators: "each budget allocation should be traceable"); donations given for a
// program are acknowledged to members.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../utils/referenceCode', () => ({ nextReferenceCode: async (y) => `${Number(y) || 2026}-001` }))
jest.mock('../models/Program')
jest.mock('../models/Project')
jest.mock('../models/AuditLog')
jest.mock('../models/Announcement')
jest.mock('../models/AnnualBudget')
jest.mock('../models/User') // the notifications that go with a program (utils/notify) look people up
jest.mock('../models/Notification')
require('../models/AnnualBudget').exists = jest.fn().mockResolvedValue(null) // the year's budget is not approved: budgets can still be edited
jest.mock('../utils/budgetLedger', () => ({ ...jest.requireActual('../utils/budgetLedger'), checkProgramBudget: jest.fn().mockResolvedValue(null) }))
const Program = require('../models/Program')
const Project = require('../models/Project')
const AuditLog = require('../models/AuditLog')
const Announcement = require('../models/Announcement')
const { updateProgram, createProgram } = require('../controllers/programController')

const chair = { _id: 'c1', firstName: 'Head', lastName: 'Chair', role: 'sk_chairperson' }
const makeReq = (body) => httpMocks.createRequest({ body, user: chair, params: { id: 'p1' } })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const prog = () => ({
  _id: 'p1', title: 'Tree Planting', status: 'ongoing', fiscalYear: 2026, budget: { mooe: 4300, personnelServices: 0, capitalOutlay: 0 }, totalBudget: 4300,
  budgetHistory: [], assignedOfficers: [], toObject() { return { ...this } }, save: jest.fn().mockResolvedValue(),
})

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  Announcement.updateMany = jest.fn(() => ({ catch: () => {} }))
  Project.find = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve([]) }) }))
  require('../models/User').find = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve([]) }) }))
})

test('the original appropriation is the first history entry', async () => {
  Program.create = jest.fn().mockImplementation(async (d) => ({ _id: 'p2', ...d }))
  await createProgram(makeReq({ title: 'Feeding Program', fiscalYear: 2026, budget: { mooe: 6000 } }), makeRes())
  const saved = Program.create.mock.calls[0][0]
  expect(saved.budgetHistory).toHaveLength(1)
  expect(saved.budgetHistory[0]).toMatchObject({ reason: 'First budget', to: expect.objectContaining({ mooe: 6000, total: 6000 }) })
})

test('changing a PPA’s budget needs a reason, and is recorded from → to', async () => {
  let p = prog()
  Program.findById = jest.fn().mockResolvedValue(p)
  let res = makeRes()
  await updateProgram(makeReq({ budget: { mooe: 9300 } }), res)
  expect(res._status).toBe(400)
  expect(p.save).not.toHaveBeenCalled()

  p = prog()
  Program.findById = jest.fn().mockResolvedValue(p)
  res = makeRes()
  await updateProgram(makeReq({ budget: { mooe: 9300 }, budgetReason: 'Donation from a local sponsor added' }), res)
  expect(p.save).toHaveBeenCalled()
  expect(p.budgetHistory[0]).toMatchObject({
    by: 'c1', reason: 'Donation from a local sponsor added',
    from: expect.objectContaining({ mooe: 4300, total: 4300 }), to: expect.objectContaining({ mooe: 9300, total: 9300 }),
  })
})

test('editing other details does not ask for a reason or add history', async () => {
  const p = prog()
  Program.findById = jest.fn().mockResolvedValue(p)
  await updateProgram(makeReq({ description: 'Along the river bank', budget: { mooe: 4300 } }), makeRes())
  expect(p.save).toHaveBeenCalled()
  expect(p.budgetHistory).toHaveLength(0)
})
