// ============================================================
// File:    admin.test.js
// Author:  Angel Rose Dela Torre
// Group:   CapsG4 — Web Systems and Technologies 2
// Project: e-SK Manage — SK Youth Management System
// Test:    Admin Controller — users, SK accounts, stats
// ============================================================

const httpMocks = require('node-mocks-http')

jest.mock('../models/User')
jest.mock('../models/AuditLog')
jest.mock('../utils/cleanupUser', () => jest.fn().mockResolvedValue())

const User     = require('../models/User')
const AuditLog = require('../models/AuditLog')

const {
  getUsers, createSKAccount, bulkCreateSK, updateUser,
  toggleActive, deleteUser, getStats, makeKabataan,
} = require('../controllers/adminController')

const makeReq = (body = {}, params = {}, user = null) =>
  httpMocks.createRequest({ body, params, user })

const makeRes = () => {
  const res  = httpMocks.createResponse()
  res.json   = jest.fn((data) => { res._json   = data; return res })
  res.status = jest.fn((code) => { res._status = code; return res })
  return res
}

const fakeUser = (overrides = {}) => ({
  _id:'64abc001', firstName:'Dianne', lastName:'Mantala',
  email:'dianne@eskmanage.com', role:'kabataan',
  municipality:'Santa Cruz', barangay:'Tawiran',
  isActive:true, isVerified:true, points:0,
  save: jest.fn(),
  ...overrides,
})

const fakeAdmin = () => fakeUser({ _id:'64abc000', role:'sk_chairperson', email:'chair@eskmanage.com' })

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
})

// ── GET USERS ─────────────────────────────────────────────────────────────────

describe('getUsers', () => {

  test('returns list of all users', async () => {
    const users = [fakeUser(), fakeUser({ email:'angel@eskmanage.com' })]
    User.find = jest.fn().mockReturnValue({
      sort:   jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      populate: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(users),
    })
    const res = makeRes()
    await getUsers(makeReq({}, {}, fakeAdmin()), res)
    expect(res._json.users.length).toBe(2)
    expect(res._json.users[0].kkStatus).toBe('pending') // KK membership status comes with each account
  })

  test('the technical administrator gets account fields only: no address, ID or birth date', async () => {
    const select = jest.fn().mockReturnThis()
    User.find = jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(), select, populate: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([fakeUser({ birthDate: new Date('2000-01-01') })]),
    })
    const res = makeRes()
    await getUsers(makeReq({}, {}, fakeUser({ _id:'64abc0ff', role:'system_admin' })), res)
    const fields = select.mock.calls[0][0]
    expect(fields).not.toMatch(/address|idDocument|idPhoto|contactNumber|isPWD|sex|civilStatus|password/)
    expect(res._json.users[0].birthDate).toBeUndefined()
    expect(typeof res._json.users[0].age).toBe('number')
  })

  test('returns empty array when no users', async () => {
    User.find = jest.fn().mockReturnValue({
      sort:   jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      populate: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([]),
    })
    const res = makeRes()
    await getUsers(makeReq({}, {}, fakeAdmin()), res)
    expect(res._json.users).toEqual([])
  })
})

// ── CREATE SK ACCOUNT ─────────────────────────────────────────────────────────

