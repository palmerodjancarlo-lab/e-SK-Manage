// ============================================================
// File:    points.test.js
// Author:  Joyzel Saguid
// Group:   CapsG4 — Web Systems and Technologies 2
// Project: e-SK Manage — SK Youth Management System
// Test:    Points — the SK's award matrix ("Aktibong Kabataan"): fixed points per
//          criterion, yearly totals, recognition levels, the KK Assembly rule,
//          scorecard, standings and officer awards. Points are never spent.
// ============================================================

const httpMocks = require('node-mocks-http')

jest.mock('../models/Points')
jest.mock('../models/User')
jest.mock('../models/Setting')
jest.mock('../models/AuditLog')

const Points   = require('../models/Points')
const User     = require('../models/User')
const Setting  = require('../models/Setting')
const AuditLog = require('../models/AuditLog')

const matrix = require('../config/awardMatrix')
const {
  getMatrix, updateRecognition, getMyPoints, getHistory, getLeaderboard, getStandings, awardPoints, bulkAward,
} = require('../controllers/pointsController')

const K1 = '64b000000000000000000001'
const K2 = '64b000000000000000000002'
const K3 = '64b000000000000000000003'

const makeReq = (body = {}, user = null, query = {}) => httpMocks.createRequest({ body, user, query })
const makeRes = () => {
  const res  = httpMocks.createResponse()
  res.json   = jest.fn((data) => { res._json   = data; return res })
  res.status = jest.fn((code) => { res._status = code; return res })
  return res
}
const lean = (v) => ({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(v) }) })

const fakeKab = (id = K1, over = {}) => ({
  _id: id, role: 'kabataan', firstName: 'Joyzel', lastName: 'Saguid', isActive: true, idVerified: true, ...over,
})
const fakeSK = () => ({ _id: 'skid001', role: 'sk_secretary', firstName: 'Angel', lastName: 'Dela Torre' })

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  Setting.findOne = jest.fn(() => lean(null))
})

// ── THE MATRIX ────────────────────────────────────────────────────────────────

