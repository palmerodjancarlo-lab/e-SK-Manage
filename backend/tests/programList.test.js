// Test: the PPA list (GET /programs) carries how many projects and activities each program has,
// with cancelled ones left out, so the list rows can show "1 project · 3 activities" from the records.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Program')
jest.mock('../models/Project')
jest.mock('../models/Activity')
const Program = require('../models/Program')
const Project = require('../models/Project')
const Activity = require('../models/Activity')
const { getPrograms } = require('../controllers/programController')

const chair = { _id: 'c1', role: 'sk_chairperson' }
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
// Program.find(...).populate(...)....sort(...).lean()
const chain = (rows) => { const c = { populate: () => c, sort: () => c, lean: () => Promise.resolve(rows) }; return c }

beforeEach(() => jest.clearAllMocks())

test('each program gets its project and activity counts, cancelled ones left out', async () => {
  Program.find = jest.fn(() => chain([{ _id: 'p1', title: 'Liga', status: 'ongoing' }, { _id: 'p2', title: 'Clean-up', status: 'ongoing' }]))
  Project.aggregate = jest.fn().mockResolvedValue([{ _id: 'p1', n: 1 }])
  Activity.aggregate = jest.fn().mockResolvedValue([{ _id: 'p1', n: 3 }])
  const res = makeRes()
  await getPrograms(httpMocks.createRequest({ user: chair }), res)
  expect(res._json.programs).toEqual([
    expect.objectContaining({ _id: 'p1', projectCount: 1, activityCount: 3 }),
    expect.objectContaining({ _id: 'p2', projectCount: 0, activityCount: 0 }),
  ])
  expect(JSON.stringify(Project.aggregate.mock.calls[0][0])).toContain('"$ne":"cancelled"')
  expect(JSON.stringify(Activity.aggregate.mock.calls[0][0])).toContain('"$ne":"cancelled"')
})

test('no programs: no counting', async () => {
  Program.find = jest.fn(() => chain([]))
  Project.aggregate = jest.fn()
  Activity.aggregate = jest.fn()
  const res = makeRes()
  await getPrograms(httpMocks.createRequest({ user: chair }), res)
  expect(res._json.programs).toEqual([])
  expect(Project.aggregate).not.toHaveBeenCalled()
})