describe('createSKAccount', () => {

  test('creates an SK officer account (email normalised)', async () => {
    User.findOne = jest.fn().mockResolvedValue(null)
    User.create  = jest.fn().mockImplementation(async (d) => fakeUser({ ...d, _id:'64abc009' }))
    const req = makeReq({
      firstName:'Mhervin', lastName:'Mabuti', email:'  Mhervin@ESKmanage.com ',
      password:'pass1234-long', role:'sk_kagawad',
    }, {}, fakeAdmin())
    const res = makeRes()
    await createSKAccount(req, res)
    expect(res.status).toHaveBeenCalledWith(201)
    expect(User.create).toHaveBeenCalledWith(expect.objectContaining({ email:'mhervin@eskmanage.com', role:'sk_kagawad' }))
  })

  test('returns 400 if email already registered', async () => {
    User.findOne = jest.fn().mockResolvedValue(fakeUser())
    const req = makeReq({ firstName:'Joyzel', lastName:'Saguid', email:'joyzel@eskmanage.com', password:'pass1234-long', role:'sk_kagawad' }, {}, fakeAdmin())
    const res = makeRes()
    await createSKAccount(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res._json.message).toMatch(/already/i)
  })

  test('returns 400 for a role that is not an SK role', async () => {
    const req = makeReq({ firstName:'Angel', lastName:'Dela Torre', email:'angel@eskmanage.com', password:'pass1234-long', role:'admin' }, {}, fakeAdmin())
    const res = makeRes()
    await createSKAccount(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res._json.message).toMatch(/invalid role/i)
  })

  test('refuses a second SK Treasurer', async () => {
    User.findOne = jest.fn()
      .mockResolvedValueOnce(null)                              // email is free
      .mockResolvedValueOnce(fakeUser({ role:'sk_treasurer' })) // role already filled
    User.create = jest.fn()
    const req = makeReq({ firstName:'Ana', lastName:'Reyes', email:'ana2@eskmanage.com', password:'pass1234-long', role:'sk_treasurer' }, {}, fakeAdmin())
    const res = makeRes()
    await createSKAccount(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(User.create).not.toHaveBeenCalled()
  })
})

describe('bulkCreateSK', () => {
  test('gives each account its own random temporary password when none is typed', async () => {
    User.findOne = jest.fn().mockResolvedValue(null)
    User.create  = jest.fn().mockImplementation(async (d) => fakeUser({ ...d, _id: d.email }))
    const officers = [
      { firstName:'Jose', lastName:'Garcia', email:'jose@eskmanage.com', role:'sk_kagawad' },
      { firstName:'Carla', lastName:'Mendoza', email:'carla@eskmanage.com', role:'sk_kagawad' },
    ]
    const res = makeRes()
    await bulkCreateSK(makeReq({ officers }, {}, fakeAdmin()), res)
    const [a, b] = res._json.created
    expect(a.tempPassword).toMatch(/^sk-[0-9a-f]{16}$/)
    expect(b.tempPassword).toMatch(/^sk-[0-9a-f]{16}$/)
    expect(a.tempPassword).not.toBe(b.tempPassword)
    expect(User.create.mock.calls[0][0].password).toBe(a.tempPassword)
  })
})

// ── UPDATE USER ───────────────────────────────────────────────────────────────

describe('updateUser', () => {

  test('updates personal details only — never role, points or verification', async () => {
    User.findById = jest.fn().mockReturnValue({ select: () => ({ lean: () => Promise.resolve({ role:'kabataan' }) }) })
    User.findByIdAndUpdate = jest.fn().mockReturnValue({ select: jest.fn().mockResolvedValue(fakeUser({ firstName:'Dian' })) })
    const req = makeReq({ firstName:'Dian', role:'sk_chairperson', points:9999, idVerified:true, password:'x' }, { id:'64abc001' }, fakeAdmin())
    const res = makeRes()
    await updateUser(req, res)
    expect(User.findByIdAndUpdate.mock.calls[0][1]).toEqual({ firstName:'Dian' })
    expect(res._json.message).toMatch(/updated/i)
  })

  test('returns 404 for an unknown user', async () => {
    User.findById = jest.fn().mockReturnValue({ select: () => ({ lean: () => Promise.resolve(null) }) })
    User.findByIdAndUpdate = jest.fn().mockReturnValue({ select: jest.fn().mockResolvedValue(null) })
    const res = makeRes()
    await updateUser(makeReq({ firstName:'X' }, { id:'64abc001' }, fakeAdmin()), res)
    expect(res.status).toHaveBeenCalledWith(404)
  })
})

// ── TOGGLE ACTIVE ─────────────────────────────────────────────────────────────

describe('toggleActive', () => {

  test('deactivates an active user', async () => {
    const user = fakeUser({ isActive:true })
    user.save  = jest.fn().mockResolvedValue(user)
    User.findById = jest.fn().mockResolvedValue(user)
    const res = makeRes()
    await toggleActive(makeReq({}, { id:user._id }, fakeAdmin()), res)
    expect(user.isActive).toBe(false)
    expect(user.save).toHaveBeenCalled()
  })

  test('re-activates an inactive user', async () => {
    const user = fakeUser({ isActive:false })
    user.save  = jest.fn().mockResolvedValue(user)
    User.findById = jest.fn().mockResolvedValue(user)
    const res = makeRes()
    await toggleActive(makeReq({}, { id:user._id }, fakeAdmin()), res)
    expect(user.isActive).toBe(true)
  })

  test('returns 404 if user not found', async () => {
    User.findById = jest.fn().mockResolvedValue(null)
    const res = makeRes()
    await toggleActive(makeReq({}, { id:'nonexistent' }, fakeAdmin()), res)
    expect(res.status).toHaveBeenCalledWith(404)
  })
})

// ── DELETE USER ───────────────────────────────────────────────────────────────

describe('deleteUser', () => {

  test('moves the account to the Archive: blocked from signing in, restorable', async () => {
    const u = fakeUser()
    User.findOne = jest.fn().mockResolvedValue(u)
    const res = makeRes()
    await deleteUser(makeReq({}, { id:'64abc001' }, fakeAdmin()), res)
    expect(User.findOne).toHaveBeenCalledWith({ _id:'64abc001', archivedAt:null })
    expect(u.isActive).toBe(false)
    expect(u.archivedAt).toBeInstanceOf(Date)
    expect(u.archivedWasActive).toBe(true)
    expect(res._json.message).toMatch(/Archive/)
  })

  test('the Chairperson cannot remove their own account', async () => {
    const res = makeRes()
    await deleteUser(makeReq({}, { id:'64abc000' }, fakeAdmin()), res)
    expect(res._status).toBe(400)
  })

  test('returns 404 when there is no such user', async () => {
    User.findOne = jest.fn().mockResolvedValue(null)
    const res = makeRes()
    await deleteUser(makeReq({}, {}, fakeAdmin()), res)
    expect(res.status).toHaveBeenCalledWith(404)
    expect(AuditLog.create).not.toHaveBeenCalled()
  })
})

// ── GET STATS ─────────────────────────────────────────────────────────────────

describe('getStats', () => {

  test('returns member, kabataan and officer counts', async () => {
    // total, active, kabataan, officials, male, female, PWD, verified
    User.countDocuments = jest.fn()
    for (const n of [10, 8, 6, 4, 3, 3, 1, 5]) User.countDocuments.mockResolvedValueOnce(n)
    const yearsAgo = (y) => new Date(Date.now() - y * 365.25 * 864e5 - 30 * 864e5)
    User.find = jest.fn().mockReturnValue({ select: () => ({ lean: () => Promise.resolve([
      { birthDate: yearsAgo(16), purok: 'Purok 1' }, { birthDate: yearsAgo(20), purok: 'Purok 1' },
      { birthDate: yearsAgo(24), purok: 'Purok 2' }, { birthDate: yearsAgo(29), purok: '' }, { purok: 'Purok 1' },
    ]) }) })
    const res = makeRes()
    await getStats(makeReq(), res)
    expect(res._json.stats).toEqual(expect.objectContaining({
      totalUsers:10, activeUsers:8, kabataanCount:6, skOfficialCount:4,
      maleCount:3, femaleCount:3, pwdCount:1, verifiedCount:5,
    }))
  })

  test('groups kabataan by the SK age groups and by purok', async () => {
    User.countDocuments = jest.fn().mockResolvedValue(0)
    const yearsAgo = (y) => new Date(Date.now() - y * 365.25 * 864e5 - 30 * 864e5)
    User.find = jest.fn().mockReturnValue({ select: () => ({ lean: () => Promise.resolve([
      { birthDate: yearsAgo(16), purok: 'Purok 1' }, { birthDate: yearsAgo(20), purok: 'Purok 1' },
      { birthDate: yearsAgo(24), purok: 'Purok 2' }, { birthDate: yearsAgo(29), purok: '' }, { purok: 'Purok 1' },
    ]) }) })
    const res = makeRes()
    await getStats(makeReq(), res)
    expect(res._json.stats.ageGroups).toEqual({ child: 1, core: 2, young: 1, unknown: 1 })
    expect(res._json.stats.byPurok).toEqual([
      { purok: 'Purok 1', count: 3 }, { purok: 'Purok 2', count: 1 }, { purok: 'Not stated', count: 1 },
    ])
  })
})

describe('makeKabataan — ending an official’s position', () => {
  test('an SK Secretary becomes a KK member; the change is audit-logged', async () => {
    const sec = fakeUser({ _id: '64abc010', role: 'sk_secretary', position: 'SK Secretary', idVerified: true })
    User.findById = jest.fn().mockResolvedValue(sec)
    AuditLog.create = jest.fn().mockResolvedValue({})
    const res = makeRes()
    await makeKabataan(makeReq({}, { id: '64abc010' }, fakeAdmin()), res)
    expect(sec.role).toBe('kabataan')
    expect(sec.position).toBe('')
    expect(sec.termEnd).toBe(new Date().getFullYear())
    expect(sec.save).toHaveBeenCalled()
    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'END_OFFICIAL' }))
  })

  test('the Chairperson, a member and oneself are refused', async () => {
    const admin = fakeAdmin()
    for (const who of [fakeUser({ _id: '64abc011', role: 'sk_chairperson' }), fakeUser({ _id: '64abc012', role: 'kabataan' }), admin]) {
      User.findById = jest.fn().mockResolvedValue(who)
      const res = makeRes()
      await makeKabataan(makeReq({}, { id: who._id }, admin), res)
      expect(res._status).toBe(400)
      expect(who.save).not.toHaveBeenCalled()
    }
  })

  test('only the Chairperson (or admin) may call it', () => {
    const src = require('fs').readFileSync(require.resolve('../routes/adminRoutes.js'), 'utf8')
    const line = src.split('\n').find((l) => l.includes('/make-kabataan'))
    expect(line).toContain("can('officials.appoint')")
  })
})

