const Announcement = require('../models/Announcement')
const serverError = require('../utils/serverError')
const { archiveDoc } = require('../utils/archivable')
const AuditLog     = require('../models/AuditLog')
const Registration = require('../models/Registration')
const User         = require('../models/User')
const { isBeforeToday, phDay } = require('../utils/dates')
const { cleanTitle } = require('../utils/announcementTitle')
const { notifyAnnouncementPosted, notifyAnnouncementUpdated } = require('../utils/notify')

// Registration from an announcement is open when it is turned on and not past its last day
const regClosed = (ann) => !ann.registration?.open || (ann.registration.closesAt && isBeforeToday(ann.registration.closesAt))
// Age in years on a day (Philippine dates)
const ageOn = (birthDate, when = new Date()) => {
  if (!birthDate) return null
  const [by, bm, bd] = phDay(birthDate).split('-').map(Number)
  const [y, m, d] = phDay(when).split('-').map(Number)
  return y - by - ((m < bm || (m === bm && d < bd)) ? 1 : 0)
}
// The registration settings the SK sends (only these, cleaned)
const readRegistration = (r) => {
  if (!r || typeof r !== 'object') return undefined
  const closes = r.closesAt ? new Date(r.closesAt) : null
  const limit = Number(r.limit)
  return {
    open: !!r.open,
    closesAt: closes && !Number.isNaN(closes.getTime()) ? closes : null,
    limit: Number.isInteger(limit) && limit > 0 ? Math.min(limit, 5000) : 0,
  }
}
// Search text is matched literally (never as a pattern)
const escapeRegex = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// @GET /api/announcements — Get all
const getAnnouncements = async (req, res) => {
  try {
    const { category, search } = req.query
    const query = {}

    if (category && category !== 'All') query.category = category
    if (search) {
      const rx = escapeRegex(String(search).slice(0, 100))
      query.$or = [
        { title:   { $regex: rx, $options: 'i' } },
        { content: { $regex: rx, $options: 'i' } }
      ]
    }

    const announcements = await Announcement
      .find(query)
      .populate('author', 'firstName lastName role').populate('updatedBy', 'firstName lastName')
      .sort({ isPinned: -1, createdAt: -1 })
      .lean()

    // Sign-ups: how many, whether I am registered, and whether it is still open
    const withReg = announcements.filter((a) => a.registration?.open || a.registration?.closesAt)
    if (withReg.length) {
      const ids = withReg.map((a) => a._id)
      const [counts, mine] = await Promise.all([
        Registration.aggregate([{ $match: { announcement: { $in: ids } } }, { $group: { _id: '$announcement', n: { $sum: 1 } } }]),
        Registration.find({ announcement: { $in: ids }, user: req.user._id }).select('announcement').lean(),
      ])
      const count = Object.fromEntries(counts.map((c) => [String(c._id), c.n]))
      const mineSet = new Set(mine.map((r) => String(r.announcement)))
      for (const a of withReg) {
        a.registeredCount = count[String(a._id)] || 0
        a.registered = mineSet.has(String(a._id))
        a.registrationClosed = !!regClosed(a) || (a.registration.limit > 0 && a.registeredCount >= a.registration.limit)
      }
    }
    announcements.forEach(cleanTitle)
    res.json({ announcements })
  } catch (error) {
    serverError(res, error)
  }
}

// @GET /api/announcements/:id — Get one
const getAnnouncement = async (req, res) => {
  try {
    const announcement = await Announcement
      .findById(req.params.id)
      .populate('author', 'firstName lastName role').populate('updatedBy', 'firstName lastName')

    if (!announcement) {
      return res.status(404).json({ message: 'Announcement not found' })
    }
    res.json({ announcement: cleanTitle(announcement.toObject ? announcement.toObject() : announcement) })
  } catch (error) {
    serverError(res, error)
  }
}

const pick = require('../utils/pick')
const ANN_EDITABLE = ['title', 'content', 'category', 'isPinned']

// Titles and posts of a sensible length
const lengthError = (b) => {
  if (b.category !== undefined && b.category !== '' && !require('../utils/lists').has('announcementCategories', b.category)) return 'Choose the category from the list.'
  if (typeof b.title === 'string' && b.title.trim().length > 160) return 'Keep the title within 160 characters.'
  if (typeof b.content === 'string' && b.content.length > 5000) return 'Keep the announcement within 5,000 characters.'
  return null
}

