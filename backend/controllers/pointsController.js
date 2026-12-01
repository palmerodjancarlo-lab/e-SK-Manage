// pointsController.js
// Points follow the SK's award matrix (config/awardMatrix.js): fixed points per criterion,
// totals per calendar year, and a recognition level from the total. Members can also spend points
// on rewards (redemptionController.js); spending never lowers the yearly total or the level.
const mongoose = require('mongoose')
const Points = require('../models/Points')
const serverError = require('../utils/serverError')
const Registration = require('../models/Registration')
const User   = require('../models/User')
const Setting = require('../models/Setting')
const AuditLog = require('../models/AuditLog')
const { pointsEligibility } = require('../config/pointsPolicy')
const { ledgerBalance } = require('./redemptionController')
const { lookOf } = require('./gamificationController')
const {
  CRITERIA, LEVELS, KEYS, ASSEMBLY, criterionOf, pointsFor, classify, currentYear, periodOf, parseYear,
} = require('../config/awardMatrix')

const COUNTED = ['earned', 'awarded']
const inPeriod = (year) => { const p = periodOf(year); return { $gte: p.start, $lte: p.end } }

// Per-member totals for a year: { [userId]: { total, attendedAssembly } }
const totalsFor = async (year, userId = null) => {
  const match = { type: { $in: COUNTED }, createdAt: inPeriod(year) }
  if (userId) match.user = new mongoose.Types.ObjectId(String(userId))
  const rows = await Points.aggregate([
    { $match: match },
    { $group: {
      _id: '$user',
      total: { $sum: '$pointsEarned' },
      assemblies: { $sum: { $cond: [{ $eq: ['$criterion', ASSEMBLY] }, 1, 0] } },
    } },
  ])
  const out = {}
  rows.forEach((r) => { out[String(r._id)] = { total: r.total, attendedAssembly: r.assemblies > 0 } })
  return out
}

const levelsWithRecognition = async () => {
  const s = await Setting.findOne({ key: 'site' }).select('recognition').lean()
  return LEVELS.map((l) => ({ ...l, recognition: (s?.recognition?.[l.key] || '').trim() || l.recognition }))
}

// @GET /api/points/matrix — the rules everyone can read
const getMatrix = async (req, res) => {
  try {
    res.json({
      year: currentYear(),
      criteria: CRITERIA,
      levels: await levelsWithRecognition(),
      assemblyRule: 'A KK member must attend at least one official KK Assembly during the year to qualify for any recognition, regardless of points.',
    })
  } catch (error) { serverError(res, error) }
}

// @PUT /api/points/matrix/recognition — SK rewords what each level receives
// Body: { platinum?, gold?, silver?, bronze? }
const updateRecognition = async (req, res) => {
  try {
    const set = {}
    for (const l of LEVELS) {
      const v = req.body?.[l.key]
      if (v === undefined) continue
      if (typeof v !== 'string' || v.trim().length > 120) return res.status(400).json({ message: 'Each recognition must be text of up to 120 characters.' })
      set[`recognition.${l.key}`] = v.trim()
    }
    if (!Object.keys(set).length) return res.status(400).json({ message: 'Nothing to update.' })
    await Setting.findOneAndUpdate({ key: 'site' }, { $set: { ...set, updatedBy: req.user._id } }, { upsert: true, setDefaultsOnInsert: true })
    await AuditLog.create({
      user: req.user._id, action: 'UPDATE_RECOGNITION',
      details: `${req.user.firstName} ${req.user.lastName} updated the recognition for: ${Object.keys(set).map((k) => k.split('.')[1]).join(', ')}`,
    }).catch(() => {})
    res.json({ message: 'Recognition updated.', levels: await levelsWithRecognition() })
  } catch (error) { serverError(res, error) }
}

// @GET /api/points/my?year= — the member's scorecard for the year
const getMyPoints = async (req, res) => {
  try {
    const year = parseYear(req.query.year)
    const [totals, heldRows, byCriterion, redeemable] = await Promise.all([
      totalsFor(year, req.user._id),
      Points.aggregate([
        { $match: { user: req.user._id, type: 'held', createdAt: inPeriod(year) } },
        { $group: { _id: null, total: { $sum: '$pointsEarned' } } },
      ]),
      Points.aggregate([
        { $match: { user: req.user._id, type: { $in: COUNTED }, createdAt: inPeriod(year) } },
        { $group: { _id: '$criterion', total: { $sum: '$pointsEarned' }, count: { $sum: 1 } } },
      ]),
      ledgerBalance(req.user._id),
    ])
    const mine = totals[String(req.user._id)] || { total: 0, attendedAssembly: false }
    const standing = classify(mine.total, mine.attendedAssembly)
    res.json({
      year,
      ...standing,
      balance: mine.total, // older screens read "balance"
      redeemable, // points the member can spend on rewards (all years, minus what was redeemed)
      held: heldRows[0]?.total || 0,
      byCriterion: byCriterion.map((r) => ({
        criterion: r._id || '', label: criterionOf(r._id)?.label || 'Other points', total: r.total, count: r.count,
      })).sort((a, b) => b.total - a.total),
    })
  } catch (error) {
    serverError(res, error)
  }
}

