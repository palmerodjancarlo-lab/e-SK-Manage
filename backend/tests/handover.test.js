// Test: the SK handover (audit F-01, Phase 2). The incoming council is checked (one Chairperson, at
// most one Secretary and Treasurer, real active accounts, residency verified, never the technical
// account); the turnover needs the inventory confirmed, makes outgoing officials KK members, gives
// the incoming officials their positions, keeps the old council as a past term and is logged.
// History made by a handover cannot be edited or removed.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/CouncilTerm')
jest.mock('../models/User')
jest.mock('../models/AuditLog')
const CouncilTerm = require('../models/CouncilTerm')
const User = require('../models/User')
const AuditLog = require('../models/AuditLog')
const { saveIncoming, turnover, updateTerm, deleteTerm } = require('../controllers/councilController')

const id = (n) => `64b00000000000000000${String(n).padStart(4, '0')}`
const chair = { _id: id(1), firstName: 'Ana', lastName: 'Cruz', role: 'sk_chairperson' }
const makeReq = (body = {}, params = {}, user = chair) => httpMocks.createRequest({ body, params, user })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const chain = (rows) => ({ select: () => ({ lean: () => Promise.resolve(rows) }) })

// accounts in the database
const people = {
  [id(10)]: { _id: id(10), firstName: 'Liza', lastName: 'Reyes', role: 'kabataan', isActive: true, idVerified: true },
  [id(11)]: { _id: id(11), firstName: 'Mark', lastName: 'Diaz', role: 'kabataan', isActive: true, idVerified: true },
  [id(12)]: { _id: id(12), firstName: 'Joy', lastName: 'Santos', role: 'sk_kagawad', isActive: true, idVerified: true },
  [id(13)]: { _id: id(13), firstName: 'Pia', lastName: 'Lim', role: 'kabataan', isActive: true, idVerified: false },
  [id(14)]: { _id: id(14), firstName: 'Tech', lastName: 'Admin', role: 'system_admin', isActive: true },
  [id(15)]: { _id: id(15), firstName: 'Old', lastName: 'Member', role: 'kabataan', isActive: false, idVerified: true },
}
// the officials in office today
const inOffice = [
  { _id: id(1), firstName: 'Ana', lastName: 'Cruz', role: 'sk_chairperson', termStart: 2023, termEnd: 2026 },
  { _id: id(2), firstName: 'Ben', lastName: 'Lopez', role: 'sk_treasurer', termStart: 2023, termEnd: 2026, idVerified: true },
  { _id: id(3), firstName: 'Old', lastName: 'Admin', role: 'admin', termStart: null, termEnd: null },
  { _id: id(12), firstName: 'Joy', lastName: 'Santos', role: 'sk_kagawad', termStart: 2023, termEnd: 2026 },
]
const mockUsers = () => {
  User.find = jest.fn((filter) => {
    if (filter._id) return chain(filter._id.$in.map((x) => people[x]).filter(Boolean))
    return chain(inOffice.map((u) => ({ ...u })))
  })
  User.bulkWrite = jest.fn().mockResolvedValue({})
}

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  mockUsers()
})

