// Test: who edits a PPA (the SK's decision): the Chairperson and the SK Secretary edit; the Treasurer and
// SK Members only view. The budget, stage, publishing and removal stay with the Chairperson.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Program')
jest.mock('../models/Project')
jest.mock('../models/AuditLog')
jest.mock('../models/Announcement')
jest.mock('../models/User')
jest.mock('../utils/budgetLedger', () => ({ ...jest.requireActual('../utils/budgetLedger'), checkProgramBudget: jest.fn().mockResolvedValue(null) }))
const Program = require('../models/Program')
const Project = require('../models/Project')
const AuditLog = require('../models/AuditLog')
const Announcement = require('../models/Announcement')
const User = require('../models/User')
const { updateProgram, deleteProgram } = require('../controllers/programController')

const chair = { _id: 'c1', firstName: 'Head', lastName: 'Chair', role: 'sk_chairperson' }
const sec = { _id: 's1', firstName: 'Ana', lastName: 'Sec', role: 'sk_secretary' }
const treas = { _id: 't1', firstName: 'Cora', lastName: 'Treas', role: 'sk_treasurer' }
const other = { _id: 'k2', firstName: 'Ben', lastName: 'Kag', role: 'sk_kagawad' }
const makeReq = (body, user, params = { id: 'p1' }) => httpMocks.createRequest({ body, user, params })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const prog = (over = {}) => ({
  _id: 'p1', title: 'Tree Planting', status: 'proposed', fiscalYear: 2026, budget: { mooe: 4300 }, showToKabataan: true,
  toObject() { return { ...this } }, save: jest.fn().mockResolvedValue(), ...over,
})

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  Announcement.updateMany = jest.fn(() => ({ catch: () => {} }))
  Project.find = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve([]) }) }))
  Program.findByIdAndUpdate = jest.fn().mockImplementation(async (id, v) => ({ _id: id, ...v }))
})

test('the Secretary edits the details of any PPA, but not the budget or publishing', async () => {
  const p = prog()
  Program.findById = jest.fn().mockResolvedValue(p)
  const res = makeRes()
  await updateProgram(makeReq({ description: 'With the Environment committee', budget: { mooe: 99999 }, showToKabataan: false }, sec), res)
  expect(res._status).not.toBe(403)
  expect(p.save).toHaveBeenCalled()
  expect(p.description).toBe('With the Environment committee')
  expect(p.budget).toEqual({ mooe: 4300 })
  expect(p.showToKabataan).toBe(true)
})

test('the Secretary can’t change the stage or remove a PPA', async () => {
  Program.findById = jest.fn().mockResolvedValue(prog())
  let res = makeRes()
  await updateProgram(makeReq({ status: 'ongoing' }, sec), res)
  expect(res._status).toBe(403)
  res = makeRes()
  await deleteProgram(makeReq({}, sec), res)
  expect(res._status).toBe(403)
})

test('SK Members only view: they can’t edit or remove', async () => {
  Program.findById = jest.fn().mockResolvedValue(prog())
  let res = makeRes()
  await updateProgram(makeReq({ description: 'x' }, other), res)
  expect(res._status).toBe(403)
  res = makeRes()
  await deleteProgram(makeReq({}, other), res)
  expect(res._status).toBe(403)
})

test('the Treasurer manages the budget with the Chairperson: never the details, stage or removal', async () => {
  const p = prog()
  Program.findById = jest.fn().mockResolvedValue(p)
  let res = makeRes()
  await updateProgram(makeReq({ description: 'Changed by the Treasurer', showToKabataan: false }, treas), res)
  expect(res._status).not.toBe(403)
  expect(p.description).not.toBe('Changed by the Treasurer')
  expect(p.showToKabataan).toBe(true)
  Program.findById = jest.fn().mockResolvedValue(prog())
  res = makeRes()
  await updateProgram(makeReq({ status: 'ongoing' }, treas), res)
  expect(res._status).toBe(403)
  res = makeRes()
  await deleteProgram(makeReq({}, treas), res)
  expect(res._status).toBe(403)
})

test('"officers who can update" is gone: an assignment sent by the Chairperson is ignored', async () => {
  const p = prog()
  Program.findById = jest.fn().mockResolvedValue(p)
  User.find = jest.fn()
  const res = makeRes()
  await updateProgram(makeReq({ assignedOfficers: ['64b0000000000000000000a1'] }, chair), res)
  expect(User.find).not.toHaveBeenCalled()
  expect(p.assignedOfficers).toBeUndefined()
})

test('removing a PPA is the Chairperson’s alone (route)', () => {
  const src = require('fs').readFileSync(require.resolve('../routes/programRoutes.js'), 'utf8')
  const line = src.split('\n').find((l) => l.startsWith("router.delete('/:id',"))
  expect(line).toContain("can('ppa.manage')")
  expect([...require('../config/permissions').PERMISSIONS['ppa.manage']].sort()).toEqual(['admin', 'sk_chairperson'])
})
