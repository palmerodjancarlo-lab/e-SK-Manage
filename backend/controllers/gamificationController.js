// controllers/gamificationController.js — achievements and the character avatar of KK members.
// A part is free, bought with points (spent like rewards: the year total and recognition level
// never go down) or unlocked by an achievement. Colours are always free.
const AvatarItem = require('../models/AvatarItem')
const User = require('../models/User')
const Points = require('../models/Points')
const AuditLog = require('../models/AuditLog')
const serverError = require('../utils/serverError')
const { STARTER_ITEMS, KINDS, COLORS, DEFAULT_LOOK, OPTIONAL } = require('../config/gamification')
const { statsFor, achievementsFrom } = require('../utils/gamification')
const { pointsEligibility } = require('../config/pointsPolicy')
const { ledgerBalance } = require('./redemptionController')

// The catalog holds the starter parts; parts from older avatar designs are cleared out.
// Prices the SK changed are kept.
const STARTER_KEYS = STARTER_ITEMS.map((i) => i.key)
const ensureCatalog = async () => {
  await AvatarItem.deleteMany({ $or: [{ kind: { $nin: KINDS } }, { key: { $nin: STARTER_KEYS } }] }).catch(() => {})
  const have = new Set((await AvatarItem.find().select('key').lean()).map((i) => i.key))
  const missing = STARTER_ITEMS.filter((i) => !have.has(i.key)).map((i) => ({ ...i, unlock: i.unlock || '' }))
  if (missing.length) await AvatarItem.insertMany(missing, { ordered: false }).catch(() => {})
}
const catalog = async () => {
  await ensureCatalog()
  return AvatarItem.find().sort({ kind: 1, cost: 1, name: 1 }).lean()
}

// The member's look, with defaults for what they haven't chosen (or chose in an older design)
const PART_KEYS = new Set(STARTER_KEYS)
const lookOf = (u) => {
  const a = u?.avatar || {}
  return Object.fromEntries(Object.keys(DEFAULT_LOOK).map((k) => {
    const v = typeof a[k] === 'string' ? a[k] : ''
    if (COLORS[k]) return [k, COLORS[k].includes(v) ? v : DEFAULT_LOOK[k]]
    if (OPTIONAL.includes(k) && v === '') return [k, '']
    return [k, PART_KEYS.has(v) ? v : DEFAULT_LOOK[k]]
  }))
}
// Can this member use this part now? Free, bought, or unlocked by an achievement
const usable = (item, owned, earned) => (!item.cost && !item.unlock) || owned.has(item.key) || (!!item.unlock && earned.has(item.unlock))

const myState = async (userId) => {
  const me = await User.findById(userId).select('firstName lastName purok sex avatar role idVerified').lean()
  const [stats, items, spendable] = await Promise.all([statsFor(me), catalog(), ledgerBalance(me._id)])
  const achievements = achievementsFrom(stats)
  const earned = new Set(achievements.filter((a) => a.earned).map((a) => a.key))
  const owned = new Set(me.avatar?.owned || [])
  return { me, stats, items, spendable, achievements, earned, owned }
}

// GET /api/gamification/me — my look, the parts (and which I can use), my achievements
const getMine = async (req, res) => {
  try {
    const { me, stats, items, spendable, achievements, earned, owned } = await myState(req.user._id)
    res.json({
      look: lookOf(me), colors: COLORS, stats, achievements, spendable: Math.max(0, spendable),
      items: items.filter((i) => i.isActive || owned.has(i.key)).map((i) => ({
        key: i.key, kind: i.kind, name: i.name, style: i.style, cost: i.cost, unlock: i.unlock,
        unlockTitle: i.unlock ? achievements.find((a) => a.key === i.unlock)?.title || '' : '',
        usable: usable(i, owned, earned),
      })),
    })
  } catch (error) { serverError(res, error) }
}

