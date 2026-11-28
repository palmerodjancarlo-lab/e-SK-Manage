// Test: achievements and avatars for KK members — achievements come from what members already do,
// items are bought with points (like rewards) or unlocked free by an achievement, and only owned
// items can be worn. No points are ever added by any of this.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/AvatarItem')
jest.mock('../models/User')
jest.mock('../models/Points')
jest.mock('../models/Meeting')
jest.mock('../models/Suggestion')
jest.mock('../models/AuditLog')
const AvatarItem = require('../models/AvatarItem')
const User = require('../models/User')
const Points = require('../models/Points')
const Meeting = require('../models/Meeting')
const Suggestion = require('../models/Suggestion')
const AuditLog = require('../models/AuditLog')
const { statsFor, achievementsFrom } = require('../utils/gamification')
const { getItem, saveLook } = require('../controllers/gamificationController')

const ID = '64b0000000000000000000d1'
const member = { _id: ID, firstName: 'Juan', lastName: 'Santos', role: 'kabataan', idVerified: true, isActive: true }
const makeReq = (params, body = {}) => httpMocks.createRequest({ params, body, user: member })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const lean = (v) => ({ lean: () => Promise.resolve(v) })
const chain = (v) => ({ select: () => ({ lean: () => Promise.resolve(v), sort: () => ({ lean: () => Promise.resolve(v) }) }) })
const M = (n) => `64b00000000000000000${String(n).padStart(4, '0')}`

const setStats = ({ entries = [], past = [], feedback = 0, suggestions = 0 }) => {
  Points.find = jest.fn(() => chain(entries))
  Meeting.find = jest.fn(() => chain(past))
  Meeting.countDocuments = jest.fn().mockResolvedValue(feedback)
  Suggestion.countDocuments = jest.fn().mockResolvedValue(suggestions)
}

// The catalog is already in place in these tests
const ITEMS = [
  { key: 'hair-shortFlat', kind: 'hair', name: 'Short flat', cost: 0, unlock: '', isActive: true },
  { key: 'hair-winterHat1', kind: 'hair', name: 'Beanie', cost: 20, unlock: '', isActive: true },
  { key: 'top-blazerAndShirt', kind: 'top', name: 'Blazer', cost: 0, unlock: 'assembly', isActive: true },
  { key: 'acc-prescription01', kind: 'accessory', name: 'Glasses', cost: 10, unlock: '', isActive: true },
]
const catalogReady = () => {
  AvatarItem.deleteMany = jest.fn(() => ({ catch: () => Promise.resolve() }))
  AvatarItem.find = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve(ITEMS.map((i) => ({ key: i.key }))) }), sort: () => ({ lean: () => Promise.resolve(ITEMS) }) }))
  AvatarItem.insertMany = jest.fn().mockResolvedValue([])
}
beforeEach(() => { jest.clearAllMocks(); AuditLog.create = jest.fn().mockResolvedValue({}); catalogReady() })

test('achievements and the longest streak come from check-ins', async () => {
  const now = new Date()
  const ev = (n, crit = 'sk_program') => ({ meeting: M(n), criterion: crit, type: 'earned', pointsEarned: 15, createdAt: now })
  setStats({
    entries: [ev(1, 'kk_assembly'), ev(2), ev(3), ev(5, 'volunteerism')],
    past: [1, 2, 3, 4, 5].map((n) => ({ _id: M(n) })),
    suggestions: 1,
  })
  const s = await statsFor({ _id: ID, purok: 'Ilaya' })
  expect(s).toMatchObject({ events: 4, assemblies: 1, volunteer: 1, bestStreak: 3, suggestions: 1, yearTotal: 60 })
  const a = Object.fromEntries(achievementsFrom(s).map((x) => [x.key, x]))
  expect(a.first_event.earned).toBe(true)
  expect(a.streak_3.earned).toBe(true)
  expect(a.streak_5.earned).toBe(false)
  expect(a.regular).toMatchObject({ earned: false, have: 4, need: 5 })
  expect(a.silver.earned).toBe(true)
  expect(a.gold.earned).toBe(false)
})