// ── TECHNICAL ADMINISTRATOR (Phase 2) ─────────────────────────────────────────

describe('the technical administrator account is protected from the SK', () => {
  const sysadmin = () => fakeUser({ _id:'64abc0ff', role:'system_admin', email:'it@eskmanage.com' })

  test('the Chairperson cannot deactivate, reset, archive or edit it', async () => {
    const target = sysadmin()
    User.findById = jest.fn().mockResolvedValue(target)
    let res = makeRes()
    await toggleActive(makeReq({}, { id: target._id }, fakeAdmin()), res)
    expect(res._status).toBe(403)
    expect(target.save).not.toHaveBeenCalled()

    User.findOne = jest.fn().mockResolvedValue(target)
    res = makeRes()
    await deleteUser(makeReq({ reason: 'Not needed any more' }, { id: target._id }, fakeAdmin()), res)
    expect(res._status).toBe(403)

    User.findById = jest.fn().mockReturnValue({ select: () => ({ lean: () => Promise.resolve({ role:'system_admin' }) }) })
    User.findByIdAndUpdate = jest.fn()
    res = makeRes()
    await updateUser(makeReq({ firstName:'X' }, { id: target._id }, fakeAdmin()), res)
    expect(res._status).toBe(403)
    expect(User.findByIdAndUpdate).not.toHaveBeenCalled()
  })

  test('another technical administrator can', async () => {
    const target = sysadmin()
    target.save = jest.fn().mockResolvedValue(target)
    User.findById = jest.fn().mockResolvedValue(target)
    const res = makeRes()
    await toggleActive(makeReq({}, { id: target._id }, fakeUser({ _id:'64abc0fe', role:'system_admin' })), res)
    expect(res._status).toBeUndefined()
    expect(target.isActive).toBe(false)
  })
})