// POST /api/gamification/items/:key/get — buy a part with points
const getItem = async (req, res) => {
  try {
    if (req.user.role !== 'kabataan') return res.status(403).json({ message: 'Avatars are for KK members.' })
    await ensureCatalog()
    const item = await AvatarItem.findOne({ key: String(req.params.key), isActive: true }).lean()
    if (!item) return res.status(404).json({ message: 'That part is not available.' })
    if (!(item.cost > 0)) return res.status(400).json({ message: item.unlock ? 'This part is unlocked by an achievement, not bought.' : 'This part is free.' })
    const elig = pointsEligibility(req.user)
    if (!elig.eligible) return res.status(403).json({ message: elig.reason })
    // Like redeeming a reward: sync the cached balance with the ledger, then deduct only if there
    // is enough and the part is not owned yet (one update, so a double tap can't pay twice)
    await User.findByIdAndUpdate(req.user._id, { points: await ledgerBalance(req.user._id) })
    const paid = await User.findOneAndUpdate(
      { _id: req.user._id, points: { $gte: item.cost }, 'avatar.owned': { $ne: item.key } },
      { $inc: { points: -item.cost }, $addToSet: { 'avatar.owned': item.key } },
    )
    if (!paid) {
      const has = await User.exists({ _id: req.user._id, 'avatar.owned': item.key })
      return res.status(400).json({ message: has ? 'You already have this.' : `You need ${item.cost} points for this.` })
    }
    await Points.create({ user: req.user._id, pointsEarned: item.cost, type: 'redeemed', reason: `Avatar: ${item.name}` })
    await AuditLog.create({ user: req.user._id, action: 'BUY_AVATAR_ITEM', details: `${req.user.firstName} ${req.user.lastName} got the avatar ${item.kind} “${item.name}” for ${item.cost} points` })
    res.json({ message: `${item.name} is yours! ${item.cost} points were used.`, key: item.key })
  } catch (error) { serverError(res, error) }
}

// PUT /api/gamification/look { skin, hair, hairColor, eyes, mouth, top, topColor, accessory, bg }
// Parts must be usable by this member; colours must come from the palettes.
const saveLook = async (req, res) => {
  try {
    const { items, earned, owned } = await myState(req.user._id)
    const byKey = Object.fromEntries(items.map((i) => [i.key, i]))
    const set = {}
    for (const [k, v] of Object.entries(req.body || {})) {
      if (!(k in DEFAULT_LOOK) || typeof v !== 'string') continue
      if (COLORS[k]) {
        if (!COLORS[k].includes(v)) return res.status(400).json({ message: 'Choose one of the colours shown.' })
      } else if (!(OPTIONAL.includes(k) && v === '')) {
        const item = byKey[v]
        if (!item || item.kind !== k || (!item.isActive && !owned.has(v))) return res.status(400).json({ message: 'That part is not available.' })
        if (!usable(item, owned, earned)) return res.status(400).json({ message: item.unlock ? 'Unlock this part first.' : 'Get this part first.' })
      }
      set[`avatar.${k}`] = v
    }
    await User.updateOne({ _id: req.user._id }, { $set: set })
    res.json({ message: 'Avatar saved.' })
  } catch (error) { serverError(res, error) }
}

// GET /api/gamification/items — the SK's view of the parts
const listItems = async (req, res) => {
  try { res.json({ items: await catalog() }) } catch (error) { serverError(res, error) }
}

// PUT /api/gamification/items/:key { cost, isActive } — the SK changes a price or takes a part out
const updateItem = async (req, res) => {
  try {
    const item = await AvatarItem.findOne({ key: String(req.params.key) })
    if (!item) return res.status(404).json({ message: 'Item not found.' })
    if (req.body.cost !== undefined) {
      const n = Number(req.body.cost)
      if (!Number.isInteger(n) || n < 0 || n > 1000) return res.status(400).json({ message: 'Enter a price from 0 to 1000 points (0 = free).' })
      if (item.unlock && n > 0) return res.status(400).json({ message: 'This part is unlocked by an achievement, so it has no price.' })
      item.cost = n
    }
    if (req.body.isActive !== undefined) item.isActive = !!req.body.isActive
    await item.save()
    await AuditLog.create({ user: req.user._id, action: 'UPDATE_AVATAR_ITEM', details: `Avatar part “${item.name}”: ${item.isActive ? (item.cost ? `${item.cost} points` : 'free') : 'taken out'}` })
    res.json({ message: 'Item updated.', item })
  } catch (error) { serverError(res, error) }
}

module.exports = { getMine, getItem, saveLook, listItems, updateItem, lookOf }