// @GET /api/points/history?year= — the member's own entries (the scorecard lines)
const getHistory = async (req, res) => {
  try {
    const q = { user: req.user._id }
    if (req.query.year) q.createdAt = inPeriod(parseYear(req.query.year))
    const history = await Points
      .find(q)
      .populate('meeting', 'title type date')
      .populate('activity', 'title type')
      .sort({ createdAt: -1 })
      .limit(100)
    res.json({ history })
  } catch (error) {
    serverError(res, error)
  }
}

// Verified, active kabataan with their standing for the year, highest first
const standingsFor = async (year) => {
  const [members, totals] = await Promise.all([
    User.find({ role: 'kabataan', isActive: true }).select('firstName lastName purok sex birthDate idVerified photo avatar').lean(),
    totalsFor(year),
  ])
  return members.map((m) => {
    const t = totals[String(m._id)] || { total: 0, attendedAssembly: false }
    return { _id: m._id, firstName: m.firstName, lastName: m.lastName, purok: m.purok || '', idVerified: !!m.idVerified, photo: m.photo || '', avatar: m.avatar || null, ...classify(t.total, t.attendedAssembly), points: t.total }
  }).sort((a, b) => b.total - a.total || a.lastName.localeCompare(b.lastName))
}

const MIN_LEADERBOARD_POINTS = 5  // Only show kabataan with at least this many points

// @GET /api/points/leaderboard?year= — top kabataan by points this year
const getLeaderboard = async (req, res) => {
  try {
    const year = parseYear(req.query.year)
    const all = await standingsFor(year)
    const leaderboard = all
      .filter((m) => m.idVerified && m.total >= MIN_LEADERBOARD_POINTS)
      .slice(0, 20)
      .map((m) => ({ _id: m._id, firstName: m.firstName, lastName: m.lastName, points: m.total, level: m.level, levelLabel: m.levelLabel, avatar: lookOf(m) })) // the character avatar, never the photo
    // counts only, no names: how many members reached each award level this year (the Chairperson's
    // dashboard, the pre-defense panel); "waiting" have the points but no KK Assembly yet
    const levels = Object.fromEntries(LEVELS.map((l) => [l.key, all.filter((m) => m.level === l.key).length]))
    const summary = { members: all.length, withPoints: all.filter((m) => m.total > 0).length, levels, waiting: all.filter((m) => m.level && !m.attendedAssembly).length }
    res.json({ year, leaderboard, summary })
  } catch (error) {
    serverError(res, error)
  }
}

// @GET /api/points/standings?year= — officers: every member with total, assembly and level
const getStandings = async (req, res) => {
  try {
    const year = parseYear(req.query.year)
    const standings = await standingsFor(year)
    const summary = { members: standings.length, qualified: standings.filter((s) => s.qualified).length }
    LEVELS.forEach((l) => { summary[l.key] = standings.filter((s) => s.qualified && s.level === l.key).length })
    summary.noAssembly = standings.filter((s) => s.level && !s.attendedAssembly).length
    await AuditLog.create({
      user: req.user._id, action: 'VIEW_STANDINGS',
      details: `${req.user.firstName} ${req.user.lastName} viewed the KK member standings for ${year}`,
    }).catch(() => {})
    res.json({ year, standings, summary, levels: await levelsWithRecognition() })
  } catch (error) { serverError(res, error) }
}

// One award = one criterion at its matrix value, with a written reason (the documentation).
const giveAward = async (kab, criterion, reason, extra = {}) => {
  const points = pointsFor(criterion)
  await User.findByIdAndUpdate(kab._id, { $inc: { points } })
  await Points.create({
    user: kab._id, pointsEarned: points, type: 'awarded', criterion,
    reason: `${criterionOf(criterion).label}: ${reason}`, checkedInAt: new Date(), ...extra,
  })
  return points
}

const readAward = (body) => {
  const criterion = typeof body.criterion === 'string' ? body.criterion : ''
  const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
  if (!KEYS.includes(criterion)) return { error: 'Choose what the points are for.' }
  if (reason.length < 3) return { error: 'Write the reason — it is the record of why the points were given.' }
  if (reason.length > 200) return { error: 'Keep the reason within 200 characters.' }
  return { criterion, reason }
}