describe('award matrix', () => {
  test('points per criterion follow the SK matrix', () => {
    expect(matrix.pointsFor('kk_assembly')).toBe(30)
    expect(matrix.pointsFor('sk_program')).toBe(15)
    expect(matrix.pointsFor('volunteerism')).toBe(10)
    expect(matrix.pointsFor('consultation')).toBe(10)
    expect(matrix.pointsFor('leadership')).toBe(10)
    expect(matrix.pointsFor('active_participation')).toBe(5)
    expect(matrix.pointsFor('made_up')).toBe(0)
  })

  test('levels: Bronze 30, Silver 50, Gold 75, Platinum 100; below 30 is non-qualifying', () => {
    const level = (t) => matrix.classify(t, true).level
    expect([29, 30, 49, 50, 74, 75, 99, 100, 250].map(level))
      .toEqual([null, 'bronze', 'bronze', 'silver', 'silver', 'gold', 'gold', 'platinum', 'platinum'])
    expect(matrix.classify(29, true).levelLabel).toBe('Non-Qualifying')
  })

  test('no KK Assembly attendance → not qualified, whatever the points', () => {
    const s = matrix.classify(120, false)
    expect(s.level).toBe('platinum')      // has the points…
    expect(s.qualified).toBe(false)       // …but no recognition
    expect(matrix.classify(120, true).qualified).toBe(true)
  })

  test('the sample scorecard in the matrix: 90 points with an assembly is Gold', () => {
    const total = 30 + 15 + 15 + 10 + 10 + 10
    expect(total).toBe(90)
    expect(matrix.classify(total, true)).toEqual(expect.objectContaining({ level: 'gold', qualified: true }))
    expect(matrix.classify(total, true).next).toEqual(expect.objectContaining({ key: 'platinum', need: 10 }))
  })

  test('an event can only count as an attendance criterion; anything else falls back to SK program', () => {
    expect(matrix.eventCriterion('kk_assembly')).toBe('kk_assembly')
    expect(matrix.eventCriterion('leadership')).toBe('sk_program')
    expect(matrix.eventCriterion(undefined)).toBe('sk_program')
    expect(matrix.eventCriterion({ $ne: null })).toBe('sk_program')
  })

  test('the evaluation period is the calendar year in Philippine time', () => {
    const p = matrix.periodOf(2026)
    expect(p.start.toISOString()).toBe('2025-12-31T16:00:00.000Z')
    expect(p.end.toISOString()).toBe('2026-12-31T15:59:59.999Z')
  })

  test('getMatrix returns the criteria, the levels and the assembly rule', async () => {
    Setting.findOne = jest.fn(() => lean({ recognition: { gold: 'SK jacket' } }))
    const res = makeRes()
    await getMatrix(makeReq({}, fakeKab()), res)
    expect(res._json.criteria).toHaveLength(6)
    expect(res._json.levels.find((l) => l.key === 'gold').recognition).toBe('SK jacket')           // SK's wording
    expect(res._json.levels.find((l) => l.key === 'bronze').recognition).toBe('Certificate of Recognition') // default
    expect(res._json.assemblyRule).toMatch(/at least one official KK Assembly/)
  })

  test('updateRecognition saves the wording and is audit-logged', async () => {
    Setting.findOneAndUpdate = jest.fn().mockResolvedValue({})
    const res = makeRes()
    await updateRecognition(makeReq({ gold: '  SK jacket ' }, fakeSK()), res)
    expect(Setting.findOneAndUpdate.mock.calls[0][1].$set).toEqual(expect.objectContaining({ 'recognition.gold': 'SK jacket' }))
    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'UPDATE_RECOGNITION' }))
  })

  test('updateRecognition rejects non-text and over-long values', async () => {
    Setting.findOneAndUpdate = jest.fn()
    for (const bad of [{ gold: { $gt: '' } }, { gold: 'x'.repeat(121) }, {}]) {
      const res = makeRes()
      await updateRecognition(makeReq(bad, fakeSK()), res)
      expect(res.status).toHaveBeenCalledWith(400)
    }
    expect(Setting.findOneAndUpdate).not.toHaveBeenCalled()
  })
})

// ── MY SCORECARD ──────────────────────────────────────────────────────────────

describe('getMyPoints', () => {
  const aggregates = ({ totals = [], held = [], by = [], ledger = [] }) => {
    Points.aggregate = jest.fn()
      .mockResolvedValueOnce(totals)
      .mockResolvedValueOnce(held)
      .mockResolvedValueOnce(by)
      .mockResolvedValueOnce(ledger) // spendable balance (redemptionController.ledgerBalance)
  }

  test('spending points on rewards lowers what can be spent, never the total or the level', async () => {
    aggregates({
      totals: [{ _id: K1, total: 55, assemblies: 1 }],
      ledger: [{ _id: 'earned', total: 55 }, { _id: 'redeemed', total: 40 }],
    })
    const res = makeRes()
    await getMyPoints(makeReq({}, fakeKab()), res)
    expect(res._json).toEqual(expect.objectContaining({ total: 55, level: 'silver', redeemable: 15 }))
  })

  test('no records → 0 points, non-qualifying', async () => {
    aggregates({})
    const res = makeRes()
    await getMyPoints(makeReq({}, fakeKab()), res)
    expect(res._json).toEqual(expect.objectContaining({ total: 0, balance: 0, level: null, qualified: false, attendedAssembly: false, held: 0 }))
  })

  test('points only add up — the total is the year’s earned and awarded points', async () => {
    aggregates({
      totals: [{ _id: K1, total: 55, assemblies: 1 }],
      by: [{ _id: 'kk_assembly', total: 30, count: 1 }, { _id: 'sk_program', total: 15, count: 1 }, { _id: 'volunteerism', total: 10, count: 1 }],
    })
    const res = makeRes()
    await getMyPoints(makeReq({}, fakeKab(), { year: '2026' }), res)
    expect(res._json).toEqual(expect.objectContaining({ year: 2026, total: 55, level: 'silver', qualified: true, attendedAssembly: true }))
    expect(res._json.next).toEqual(expect.objectContaining({ key: 'gold', need: 20 }))
    expect(res._json.byCriterion[0]).toEqual(expect.objectContaining({ criterion: 'kk_assembly', label: 'KK Assembly Attendance', total: 30 }))
    // only counted points, within the year
    const match = Points.aggregate.mock.calls[0][0][0].$match
    expect(match.type).toEqual({ $in: ['earned', 'awarded'] })
    expect(match.createdAt.$gte.toISOString()).toBe('2025-12-31T16:00:00.000Z')
  })

  test('enough points but no KK Assembly → not qualified', async () => {
    aggregates({ totals: [{ _id: K1, total: 80, assemblies: 0 }] })
    const res = makeRes()
    await getMyPoints(makeReq({}, fakeKab()), res)
    expect(res._json).toEqual(expect.objectContaining({ total: 80, level: 'gold', qualified: false, attendedAssembly: false }))
  })

  test('held points are reported separately — they are not in the total', async () => {
    aggregates({ totals: [{ _id: K1, total: 20, assemblies: 0 }], held: [{ total: 15 }] })
    const res = makeRes()
    await getMyPoints(makeReq({}, fakeKab()), res)
    expect(res._json.total).toBe(20)
    expect(res._json.held).toBe(15)
  })

  test('nothing is ever subtracted: redeemed entries are not part of the query', async () => {
    aggregates({ totals: [{ _id: K1, total: 50, assemblies: 1 }] })
    await getMyPoints(makeReq({}, fakeKab()), makeRes())
    Points.aggregate.mock.calls.forEach(([pipeline]) => {
      expect(JSON.stringify(pipeline[0].$match)).not.toMatch(/redeemed/)
    })
  })
})

