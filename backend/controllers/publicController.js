// controllers/publicController.js
// Public (no-login) data for the landing page. Read-only. NEVER exposes any
// financial figures — only what the barangay youth may see openly. The council is listed
// by name, position and committee only (no contact details).
const Meeting = require('../models/Meeting')
const { cleanTitle } = require('../utils/announcementTitle')
const serverError = require('../utils/serverError')
const Program = require('../models/Program')
const User = require('../models/User')
const Committee = require('../models/Committee')
const { PUBLIC_STAGES, normalizeStage } = require('../config/budget')
const OFFICIALS = ['sk_chairperson', 'admin', 'sk_secretary', 'sk_treasurer', 'sk_kagawad']
const POSITION = { admin: 'SK Chairperson', sk_chairperson: 'SK Chairperson', sk_secretary: 'SK Secretary', sk_treasurer: 'SK Treasurer', sk_kagawad: 'SK Member' }
let Announcement = null
try { Announcement = require('../models/Announcement') } catch (e) { Announcement = null }

const settle = (p) => p.then((r) => r).catch(() => [])

// GET /api/v1/public/overview
const getPublicOverview = async (req, res) => {
  try {
    const now = new Date()
    const [rawAnns, rawEvents, rawProjects, underWay, officials, committees] = await Promise.all([
      Announcement
        ? settle(Announcement.find().sort({ isPinned: -1, createdAt: -1 }).limit(4).lean())
        : Promise.resolve([]),
      settle(Meeting.find({ date: { $gte: now } }).sort({ date: 1 }).limit(4)
        .select('title type date venue time').lean()),
      settle(Program.find({ status: { $in: PUBLIC_STAGES }, showToKabataan: { $ne: false } })
        .sort({ updatedAt: -1 }).limit(6)
        .select('title category categoryOther area status startDate endDate photos').lean()),
      // Same rule as the Head Console: this fiscal year's PPAs at the Ongoing stage (public ones only)
      Program.countDocuments({ status: 'ongoing', fiscalYear: now.getFullYear(), showToKabataan: { $ne: false } }).catch(() => 0),
      settle(User.find({ role: { $in: OFFICIALS }, isActive: true }).select('firstName lastName role photo').lean()),
      settle(Committee.find({ isActive: true, head: { $ne: null } }).select('name head').lean()),
    ])
    const rank = (r) => ['sk_chairperson', 'admin', 'sk_secretary', 'sk_treasurer', 'sk_kagawad'].indexOf(r)
    const council = (officials || [])
      .sort((a, b) => rank(a.role) - rank(b.role) || `${a.lastName}`.localeCompare(`${b.lastName}`))
      .map((u) => ({
        _id: u._id, firstName: u.firstName, lastName: u.lastName, photo: u.photo || '',
        position: POSITION[u.role] || 'SK Member',
        committees: (committees || []).filter((c) => String(c.head) === String(u._id)).map((c) => c.name),
      }))

    res.json({
      announcements: (rawAnns || []).map((a) => ({
        _id: a._id,
        title: cleanTitle({ ...a }).title || 'Announcement',
        body: a.content || a.body || a.message || a.description || '',
        category: a.category || 'General',
        createdAt: a.createdAt,
      })),
      events: (rawEvents || []).map((m) => ({
        _id: m._id, title: m.title, type: m.type || 'Event',
        date: m.date, time: m.time || '', endTime: m.endTime || '', venue: m.venue || '',
      })),
      projects: (rawProjects || []).map((p) => ({
        _id: p._id, title: p.title, category: (p.category === 'Other' && p.categoryOther) || p.category || 'Program', area: p.area || '',
        status: normalizeStage(p.status), startDate: p.startDate, endDate: p.endDate,
        photo: (p.photos && p.photos[0] && p.photos[0].url) || '',
      })),
      programsUnderWay: underWay || 0,
      council,
    })
  } catch (error) {
    serverError(res, error)
  }
}

module.exports = { getPublicOverview }