describe('recording the incoming council', () => {
  const save = async (officials) => {
    CouncilTerm.findOne = jest.fn().mockResolvedValue(null)
    const res = makeRes()
    await saveIncoming(makeReq({ startYear: 2026, endYear: 2029, officials }), res)
    return res
  }

  test('refuses a council without exactly one Chairperson', async () => {
    expect((await save([{ user: id(10), role: 'sk_kagawad' }]))._status).toBe(400)
    const two = await save([{ user: id(10), role: 'sk_chairperson' }, { user: id(11), role: 'sk_chairperson' }])
    expect(two._status).toBe(400)
    expect(two._json.message).toMatch(/exactly one SK Chairperson/)
  })

  test('refuses one person in two positions, a second Treasurer, and more than 7 SK Members', async () => {
    expect((await save([{ user: id(10), role: 'sk_chairperson' }, { user: id(10), role: 'sk_treasurer' }]))._json.message).toMatch(/only one position/)
    expect((await save([{ user: id(10), role: 'sk_chairperson' }, { user: id(11), role: 'sk_treasurer' }, { user: id(12), role: 'sk_treasurer' }]))._status).toBe(400)
    const many = [{ user: id(10), role: 'sk_chairperson' }, ...Array.from({ length: 8 }, (_, i) => ({ user: id(100 + i), role: 'sk_kagawad' }))]
    expect((await save(many))._json.message).toMatch(/at most 7/)
  })

  test('refuses the technical account, an inactive account and an unverified KK member', async () => {
    expect((await save([{ user: id(14), role: 'sk_chairperson' }]))._json.message).toMatch(/technical account/)
    expect((await save([{ user: id(15), role: 'sk_chairperson' }]))._json.message).toMatch(/inactive/)
    expect((await save([{ user: id(13), role: 'sk_chairperson' }]))._json.message).toMatch(/Verify Pia Lim/)
  })

  test('saves a valid council as incoming; elected and appointed are set by position', async () => {
    const res = await save([{ user: id(11), role: 'sk_treasurer' }, { user: id(10), role: 'sk_chairperson' }, { user: id(12), role: 'sk_kagawad' }])
    expect(res._status).toBeUndefined()
    const data = CouncilTerm.mock.calls[0][0]
    expect(data.status).toBe('incoming')
    expect(data.officials.map((o) => [o.name, o.role, o.kind])).toEqual([
      ['Liza Reyes', 'sk_chairperson', 'elected'],
      ['Mark Diaz', 'sk_treasurer', 'appointed'],
      ['Joy Santos', 'sk_kagawad', 'elected'],
    ])
    expect(User.bulkWrite).not.toHaveBeenCalled() // no one's position changes before the turnover
    expect(AuditLog.create.mock.calls[0][0].action).toBe('SAVE_INCOMING_COUNCIL')
  })
})

describe('the turnover', () => {
  const incomingTerm = () => ({
    _id: id(500), status: 'incoming', startYear: 2026, endYear: 2029,
    officials: [
      { name: 'Liza Reyes', position: 'SK Chairperson', user: id(10), role: 'sk_chairperson', kind: 'elected' },
      { name: 'Mark Diaz', position: 'SK Treasurer', user: id(11), role: 'sk_treasurer', kind: 'appointed' },
      { name: 'Joy Santos', position: 'SK Member', user: id(12), role: 'sk_kagawad', kind: 'elected' },
    ],
    save: jest.fn().mockResolvedValue(),
  })

  test('needs the inventory confirmed; nothing changes without it', async () => {
    const term = incomingTerm()
    CouncilTerm.findById = jest.fn().mockResolvedValue(term)
    const res = makeRes()
    await turnover(makeReq({}, { id: term._id }), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/inventory/)
    expect(User.bulkWrite).not.toHaveBeenCalled()
    expect(term.save).not.toHaveBeenCalled()
  })

  test('only an incoming council can take office', async () => {
    CouncilTerm.findById = jest.fn().mockResolvedValue({ ...incomingTerm(), status: 'active' })
    const res = makeRes()
    await turnover(makeReq({ inventoryDone: true }, { id: id(500) }), res)
    expect(res._status).toBe(400)
    expect(User.bulkWrite).not.toHaveBeenCalled()
  })

  test('outgoing officials become KK members, incoming get their positions, the old council is kept', async () => {
    const term = incomingTerm()
    CouncilTerm.findById = jest.fn().mockResolvedValue(term)
    CouncilTerm.findOne = jest.fn().mockResolvedValue(null) // first handover: no active term recorded yet
    const res = makeRes()
    await turnover(makeReq({ inventoryDone: true, notes: 'At the barangay hall' }, { id: term._id }), res)
    expect(res._status).toBeUndefined()

    const ops = User.bulkWrite.mock.calls[0][0].map((o) => [String(o.updateOne.filter._id), o.updateOne.update.$set])
    const set = Object.fromEntries(ops)
    // outgoing (including the legacy admin account) → KK member; Joy stays on (re-elected)
    const asKK = { role: 'kabataan', position: '', termEnd: 2026, idVerified: true, idVerifiedBy: chair._id }
    expect(set[id(1)]).toMatchObject(asKK)
    expect(set[id(2)]).toEqual({ role: 'kabataan', position: '', termEnd: 2026 }) // already verified: residency untouched
    expect(set[id(3)]).toMatchObject(asKK)
    expect(set[id(1)].idVerifiedAt).toBeInstanceOf(Date)
    expect(set[id(10)]).toEqual({ role: 'sk_chairperson', termStart: 2026, termEnd: 2029 })
    expect(set[id(11)]).toEqual({ role: 'sk_treasurer', termStart: 2026, termEnd: 2029 })
    expect(set[id(12)]).toEqual({ role: 'sk_kagawad', termStart: 2026, termEnd: 2029 })
    expect(ops.filter(([u]) => u === id(12))).toHaveLength(1)

    // today's officials saved as the past term, linked to their accounts
    const past = CouncilTerm.mock.calls[0][0]
    expect(past.status).toBe('past')
    expect([past.startYear, past.endYear]).toEqual([2023, 2026])
    expect(past.officials.find((o) => o.name === 'Old Admin')).toMatchObject({ role: 'sk_chairperson', position: 'SK Chairperson' })

    expect(term.status).toBe('active')
    expect(term.turnover).toMatchObject({ by: chair._id, inventoryDone: true, notes: 'At the barangay hall' })
    const log = AuditLog.create.mock.calls.find((c) => c[0].action === 'SK_TURNOVER')[0]
    expect(log.details).toMatch(/Ben Lopez \(SK Treasurer\)/)
    const formerPart = log.details.split('now KK members:')[1]
    expect(formerPart).toMatch(/Ana Cruz.*Old Admin.*Ben Lopez/)
    expect(formerPart).not.toMatch(/Joy/) // re-elected: stays an official
  })

  test('a later handover closes the council in office instead of copying it again', async () => {
    const active = { status: 'active', save: jest.fn().mockResolvedValue() }
    CouncilTerm.findById = jest.fn().mockResolvedValue(incomingTerm())
    CouncilTerm.findOne = jest.fn().mockResolvedValue(active)
    const res = makeRes()
    await turnover(makeReq({ inventoryDone: true }, { id: id(500) }), res)
    expect(res._status).toBeUndefined()
    expect(active.status).toBe('past')
    expect(active.endedAt).toBeInstanceOf(Date)
    expect(active.save).toHaveBeenCalled()
    expect(CouncilTerm).not.toHaveBeenCalled() // no new past record
  })

  test('the incoming officials are checked again at the turnover', async () => {
    people[id(11)].isActive = false
    try {
      CouncilTerm.findById = jest.fn().mockResolvedValue(incomingTerm())
      const res = makeRes()
      await turnover(makeReq({ inventoryDone: true }, { id: id(500) }), res)
      expect(res._status).toBe(400)
      expect(User.bulkWrite).not.toHaveBeenCalled()
    } finally { people[id(11)].isActive = true }
  })
})