// @POST /api/announcements — Create
const createAnnouncement = async (req, res) => {
  try {
    const lErr = lengthError(req.body)
    if (lErr) return res.status(400).json({ message: lErr })
    const reg = readRegistration(req.body.registration)
    const announcement = await Announcement.create({
      ...pick(req.body, ANN_EDITABLE),
      ...(reg ? { registration: reg } : {}),
      author: req.user._id,
    })

    await AuditLog.create({
      user: req.user._id,
      action: 'CREATE_ANNOUNCEMENT',
      details: `Created announcement: ${announcement.title}`
    }).catch(() => {})

    await notifyAnnouncementPosted(announcement, req.user) // members and the other officials, in the bell
    res.status(201).json({ message: 'Announcement created', announcement })
  } catch (error) {
    serverError(res, error)
  }
}

// An SK Member edits or archives only the announcements they posted
const notTheirs = async (req) => {
  if (req.user.role !== 'sk_kagawad') return null
  const ann = await Announcement.findById(req.params.id).select('author').lean()
  if (!ann) return null
  return String(ann.author) === String(req.user._id) ? null : 'You can edit or archive only the announcements you posted.'
}

// @PUT /api/announcements/:id — Update
const updateAnnouncement = async (req, res) => {
  try {
    const deny = await notTheirs(req)
    if (deny) return res.status(403).json({ message: deny })
    const lErr = lengthError(req.body)
    if (lErr) return res.status(400).json({ message: lErr })
    const before = await Announcement.findById(req.params.id).select('title content').lean()
    const announcement = await Announcement
      .findByIdAndUpdate(req.params.id, { ...pick(req.body, ANN_EDITABLE), ...(readRegistration(req.body.registration) ? { registration: readRegistration(req.body.registration) } : {}) }, { new: true, runValidators: true })

    if (!announcement) {
      return res.status(404).json({ message: 'Announcement not found' })
    }

    await AuditLog.create({
      user: req.user._id,
      action: 'UPDATE_ANNOUNCEMENT',
      details: `Updated announcement: ${announcement.title}`
    }).catch(() => {})
    // members are told when what it says changed (not for pinning or the sign-up settings)
    if (before && (before.title !== announcement.title || before.content !== announcement.content)) await notifyAnnouncementUpdated(announcement)

    res.json({ message: 'Announcement updated', announcement })
  } catch (error) {
    serverError(res, error)
  }
}

// @DELETE /api/announcements/:id — Delete
const deleteAnnouncement = async (req, res) => {
  try {
    const ann = await Announcement.findById(req.params.id)
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' })
    if (req.user.role === 'sk_kagawad' && String(ann.author) !== String(req.user._id)) return res.status(403).json({ message: 'You can edit or archive only the announcements you posted.' })
    await archiveDoc(ann, req.user, typeof req.body?.reason === 'string' ? req.body.reason : '')

    await AuditLog.create({
      user: req.user._id,
      action: 'ARCHIVE_ANNOUNCEMENT',
      details: `Moved announcement to the Archive: ${ann.title}`
    }).catch(() => {})

    res.json({ message: 'Announcement deleted' })
  } catch (error) {
    serverError(res, error)
  }
}

// @PUT /api/announcements/:id/pin — Toggle pin
const togglePin = async (req, res) => {
  try {
    const announcement = await Announcement.findById(req.params.id)
    if (!announcement) return res.status(404).json({ message: 'Announcement not found' })
    announcement.isPinned = !announcement.isPinned
    await announcement.save()
    res.json({ message: `Announcement ${announcement.isPinned ? 'pinned' : 'unpinned'}`, announcement })
  } catch (error) {
    serverError(res, error)
  }
}

