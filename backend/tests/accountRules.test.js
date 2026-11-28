// Test: account rules the ISO evaluators asked for — sitio list, Male/Female only, 12-character
// passwords, one account per name, names locked after ID verification, and the Chairperson
// not changing SK officials' passwords.
require('./setup')
const httpMocks = require('node-mocks-http')

jest.mock('../models/User')
jest.mock('../models/AuditLog')
jest.mock('../utils/sendEmail')
jest.mock('../utils/cleanupUser', () => jest.fn().mockResolvedValue())

const User     = require('../models/User')
const AuditLog = require('../models/AuditLog')
const { register, updateProfile } = require('../controllers/authController')
const { resetPassword } = require('../controllers/adminController')
const { SITIOS } = require('../config/barangay')

const makeReq = (body = {}, user = null, params = {}) => httpMocks.createRequest({ body, user, params })
const makeRes = () => {
  const res  = httpMocks.createResponse()
  res.json   = jest.fn((data) => { res._json = data; return res })
  res.status = jest.fn((code) => { res._status = code; return res })
  return res
}
const valid = (over = {}) => ({
  firstName: 'Juan', lastName: 'Santos', email: 'juan@example.com', password: 'a-long-password',
  purok: 'Ilaya', address: 'House 12, near the chapel', sex: 'Male',
  birthDate: new Date(Date.now() - 20 * 365.25 * 864e5).toISOString().slice(0, 10), ...over,
})
// findOne: the email lookup and the name lookup answer separately
const lookups = ({ byEmail = null, byName = null } = {}) =>
  jest.fn((q) => ({ select: jest.fn().mockResolvedValue(q.firstName ? byName : byEmail) }))

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  User.create = jest.fn().mockImplementation(async (d) => ({ _id: 'new1', ...d }))
})

describe('registration', () => {
  test('the sitio must be one of Tawiran’s seven sitios', async () => {
    expect(SITIOS).toEqual(['Ibaba', 'Biglang Awa', 'Ilaya', 'Central 1', 'Central 2', 'Sikatuna', 'Cabatuan'])
    const res = makeRes()
    await register(makeReq(valid({ purok: 'Purok 9' })), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/sitio/i)
  })

  test('"Prefer not to say" is no longer accepted for sex', async () => {
    const res = makeRes()
    await register(makeReq(valid({ sex: 'Prefer not to say' })), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/Male or Female/)
  })

  test('passwords need at least 12 characters', async () => {
    const res = makeRes()
    await register(makeReq(valid({ password: 'short-pass' })), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/12 characters/)
  })

  test('the same full name can’t register again, even typed differently', async () => {
    User.findOne = lookups({ byName: { _id: 'old1' } })
    const res = makeRes()
    await register(makeReq(valid({ firstName: ' juan ', lastName: 'SANTOS', email: 'other@example.com' })), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/already exists/)
    const nameQuery = User.findOne.mock.calls.find(([q]) => q.firstName)[0]
    expect(nameQuery.firstName.test('Juan')).toBe(true)
    expect(nameQuery.lastName.test('santos')).toBe(true)
    expect(nameQuery.lastName.test('Santos-Reyes')).toBe(false)
    expect(User.create).not.toHaveBeenCalled()
  })

  test('a new name registers', async () => {
    User.findOne = lookups()
    const res = makeRes()
    await register(makeReq(valid()), res)
    expect(res._status).toBe(201)
  })
})