describe('history made by the handover is kept', () => {
  test('a term in office or one that came from a turnover cannot be edited or removed', async () => {
    for (const t of [{ status: 'active', officials: [] }, { status: 'past', turnover: { at: new Date() }, officials: [] }, { status: 'past', officials: [{ name: 'A', position: 'SK Member', user: id(1) }] }]) {
      CouncilTerm.findById = jest.fn().mockResolvedValue(t)
      CouncilTerm.findByIdAndDelete = jest.fn()
      const res = makeRes()
      await deleteTerm(makeReq({}, { id: id(600) }), res)
      expect(res._status).toBe(409)
      expect(CouncilTerm.findByIdAndDelete).not.toHaveBeenCalled()
    }
    const t = { status: 'active', officials: [], save: jest.fn() }
    CouncilTerm.findById = jest.fn().mockResolvedValue(t)
    const res = makeRes()
    await updateTerm(makeReq({ startYear: 2020, endYear: 2023, officials: [{ name: 'X', position: 'SK Member' }] }, { id: id(600) }), res)
    expect(res._status).toBe(409)
    expect(t.save).not.toHaveBeenCalled()
  })

  test('an older council typed by hand can still be corrected or removed', async () => {
    CouncilTerm.findById = jest.fn().mockResolvedValue({ status: 'past', officials: [{ name: 'A', position: 'SK Member' }] })
    CouncilTerm.findByIdAndDelete = jest.fn().mockResolvedValue({ startYear: 2018, endYear: 2023, officials: [] })
    const res = makeRes()
    await deleteTerm(makeReq({}, { id: id(601) }), res)
    expect(res._status).toBeUndefined()
    expect(CouncilTerm.findByIdAndDelete).toHaveBeenCalled()
  })
})
