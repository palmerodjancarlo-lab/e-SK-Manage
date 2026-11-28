// Test: KK members register from an announcement (e.g. the Liga); the SK gives points from the list once
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Announcement')
jest.mock('../models/Registration')
jest.mock('../models/AuditLog')
jest.mock('../models/User')
const Announcement = require('../models/Announcement')
const Registration = require('../models/Registration')
const AuditLog = require('../models/AuditLog')
const User = require('../models/User')
const { register, unregister } = require('../controllers/announcementController')

const member = { _id: 'k1', firstName: 'Juan', lastName: 'Santos', role: 'kabataan' }
const makeReq = (user, params = { id: 'a1' }) => httpMocks.createRequest({ user, params })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const lean = (v) => ({ lean: () => Promise.resolve(v) })
const day = (n) => new Date(Date.now() + n * 864e5)
const liga = (reg = {}) => ({ _id: 'a1', title: 'Liga 2026', registration: { open: true, closesAt: day(5), limit: 0, ...reg } })
// born 20 years and a few days ago
const birth = new Date(); birth.setFullYear(birth.getFullYear() - 20); birth.setDate(birth.getDate() - 3)

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  Registration.countDocuments = jest.fn().mockResolvedValue(0)
  Registration.create = jest.fn().mockResolvedValue({})
  Registration.exists = jest.fn().mockResolvedValue(null)
  User.findById = jest.fn(() => ({ select: () => lean({ _id: 'k1', firstName: 'Juan', lastName: 'Santos', birthDate: birth, purok: 'Ilaya', isActive: true }) }))
})

test('a member registers; name, age and sitio come from the profile', async () => {
  Announcement.findById = jest.fn(() => lean(liga()))
  const res = makeRes()
  await register(makeReq(member), res)
  expect(res._status).toBe(201)
  expect(Registration.create).toHaveBeenCalledWith({ announcement: 'a1', user: 'k1', name: 'Juan Santos', age: 20, sitio: 'Ilaya' })
})

test('registering twice is refused — even when the list is full, they hear they are already on it', async () => {
  Announcement.findById = jest.fn(() => lean(liga({ limit: 1 })))
  Registration.countDocuments = jest.fn().mockResolvedValue(1)
  Registration.exists = jest.fn().mockResolvedValue({ _id: 'r1' })
  let res = makeRes()
  await register(makeReq(member), res)
  expect(res._status).toBe(400)
  expect(res._json.message).toMatch(/already registered/)
  // two taps at the same moment: the database's one-per-member rule answers the same
  Registration.exists = jest.fn().mockResolvedValue(null)
  Registration.countDocuments = jest.fn().mockResolvedValue(0)
  Registration.create = jest.fn().mockRejectedValue(Object.assign(new Error('dup'), { code: 11000 }))
  res = makeRes()
  await register(makeReq(member), res)
  expect(res._json.message).toMatch(/already registered/)
})

test('closed, past its last day, full, or not taking registrations: refused', async () => {
  for (const [ann, msg, count] of [
    [liga({ open: false }), /does not take registrations/, 0],
    [liga({ closesAt: day(-1) }), /closed/, 0],
    [liga({ limit: 2 }), /full/, 2],
  ]) {
    Announcement.findById = jest.fn(() => lean(ann))
    Registration.countDocuments = jest.fn().mockResolvedValue(count)
    const res = makeRes()
    await register(makeReq(member), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(msg)
  }
  expect(Registration.create).not.toHaveBeenCalled()
})

test('the last day itself is still open', async () => {
  Announcement.findById = jest.fn(() => lean(liga({ closesAt: day(0) })))
  const res = makeRes()
  await register(makeReq(member), res)
  expect(res._status).toBe(201)
})

test('a member can cancel while open, but not after points were given', async () => {
  Announcement.findById = jest.fn(() => lean(liga()))
  const reg = { pointsAwardedAt: null, deleteOne: jest.fn().mockResolvedValue({}) }
  Registration.findOne = jest.fn().mockResolvedValue(reg)
  let res = makeRes()
  await unregister(makeReq(member), res)
  expect(reg.deleteOne).toHaveBeenCalled()

  const given = { pointsAwardedAt: new Date(), deleteOne: jest.fn() }
  Registration.findOne = jest.fn().mockResolvedValue(given)
  res = makeRes()
  await unregister(makeReq(member), res)
  expect(res._status).toBe(400)
  expect(given.deleteOne).not.toHaveBeenCalled()
})

test('only the SK reads the lists; only KK members register', () => {
  const src = require('fs').readFileSync(require.resolve('../routes/announcementRoutes.js'), 'utf8')
  const { PERMISSIONS } = require('../config/permissions')
  expect(src).toMatch(/'\/:id\/registrations',\s+protect, can\('registrations\.view'\)/)
  expect(src).toMatch(/'\/:id\/register',\s+protect, can\('registrations\.join'\)/)
  expect([...PERMISSIONS['registrations.view']].sort()).toEqual(['admin', 'sk_chairperson', 'sk_kagawad', 'sk_secretary'])
  expect(PERMISSIONS['registrations.join']).toEqual(['kabataan'])
})
