// controllers/settingController.js
const mongoose = require('mongoose')
const AuditLog = require('../models/AuditLog')
const { mergeLanding, sanitizeLanding } = require('../config/landingDefaults')
const serverError = require('../utils/serverError')
const Setting = require('../models/Setting')
const User    = require('../models/User')
const Program = require('../models/Program')
const Meeting = require('../models/Meeting')
let Announcement = null
try { Announcement = require('../models/Announcement') } catch { /* optional */ }

const OFFICERS = ['sk_chairperson', 'sk_secretary', 'sk_treasurer', 'sk_kagawad', 'admin']

// Always return the single settings row, creating it with defaults if missing.
async function getOrCreate() {
  let doc = await Setting.findOne({ key: 'site' })
  if (!doc) doc = await Setting.create({ key: 'site' })
  return doc
}

// @GET /api/v1/settings/public  (no auth — used by the landing page)
const getPublicSettings = async (req, res) => {
  try {
    const s = await getOrCreate()
    res.json({
      settings: {
        address:  s.address,
        email:    s.email,
        phone:    s.phone,
        facebook: s.facebook,
      },
    })
  } catch (error) {
    serverError(res, error)
  }
}

// @PUT /api/v1/settings  (head only)
const updateSettings = async (req, res) => {
  try {
    const { address, email, phone, facebook } = req.body
    const s = await getOrCreate()
    if (address  !== undefined) s.address  = address
    if (email    !== undefined) s.email    = email
    if (phone    !== undefined) s.phone    = phone
    if (facebook !== undefined) s.facebook = facebook
    s.updatedBy = req.user?._id || null
    await s.save()
    res.json({ message: 'Settings updated', settings: s })
  } catch (error) {
    serverError(res, error)
  }
}

// @GET /api/v1/settings/system  (head only)
// Real system health + live counts for the Settings monitor panel.
const getSystemInfo = async (req, res) => {
  try {
    const now = new Date()
    const dbConnected = mongoose.connection.readyState === 1

    const [totalUsers, kabataan, pendingVerification, officials, programs, upcomingMeetings, announcements] =
      await Promise.all([
        User.countDocuments({ archivedAt: null }).catch(() => 0),
        User.countDocuments({ archivedAt: null, role: 'kabataan' }).catch(() => 0),
        User.countDocuments({ archivedAt: null, role: 'kabataan', idVerified: false }).catch(() => 0),
        User.countDocuments({ archivedAt: null, role: { $in: OFFICERS } }).catch(() => 0),
        Program.countDocuments().catch(() => 0),
        Meeting.countDocuments({ date: { $gte: now } }).catch(() => 0),
        Announcement ? Announcement.countDocuments().catch(() => 0) : Promise.resolve(0),
      ])

    let version = '1.0.0'
    try { version = require('../package.json').version || version } catch { /* ignore */ }

    res.json({
      status: 'ok',
      db: dbConnected ? 'connected' : 'disconnected',
      uptimeSeconds: Math.floor(process.uptime()),
      environment: process.env.NODE_ENV || 'development',
      version,
      lastChecked: now,
      counts: { totalUsers, kabataan, pendingVerification, officials, programs, upcomingMeetings, announcements },
    })
  } catch (error) {
    serverError(res, error)
  }
}

// @GET /api/v1/settings/landing  (public) — the landing page content, edited parts over the defaults
const getLanding = async (req, res) => {
  try {
    const s = await getOrCreate()
    res.json({ landing: mergeLanding(s.landing), edited: !!s.landing })
  } catch (error) {
    serverError(res, error)
  }
}

// @PUT /api/v1/settings/landing  (head only) — body: the landing content (any subset)
const updateLanding = async (req, res) => {
  try {
    const { value, error } = sanitizeLanding(req.body?.landing || req.body)
    if (error) return res.status(400).json({ message: error })
    const s = await getOrCreate()
    const before = mergeLanding(s.landing)
    const next = mergeLanding({ ...(s.landing || {}), ...Object.fromEntries(Object.entries(value).map(([k, v]) => [k, { ...((s.landing || {})[k] || {}), ...v }])) })
    s.landing = next
    s.markModified('landing')
    s.updatedBy = req.user?._id || null
    await s.save()
    const changed = Object.keys(next).filter((k) => JSON.stringify(next[k]) !== JSON.stringify(before[k]))
    await AuditLog.create({
      user: req.user._id, action: 'UPDATE_LANDING',
      details: `${req.user.firstName} ${req.user.lastName} edited the landing page${changed.length ? `: ${changed.join(', ')}` : ''}`,
    }).catch(() => {})
    res.json({ message: 'Landing page saved.', landing: next, edited: true })
  } catch (error) {
    serverError(res, error)
  }
}

// @DELETE /api/v1/settings/landing  (head only) — back to the built-in wording and no photo
const resetLanding = async (req, res) => {
  try {
    const s = await getOrCreate()
    s.landing = null
    s.markModified('landing')
    s.updatedBy = req.user?._id || null
    await s.save()
    await AuditLog.create({ user: req.user._id, action: 'RESET_LANDING', details: `${req.user.firstName} ${req.user.lastName} reset the landing page to the default content` }).catch(() => {})
    res.json({ message: 'Landing page reset to the default content.', landing: mergeLanding(null), edited: false })
  } catch (error) {
    serverError(res, error)
  }
}

// GET /api/settings/export — every record of the SK as one JSON file: people, programs, projects,
// activities, events and attendance, announcements, the money (budgets, funds, expenses, donations),
// points and rewards, reports and the audit trail. Archived records are included. Passwords,
// sign-in codes, private ID documents and event QR tokens are never exported.
const EXPORT = [
  ['users', 'User', '-idPhoto'], ['programs', 'Program'], ['projects', 'Project'], ['activities', 'Activity'],
  ['meetings', 'Meeting', '-qrToken'], ['registrations', 'Registration'], ['announcements', 'Announcement'],
  ['annualBudgets', 'AnnualBudget'], ['budgetAdjustments', 'BudgetAdjustment'], ['funds', 'Fund'], ['expenses', 'Expense'],
  ['donations', 'Donation'], ['points', 'Points'], ['rewards', 'Reward'], ['redemptions', 'Redemption'], ['avatarItems', 'AvatarItem'],
  ['reports', 'Report'], ['reportTasks', 'ReportTask'], ['publications', 'Publication'], ['suggestions', 'Suggestion'],
  ['committees', 'Committee'], ['councilTerms', 'CouncilTerm'], ['settings', 'Setting'], ['auditLogs', 'AuditLog'],
]
const exportData = async (req, res) => {
  try {
    const out = { exportedAt: new Date().toISOString(), barangay: 'Tawiran', counts: {} }
    for (const [key, model, select] of EXPORT) {
      const M = require(`../models/${model}`)
      const q = M.find({})
      if (select) q.select(select)
      out[key] = await q.setOptions({ withArchived: true }).lean()
      out.counts[key] = out[key].length
    }
    await AuditLog.create({ user: req.user._id, action: 'EXPORT_DATA', details: `${req.user.firstName} ${req.user.lastName} downloaded a full export of the system's records` }).catch(() => {})
    res.json(out)
  } catch (error) {
    serverError(res, error)
  }
}

module.exports = { getPublicSettings, updateSettings, getSystemInfo, getLanding, updateLanding, resetLanding, exportData }