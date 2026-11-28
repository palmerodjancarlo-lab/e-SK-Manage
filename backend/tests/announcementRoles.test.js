// Test: SK Members post announcements, and edit or archive only their own;
// the Chairperson and Secretary manage all of them (and alone pin them).
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Announcement')
jest.mock('../models/AuditLog')
jest.mock('../utils/archivable', () => ({ ...jest.requireActual('../utils/archivable'), archiveDoc: jest.fn().mockResolvedValue() }))
const Announcement = require('../models/Announcement')
const AuditLog = require('../models/AuditLog')
const { archiveDoc } = require('../utils/archivable')
const { updateAnnouncement, deleteAnnouncement } = require('../controllers/announcementController')

const member = { _id: 'k1', firstName: 'Ben', lastName: 'Kag', role: 'sk_kagawad' }
const sec = { _id: 's1', firstName: 'Ana', lastName: 'Sec', role: 'sk_secretary' }
const makeReq = (user, body = {}) => httpMocks.createRequest({ user, body, params: { id: '64b0000000000000000000a1' } })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const post = (author) => ({ _id: '64b0000000000000000000a1', title: 'Liga sign-up', author })

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  Announcement.findByIdAndUpdate = jest.fn().mockResolvedValue({ title: 'Liga sign-up' })
})


// The permission a route asks for (config/permissions.js), and which SK roles it lets in
const routeRoles = (file, find) => {
  const src = require('fs').readFileSync(require.resolve(`../routes/${file}`), 'utf8')
  const line = src.split('\n').find((l) => (typeof find === 'string' ? l.includes(find) : find.test(l)))
  const key = line && (line.match(/can\('([a-z_.]+)'\)/) || [])[1]
  const { PERMISSIONS } = require('../config/permissions')
  return key ? [...PERMISSIONS[key]].filter((r) => r !== 'system_admin').sort() : null
}

test('the routes let SK Members post, edit and archive, but not pin', () => {
  const post = ['admin', 'sk_chairperson', 'sk_kagawad', 'sk_secretary']
  expect(routeRoles('announcementRoutes.js', "router.post('/', ")).toEqual(post)
  expect(routeRoles('announcementRoutes.js', "router.put('/:id', ")).toEqual(post)
  expect(routeRoles('announcementRoutes.js', "router.delete('/:id', ")).toEqual(post)
  expect(routeRoles('announcementRoutes.js', "'/:id/pin'")).toEqual(['admin', 'sk_chairperson', 'sk_secretary'])
})

test('an SK Member edits their own announcement', async () => {
  Announcement.findById = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve(post('k1')) }) }))
  const res = makeRes()
  await updateAnnouncement(makeReq(member, { title: 'Liga sign-up (new date)' }), res)
  expect(res._status).toBeUndefined()
  expect(Announcement.findByIdAndUpdate).toHaveBeenCalled()
})

test('an SK Member can’t edit or archive someone else’s announcement', async () => {
  Announcement.findById = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve(post('s1')) }) }))
  let res = makeRes()
  await updateAnnouncement(makeReq(member, { title: 'Changed' }), res)
  expect(res._status).toBe(403)
  expect(Announcement.findByIdAndUpdate).not.toHaveBeenCalled()

  Announcement.findById = jest.fn().mockResolvedValue(post('s1'))
  res = makeRes()
  await deleteAnnouncement(makeReq(member), res)
  expect(res._status).toBe(403)
  expect(archiveDoc).not.toHaveBeenCalled()
})

test('the Secretary archives anyone’s announcement', async () => {
  Announcement.findById = jest.fn().mockResolvedValue(post('k1'))
  const res = makeRes()
  await deleteAnnouncement(makeReq(sec), res)
  expect(archiveDoc).toHaveBeenCalled()
})