// @POST /api/points/award — Body: { userId, criterion, reason }
const awardPoints = async (req, res) => {
  try {
    const userId = typeof req.body.userId === 'string' ? req.body.userId : ''
    if (!mongoose.isValidObjectId(userId)) return res.status(400).json({ message: 'Choose a member.' })
    const a = readAward(req.body)
    if (a.error) return res.status(400).json({ message: a.error })

    const kab = await User.findById(userId)
    if (!kab) return res.status(404).json({ message: 'User not found.' })
    const elig = pointsEligibility(kab, { earning: true })
    if (!elig.eligible) return res.status(400).json({ message: elig.reason })

    // The same award for the same reason, given again within 10 minutes, is usually a second click or
    // two officers giving it at once: ask first (the officer confirms with allowDuplicate)
    if (req.body.allowDuplicate !== true) {
      const esc = `${criterionOf(a.criterion).label}: ${a.reason}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const twin = await Points.exists({ user: kab._id, type: 'awarded', criterion: a.criterion, reason: new RegExp(`^${esc}$`, 'i'), createdAt: { $gte: new Date(Date.now() - 10 * 60 * 1000) } })
      if (twin) return res.status(409).json({ duplicate: true, message: `${kab.firstName} ${kab.lastName} was given the same award for the same reason a few minutes ago. Give it again only if it is for something else.` })
    }

    const points = await giveAward(kab, a.criterion, a.reason)
    await AuditLog.create({
      user: req.user._id, action: 'AWARD_POINTS',
      details: `${req.user.firstName} ${req.user.lastName} awarded ${points} pts to ${kab.firstName} ${kab.lastName} — ${criterionOf(a.criterion).label}: ${a.reason}`,
    }).catch(() => {})
    res.json({ message: `Awarded ${points} points to ${kab.firstName} ${kab.lastName}.`, points })
  } catch (error) {
    serverError(res, error)
  }
}

// @POST /api/points/bulk-award — Body: { userIds: [...], criterion, reason }
const bulkAward = async (req, res) => {
  try {
    const userIds = Array.isArray(req.body.userIds) ? req.body.userIds.filter((id) => mongoose.isValidObjectId(id)) : []
    if (!userIds.length) return res.status(400).json({ message: 'Select at least one kabataan.' })
    if (userIds.length > 300) return res.status(400).json({ message: 'Select up to 300 members at a time.' })
    const a = readAward(req.body)
    if (a.error) return res.status(400).json({ message: a.error })

    // From an announcement's registration list (e.g. the Liga): only members on that list, and never
    // twice from the same list (no double counting)
    const fromList = mongoose.isValidObjectId(req.body.announcementId) ? String(req.body.announcementId) : ''
    let ids = userIds
    let alreadyGiven = 0
    if (fromList) {
      const regs = await Registration.find({ announcement: fromList, user: { $in: userIds } }).select('user pointsAwardedAt').lean()
      alreadyGiven = regs.filter((r) => r.pointsAwardedAt).length
      ids = regs.filter((r) => !r.pointsAwardedAt).map((r) => String(r.user))
      if (!ids.length) return res.status(400).json({ message: alreadyGiven ? 'Points were already given to everyone selected from this list.' : 'None of the selected members are on this registration list.' })
    }

    // Only eligible kabataan (active, residency verified)
    const kabs = (await User.find({ _id: { $in: ids }, role: 'kabataan' })).filter((k) => pointsEligibility(k, { earning: true }).eligible)
    let totalPts = 0
    for (const k of kabs) totalPts += await giveAward(k, a.criterion, a.reason)
    if (fromList && kabs.length) {
      await Registration.updateMany({ announcement: fromList, user: { $in: kabs.map((k) => k._id) } }, { $set: { pointsAwardedAt: new Date(), pointsCriterion: a.criterion } })
    }
    const skipped = ids.length - kabs.length
    if (!kabs.length) {
      const why = [skipped ? `${skipped} not yet verified or inactive (verify their residency first)` : '', alreadyGiven ? `${alreadyGiven} already given from this list` : ''].filter(Boolean).join('; ')
      return res.status(400).json({ message: `No points were given${why ? `: ${why}` : ''}.` })
    }

    await AuditLog.create({
      user: req.user._id, action: 'BULK_AWARD_POINTS',
      details: `${req.user.firstName} ${req.user.lastName} awarded ${pointsFor(a.criterion)} pts each to ${kabs.length} kabataan (total ${totalPts} pts) — ${criterionOf(a.criterion).label}: ${a.reason}`,
    }).catch(() => {})
    const notes = [skipped ? `${skipped} not yet verified or inactive (no points)` : '', alreadyGiven ? `${alreadyGiven} already given from this list` : ''].filter(Boolean)
    res.json({ message: `Awarded points to ${kabs.length} kabataan.${notes.length ? ` Skipped: ${notes.join('; ')}.` : ''}`, count: kabs.length, totalPoints: totalPts, skipped, alreadyGiven })
  } catch (e) { serverError(res, e) }
}

module.exports = { getMatrix, updateRecognition, getMyPoints, getHistory, getLeaderboard, getStandings, awardPoints, bulkAward }
