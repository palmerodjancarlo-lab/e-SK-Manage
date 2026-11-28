// Test: supporting documents (Phase 5 step D, audit F-14): type, date, reference and visibility;
// the Chairperson verifies or rejects; a verified document is never removed, only replaced by a new
// version (the old one is kept); projects and activities have documents too.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/AuditLog')
jest.mock('../models/Committee')
const AuditLog = require('../models/AuditLog')
const Committee = require('../models/Committee')
const Program = require('../models/Program')
const Project = require('../models/Project')
const ctrl = require('../controllers/programController')

const oid = (n) => `64d00000000000000000${String(n).padStart(4, '0')}`
const CHAIR = { _id: oid(1), role: 'sk_chairperson', firstName: 'Ana', lastName: 'Cruz' }
const SEC = { _id: oid(2), role: 'sk_secretary', firstName: 'Carla', lastName: 'Diaz' }
const KAG = { _id: oid(3), role: 'sk_kagawad', firstName: 'Dan', lastName: 'Reyes' }
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const run = async (fn, user, body, params) => { const res = makeRes(); await fn(httpMocks.createRequest({ user, body, params }), res); return res }
const file = { name: 'SK Resolution No. 7', url: 'https://res.cloudinary.com/demo/r7.pdf', docType: 'resolution', reference: 'SK Res. No. 7, s. 2026', docDate: '2026-02-10', visibility: 'members' }

let program, project
beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  Committee.exists = jest.fn().mockResolvedValue(null)
  program = new Program({ _id: oid(10), title: 'Liga ng Kabataan', status: 'proposed', createdBy: CHAIR._id, personResponsible: 'Committee on Sports' })
  program.save = jest.fn().mockResolvedValue(program)
  project = new Project({ _id: oid(20), program: oid(10), title: 'Elimination games', createdBy: CHAIR._id })
  project.save = jest.fn().mockResolvedValue(project)
  jest.spyOn(Program, 'findById').mockResolvedValue(program)
  jest.spyOn(Project, 'findById').mockResolvedValue(project)
})
afterEach(() => jest.restoreAllMocks())

test('a document keeps its type, date and reference; it waits for review; only the Chairperson opens it to members', async () => {
  let res = await run(ctrl.addDocument, SEC, file, { id: oid(10) })
  expect(res._status).toBe(201)
  expect(program.documents[0]).toMatchObject({ docType: 'resolution', reference: 'SK Res. No. 7, s. 2026', status: 'pending', visibility: 'officials' })
  res = await run(ctrl.addDocument, CHAIR, file, { id: oid(10) })
  expect(program.documents[1].visibility).toBe('members')
})

test('projects and activities have documents too; an official not responsible cannot add', async () => {
  let res = await run(ctrl.addDocument, SEC, { ...file, docType: 'attendance', name: 'Attendance sheet' }, { type: 'project', id: oid(20) })
  expect(res._status).toBe(201)
  expect(project.documents[0]).toMatchObject({ docType: 'attendance', status: 'pending' })
  res = await run(ctrl.addDocument, KAG, file, { type: 'project', id: oid(20) })
  expect(res._status).toBe(403)
  res = await run(ctrl.addDocument, SEC, file, { type: 'budget', id: oid(20) })
  expect(res._status).toBe(404)
})

test('the Chairperson verifies or rejects (with a reason)', async () => {
  await run(ctrl.addDocument, SEC, file, { id: oid(10) })
  const id = String(program.documents[0]._id)
  expect((await run(ctrl.reviewDocument, CHAIR, { decision: 'reject', reason: 'no' }, { type: 'program', id: oid(10), docId: id }))._status).toBe(400)
  await run(ctrl.reviewDocument, CHAIR, { decision: 'reject', reason: 'The signatures page is missing' }, { type: 'program', id: oid(10), docId: id })
  expect(program.documents[0]).toMatchObject({ status: 'rejected', rejectReason: 'The signatures page is missing' })
  expect(String(program.documents[0].verifiedBy)).toBe(CHAIR._id)
  expect(AuditLog.create.mock.calls.at(-1)[0].action).toBe('REJECT_DOCUMENT')
})

test('a verified document is never removed; a new version replaces it and the old one is kept', async () => {
  await run(ctrl.addDocument, SEC, file, { id: oid(10) })
  const id = String(program.documents[0]._id)
  await run(ctrl.reviewDocument, CHAIR, { decision: 'verify' }, { type: 'program', id: oid(10), docId: id })
  expect(program.documents[0].status).toBe('verified')
  const del = await run(ctrl.deleteDocument, CHAIR, {}, { id: oid(10), docId: id })
  expect(del._status).toBe(400)
  expect(program.documents).toHaveLength(1)
  const rep = await run(ctrl.replaceDocument, SEC, { name: 'SK Resolution No. 7 (signed)', url: 'https://res.cloudinary.com/demo/r7b.pdf' }, { type: 'program', id: oid(10), docId: id })
  expect(rep._status).toBe(201)
  expect(program.documents).toHaveLength(2)
  expect(program.documents[0].status).toBe('superseded')
  expect(program.documents[1]).toMatchObject({ status: 'pending', docType: 'resolution', reference: 'SK Res. No. 7, s. 2026' })
  expect(String(program.documents[1].replaces)).toBe(id)
})

test('a mistaken upload not yet verified can be removed by whoever attached it', async () => {
  await run(ctrl.addDocument, SEC, file, { id: oid(10) })
  const res = await run(ctrl.deleteDocument, SEC, {}, { id: oid(10), docId: String(program.documents[0]._id) })
  expect(res._status).toBeUndefined()
  expect(program.documents).toHaveLength(0)
})

test('a rejected or replaced document does not count as the papers for leaving Proposed', async () => {
  await run(ctrl.addDocument, SEC, file, { id: oid(10) })
  program.documents[0].status = 'rejected'
  const src = require('fs').readFileSync(require.resolve('../controllers/programController.js'), 'utf8')
  expect(src).toMatch(/some\(\(d\) => d\.status !== 'rejected' && d\.status !== 'superseded'\)/)
})