describe('profile', () => {
  const me = (over = {}) => ({ _id: 'u1', firstName: 'Juan', lastName: 'Santos', email: 'juan@example.com', role: 'kabataan', purok: 'Ilaya', sex: 'Male', idVerified: true, ...over })
  const saved = () => { User.findByIdAndUpdate = jest.fn(() => ({ select: jest.fn().mockResolvedValue({ _id: 'u1' }) })) }

  test('a verified member can’t change their name', async () => {
    saved()
    const res = makeRes()
    await updateProfile(makeReq({ firstName: 'Johnny', lastName: 'Santos' }, me()), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/Chairperson/i)
    expect(User.findByIdAndUpdate).not.toHaveBeenCalled()
  })

  test('…but can still change their sitio and contact details', async () => {
    saved()
    const res = makeRes()
    await updateProfile(makeReq({ firstName: 'Juan', lastName: 'Santos', purok: 'Cabatuan', contactNumber: '09171234567' }, me()), res)
    const updates = User.findByIdAndUpdate.mock.calls[0][1]
    expect(updates).toMatchObject({ purok: 'Cabatuan', contactNumber: '09171234567' })
    expect(updates).not.toHaveProperty('firstName')
  })

  test('an official can’t change their own name, even before verification', async () => {
    saved()
    const res = makeRes()
    await updateProfile(makeReq({ firstName: 'Juan Miguel', lastName: 'Santos' }, me({ role: 'sk_secretary', idVerified: false })), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/Member Registry/)
    expect(User.findByIdAndUpdate).not.toHaveBeenCalled()
  })

  test('a KK member corrects their name before their ID is verified, and it is logged', async () => {
    saved()
    User.findOne = jest.fn(() => ({ select: jest.fn().mockResolvedValue(null) }))
    AuditLog.create = jest.fn().mockResolvedValue({})
    const res = makeRes()
    await updateProfile(makeReq({ firstName: '  Juan   Miguel ', lastName: 'Santos' }, me({ idVerified: false })), res)
    expect(res._status).not.toBe(400)
    expect(User.findByIdAndUpdate.mock.calls[0][1]).toMatchObject({ firstName: 'Juan Miguel', lastName: 'Santos' })
    expect(User.findOne.mock.calls[0][0]._id).toEqual({ $ne: 'u1' }) // one account per name, not counting their own
    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'CHANGE_OWN_NAME' }))
  })

  test('…but not to a name another account already has, nor to an empty name', async () => {
    saved()
    User.findOne = jest.fn(() => ({ select: jest.fn().mockResolvedValue({ _id: 'other' }) }))
    let res = makeRes()
    await updateProfile(makeReq({ firstName: 'Maria', lastName: 'Cruz' }, me({ idVerified: false })), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/already exists/)
    res = makeRes()
    await updateProfile(makeReq({ firstName: '  ', lastName: 'Santos' }, me({ idVerified: false })), res)
    expect(res._status).toBe(400)
    expect(User.findByIdAndUpdate).not.toHaveBeenCalled()
  })

  test('a sitio outside the list is refused', async () => {
    saved()
    const res = makeRes()
    await updateProfile(makeReq({ purok: 'Somewhere else' }, me()), res)
    expect(res._status).toBe(400)
  })
})

describe('the Chairperson resetting passwords', () => {
  const chair = { _id: 'c1', firstName: 'Head', lastName: 'Chair', role: 'sk_chairperson' }
  test('can’t change an SK official’s password', async () => {
    const official = { _id: 'o1', role: 'sk_treasurer', email: 't@example.com', save: jest.fn() }
    User.findById = jest.fn(() => ({ select: jest.fn().mockResolvedValue(official) }))
    const res = makeRes()
    await resetPassword(makeReq({ newPassword: 'a-long-password' }, chair, { id: 'o1' }), res)
    expect(res._status).toBe(403)
    expect(official.save).not.toHaveBeenCalled()
  })

  test('can still reset a kabataan member’s password (12+ characters)', async () => {
    const member = { _id: 'k1', role: 'kabataan', email: 'k@example.com', save: jest.fn() }
    User.findById = jest.fn(() => ({ select: jest.fn().mockResolvedValue(member) }))
    let res = makeRes()
    await resetPassword(makeReq({ newPassword: 'short' }, chair, { id: 'k1' }), res)
    expect(res._status).toBe(400)
    res = makeRes()
    await resetPassword(makeReq({ newPassword: 'a-long-password' }, chair, { id: 'k1' }), res)
    expect(member.save).toHaveBeenCalled()
  })
})