// @POST /api/announcements/:id/register — a KK member signs up (name, age and sitio from their profile)
const register = async (req, res) => {
  try {
    const ann = await Announcement.findById(req.params.id).lean()
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' })
    if (!ann.registration?.open) return res.status(400).json({ message: 'This announcement does not take registrations.' })
    if (await Registration.exists({ announcement: ann._id, user: req.user._id })) return res.status(400).json({ message: 'You are already registered.' })
    if (regClosed(ann)) return res.status(400).json({ message: 'Registration is closed.' })
    if (ann.registration.limit > 0 && (await Registration.countDocuments({ announcement: ann._id })) >= ann.registration.limit) {
      return res.status(400).json({ message: 'Registration is full.' })
    }
    const me = await User.findById(req.user._id).select('firstName lastName birthDate purok isActive').lean()
    if (!me || me.isActive === false) return res.status(403).json({ message: 'Your account is not active.' })
    try {
      await Registration.create({ announcement: ann._id, user: me._id, name: `${me.firstName} ${me.lastName}`.trim(), age: ageOn(me.birthDate), sitio: me.purok || '' })
    } catch (e) {
      if (e.code === 11000) return res.status(400).json({ message: 'You are already registered.' })
      throw e
    }
    res.status(201).json({ message: `You are registered for “${ann.title}”.` })
  } catch (error) { serverError(res, error) }
}

// @DELETE /api/announcements/:id/register — a KK member cancels, while registration is still open
// and before points were given from the list
const unregister = async (req, res) => {
  try {
    const ann = await Announcement.findById(req.params.id).lean()
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' })
    const reg = await Registration.findOne({ announcement: ann._id, user: req.user._id })
    if (!reg) return res.status(404).json({ message: 'You are not registered.' })
    if (reg.pointsAwardedAt) return res.status(400).json({ message: 'Points were already given for this registration, so it can no longer be cancelled.' })
    if (regClosed(ann)) return res.status(400).json({ message: 'Registration is closed. Ask the SK Secretary to remove you from the list.' })
    await reg.deleteOne()
    res.json({ message: 'Your registration was cancelled.' })
  } catch (error) { serverError(res, error) }
}

// @GET /api/announcements/:id/registrations — the sign-up list (Secretary, Chairperson, SK Members)
const getRegistrations = async (req, res) => {
  try {
    const ann = await Announcement.findById(req.params.id).select('title category registration createdAt').lean()
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' })
    const rows = await Registration.find({ announcement: ann._id }).sort({ createdAt: 1 })
      .populate('user', 'idVerified isActive').lean()
    await AuditLog.create({ user: req.user._id, action: 'VIEW_REGISTRATIONS', details: `${req.user.firstName} ${req.user.lastName} opened the registration list of “${ann.title}”` }).catch(() => {})
    res.json({
      announcement: ann,
      registrations: rows.map((r) => ({
        _id: r._id, userId: r.user?._id || null, name: r.name, age: r.age, sitio: r.sitio, registeredAt: r.createdAt,
        idVerified: !!r.user?.idVerified, pointsAwardedAt: r.pointsAwardedAt, pointsCriterion: r.pointsCriterion,
      })),
    })
  } catch (error) { serverError(res, error) }
}

// @GET /api/announcements/with-registrations — announcements that took sign-ups (for Rewards & Points)
const listWithRegistrations = async (req, res) => {
  try {
    const anns = await Announcement.find({ $or: [{ 'registration.open': true }, { 'registration.closesAt': { $ne: null } }] })
      .select('title category registration createdAt').sort({ createdAt: -1 }).limit(50).lean()
    const counts = anns.length ? await Registration.aggregate([
      { $match: { announcement: { $in: anns.map((a) => a._id) } } },
      { $group: { _id: '$announcement', n: { $sum: 1 }, given: { $sum: { $cond: [{ $ifNull: ['$pointsAwardedAt', false] }, 1, 0] } } } },
    ]) : []
    const by = Object.fromEntries(counts.map((c) => [String(c._id), c]))
    res.json({ announcements: anns.map((a) => ({ ...a, registeredCount: by[String(a._id)]?.n || 0, pointsGivenCount: by[String(a._id)]?.given || 0 })) })
  } catch (error) { serverError(res, error) }
}

module.exports = {
  register, unregister, getRegistrations, listWithRegistrations,
  getAnnouncements, getAnnouncement,
  createAnnouncement, updateAnnouncement,
  deleteAnnouncement, togglePin
}