// Test: removing a project or activity moves it to the Archive (the ISO evaluators: projects,
// reports and money records are never erased by a remove — only archived, with history and restore)
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Project')
jest.mock('../models/Activity')
jest.mock('../models/Program')
jest.mock('../models/AuditLog')
const Project = require('../models/Project')
const Activity = require('../models/Activity')
const Program = require('../models/Program')
const AuditLog = require('../models/AuditLog')
const { deleteProject, deleteActivity } = require('../controllers/programController')

const chair = { _id: 'c1', firstName: 'Head', lastName: 'Chair', role: 'sk_chairperson' }
const makeReq = (params, body = {}) => httpMocks.createRequest({ params, body, user: chair, headers: {} })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  Project.findByIdAndDelete = jest.fn(); Activity.findByIdAndDelete = jest.fn(); Activity.deleteMany = jest.fn()
  Activity.find = jest.fn().mockResolvedValue([]); Project.find = jest.fn().mockResolvedValue([])
  Project.findByIdAndUpdate = jest.fn().mockResolvedValue({}); Program.findByIdAndUpdate = jest.fn().mockResolvedValue({})
  Program.findById = jest.fn().mockResolvedValue(null)
  Activity.updateMany = jest.fn().mockResolvedValue({})
})

test('a project is archived with its activities, not deleted', async () => {
  const project = { _id: 'pj1', title: 'Seedling nursery', program: 'pg1', save: jest.fn().mockResolvedValue() }
  Project.findById = jest.fn().mockResolvedValue(project)
  const res = makeRes()
  await deleteProject(makeReq({ id: 'pj1' }, { reason: 'Merged into another project' }), res)
  expect(project.archivedAt).toBeInstanceOf(Date)
  expect(project.archiveReason).toBe('Merged into another project')
  expect(project.save).toHaveBeenCalled()
  expect(Activity.updateMany).toHaveBeenCalledWith({ project: 'pj1' }, expect.objectContaining({ $set: expect.objectContaining({ archivedAt: project.archivedAt }) }))
  expect(Project.findByIdAndDelete).not.toHaveBeenCalled()
  expect(Activity.deleteMany).not.toHaveBeenCalled()
  expect(res._json.message).toMatch(/Archive/)
})

test('an activity is archived, not deleted', async () => {
  const activity = { _id: 'a1', title: 'Planting day', project: 'pj1', save: jest.fn().mockResolvedValue() }
  Activity.findById = jest.fn().mockResolvedValue(activity)
  Project.findById = jest.fn().mockResolvedValue({ _id: 'pj1', program: 'pg1' })
  const res = makeRes()
  await deleteActivity(makeReq({ id: 'a1' }), res)
  expect(activity.archivedAt).toBeInstanceOf(Date)
  expect(Activity.findByIdAndDelete).not.toHaveBeenCalled()
})