// ── HISTORY ───────────────────────────────────────────────────────────────────

describe('getHistory', () => {
  const chain = (rows) => ({ populate: jest.fn().mockReturnThis(), sort: jest.fn().mockReturnThis(), limit: jest.fn().mockResolvedValue(rows) })

  test('returns the member’s own entries', async () => {
    Points.find = jest.fn().mockReturnValue(chain([{ _id: 'p1', pointsEarned: 30 }, { _id: 'p2', pointsEarned: 15 }]))
    const res = makeRes()
    await getHistory(makeReq({}, fakeKab()), res)
    expect(Points.find).toHaveBeenCalledWith({ user: K1 })
    expect(res._json.history).toHaveLength(2)
  })

  test('can be limited to a year', async () => {
    Points.find = jest.fn().mockReturnValue(chain([]))
    await getHistory(makeReq({}, fakeKab(), { year: '2026' }), makeRes())
    expect(Points.find.mock.calls[0][0].createdAt.$lte.toISOString()).toBe('2026-12-31T15:59:59.999Z')
  })
})

// ── STANDINGS & LEADERBOARD ───────────────────────────────────────────────────

describe('standings', () => {
  const members = [
    { _id: K1, firstName: 'Ana', lastName: 'Cruz', idVerified: true },
    { _id: K2, firstName: 'Ben', lastName: 'Reyes', idVerified: true },
    { _id: K3, firstName: 'Cora', lastName: 'Santos', idVerified: false },
  ]
  beforeEach(() => {
    User.find = jest.fn(() => lean(members))
    Points.aggregate = jest.fn().mockResolvedValue([
      { _id: K1, total: 90, assemblies: 1 },
      { _id: K2, total: 100, assemblies: 0 },   // most points but never attended an assembly
    ])
  })

  test('officers see every active member with total, assembly status and level', async () => {
    const res = makeRes()
    await getStandings(makeReq({}, fakeSK(), { year: '2026' }), res)
    expect(User.find).toHaveBeenCalledWith({ role: 'kabataan', isActive: true })
    const [first, second, third] = res._json.standings
    expect(first).toEqual(expect.objectContaining({ firstName: 'Ben', total: 100, level: 'platinum', qualified: false }))
    expect(second).toEqual(expect.objectContaining({ firstName: 'Ana', total: 90, level: 'gold', qualified: true }))
    expect(third).toEqual(expect.objectContaining({ firstName: 'Cora', total: 0, level: null }))
    expect(res._json.summary).toEqual(expect.objectContaining({ members: 3, qualified: 1, gold: 1, platinum: 0, noAssembly: 1 }))
  })

  test('the leaderboard lists verified members with at least 5 points, highest first', async () => {
    const res = makeRes()
    await getLeaderboard(makeReq({}, fakeKab()), res)
    expect(res._json.leaderboard.map((m) => [m.firstName, m.points])).toEqual([['Ben', 100], ['Ana', 90]])
  })
})