test('buying a part spends points like a reward, once', async () => {
  AvatarItem.findOne = jest.fn(() => lean(ITEMS[1]))
  User.findByIdAndUpdate = jest.fn().mockResolvedValue({})
  Points.aggregate = jest.fn().mockResolvedValue([{ _id: 'earned', total: 40 }])
  User.findOneAndUpdate = jest.fn().mockResolvedValue({ _id: ID })
  Points.create = jest.fn().mockResolvedValue({})
  const res = makeRes()
  await getItem(makeReq({ key: 'hair-winterHat1' }), res)
  expect(User.findOneAndUpdate).toHaveBeenCalledWith(
    expect.objectContaining({ points: { $gte: 20 }, 'avatar.owned': { $ne: 'hair-winterHat1' } }),
    expect.objectContaining({ $inc: { points: -20 }, $addToSet: { 'avatar.owned': 'hair-winterHat1' } }),
  )
  expect(Points.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'redeemed', pointsEarned: 20 }))
})

test('not enough points: nothing is spent', async () => {
  AvatarItem.findOne = jest.fn(() => lean(ITEMS[1]))
  User.findByIdAndUpdate = jest.fn().mockResolvedValue({})
  Points.aggregate = jest.fn().mockResolvedValue([{ _id: 'earned', total: 5 }])
  User.findOneAndUpdate = jest.fn().mockResolvedValue(null)
  User.exists = jest.fn().mockResolvedValue(null)
  Points.create = jest.fn()
  const res = makeRes()
  await getItem(makeReq({ key: 'hair-winterHat1' }), res)
  expect(res._status).toBe(400)
  expect(res._json.message).toMatch(/20 points/)
  expect(Points.create).not.toHaveBeenCalled()
})

describe('saving the look', () => {
  const me = (avatar = {}) => { User.findById = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve({ _id: ID, purok: 'Ilaya', avatar }) }) })) }
  beforeEach(() => { Points.aggregate = jest.fn().mockResolvedValue([]); User.updateOne = jest.fn().mockResolvedValue({}) })

  test('free parts and palette colours are saved', async () => {
    me(); setStats({ entries: [] })
    const res = makeRes()
    await saveLook(makeReq({}, { hair: 'hair-shortFlat', hairColor: '724133', accessory: '' }), res)
    expect(User.updateOne).toHaveBeenCalledWith({ _id: ID }, { $set: { 'avatar.hair': 'hair-shortFlat', 'avatar.hairColor': '724133', 'avatar.accessory': '' } })
  })

  test('a colour outside the palette, or a part not yet bought, is refused', async () => {
    me(); setStats({ entries: [] })
    let res = makeRes()
    await saveLook(makeReq({}, { hairColor: '123456' }), res)
    expect(res._status).toBe(400)
    res = makeRes()
    await saveLook(makeReq({}, { hair: 'hair-winterHat1' }), res)
    expect(res._status).toBe(400)
    expect(User.updateOne).not.toHaveBeenCalled()
  })

  test('a bought part, and a part unlocked by an achievement, can be worn', async () => {
    me({ owned: ['acc-prescription01'] })
    setStats({ entries: [{ meeting: M(1), criterion: 'kk_assembly', type: 'earned', pointsEarned: 30, createdAt: new Date() }], past: [{ _id: M(1) }] })
    const res = makeRes()
    await saveLook(makeReq({}, { accessory: 'acc-prescription01', top: 'top-blazerAndShirt' }), res)
    expect(User.updateOne).toHaveBeenCalledWith({ _id: ID }, { $set: { 'avatar.accessory': 'acc-prescription01', 'avatar.top': 'top-blazerAndShirt' } })
  })
})

test('a look saved in an older avatar design falls back to the defaults, part by part', () => {
  const { lookOf } = require('../controllers/gamificationController')
  const { DEFAULT_LOOK } = require('../config/gamification')
  const look = lookOf({ avatar: { hair: 'hair-short', hairColor: '#4A2E1E', skin: '#C68655', eyes: 'eyes-wink', accessory: '' } })
  expect(look.hair).toBe(DEFAULT_LOOK.hair)          // 'hair-short' no longer exists
  expect(look.hairColor).toBe(DEFAULT_LOOK.hairColor) // old '#' colours are not in the palette
  expect(look.eyes).toBe('eyes-wink')                  // still a part
  expect(look.accessory).toBe('')                      // may stay empty
})