// ── OFFICER AWARDS ────────────────────────────────────────────────────────────

describe('awardPoints', () => {
  beforeEach(() => {
    User.findByIdAndUpdate = jest.fn().mockResolvedValue({})
    Points.create = jest.fn().mockResolvedValue({})
  })

  test('gives the matrix value of the chosen criterion — the officer cannot type an amount', async () => {
    User.findById = jest.fn().mockResolvedValue(fakeKab())
    const res = makeRes()
    await awardPoints(makeReq({ userId: K1, criterion: 'leadership', reason: 'Organized the coastal clean-up', points: 9999 }, fakeSK()), res)
    expect(Points.create).toHaveBeenCalledWith(expect.objectContaining({ pointsEarned: 10, type: 'awarded', criterion: 'leadership' }))
    expect(User.findByIdAndUpdate).toHaveBeenCalledWith(K1, { $inc: { points: 10 } })
    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'AWARD_POINTS' }))
    expect(res._json.message).toMatch(/Awarded 10 points to Joyzel Saguid/)
  })

  test('every member earns the same — no bonus for PWD or age', async () => {
    User.findById = jest.fn().mockResolvedValue(fakeKab(K1, { isPWD: true, birthDate: new Date(Date.now() - 16 * 365.25 * 864e5) }))
    await awardPoints(makeReq({ userId: K1, criterion: 'active_participation', reason: 'Helped at registration' }, fakeSK()), makeRes())
    expect(Points.create).toHaveBeenCalledWith(expect.objectContaining({ pointsEarned: 5 }))
  })

  test('needs a member, a valid criterion and a written reason', async () => {
    User.findById = jest.fn()
    const bad = [
      { criterion: 'leadership', reason: 'Good work' },                          // no member
      { userId: { $ne: null }, criterion: 'leadership', reason: 'Good work' },   // not an id
      { userId: K1, reason: 'Good work' },                                       // no criterion
      { userId: K1, criterion: 'made_up', reason: 'Good work' },
      { userId: K1, criterion: 'leadership' },                                   // no reason
      { userId: K1, criterion: 'leadership', reason: 'ok' },
    ]
    for (const body of bad) {
      const res = makeRes()
      await awardPoints(makeReq(body, fakeSK()), res)
      expect(res.status).toHaveBeenCalledWith(400)
    }
    expect(User.findById).not.toHaveBeenCalled()
    expect(Points.create).not.toHaveBeenCalled()
  })

  test('does not award points to an SK officer or an unverified member', async () => {
    for (const who of [{ _id: K2, role: 'sk_secretary', isActive: true }, fakeKab(K2, { idVerified: false })]) {
      User.findById = jest.fn().mockResolvedValue(who)
      const res = makeRes()
      await awardPoints(makeReq({ userId: K2, criterion: 'leadership', reason: 'Good work' }, fakeSK()), res)
      expect(res.status).toHaveBeenCalledWith(400)
    }
    expect(Points.create).not.toHaveBeenCalled()
  })

  test('bulk award gives each eligible member the criterion’s points', async () => {
    User.find = jest.fn().mockResolvedValue([fakeKab(K1), fakeKab(K2), fakeKab(K3, { idVerified: false })])
    const res = makeRes()
    await bulkAward(makeReq({ userIds: [K1, K2, K3, 'not-an-id'], criterion: 'volunteerism', reason: 'Linis Tawiran clean-up' }, fakeSK()), res)
    expect(Points.create).toHaveBeenCalledTimes(2)           // the unverified member is skipped
    expect(res._json).toEqual(expect.objectContaining({ count: 2, totalPoints: 20 }))
  })
})
