// meetingController.js
// - QR token auto-generated when meeting is created
// - SK officer activates it when event starts
// - Auto-announcement on create (linked back via sourceType/sourceId)
// - Comments / open forum after event
// - Volunteer sign-up

const Meeting      = require('../models/Meeting')
const { formalName } = require('../utils/personName')
const mongoose = require('mongoose')
const serverError = require('../utils/serverError')
const { isBeforeToday, phDay, isRealDate } = require('../utils/dates')

// QR check-in works only on the event's own day, in Philippine time, so no one can scan (and earn
// points) before the event or days after it. Attendance after the day goes through "Mark present".
const longDay = (d) => new Date(d).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', month: 'long', day: 'numeric', year: 'numeric' })
const qrDayError = (meeting) => {
  const ev = phDay(meeting.date), today = phDay(Date.now())
  if (ev > today) return `QR check-in opens on the day of the event, ${longDay(meeting.date)}.`
  if (ev < today) return `This event was on ${longDay(meeting.date)}. QR check-in works only on that day; use "Mark present" for anyone who attended.`
  return null
}
const endOfEventDay = (meeting) => new Date(`${phDay(meeting.date)}T23:59:59.999+08:00`)
// Attendance can't be marked before the event's day
const beforeEventDay = (meeting) => phDay(meeting.date) > phDay(Date.now())
const { SITIOS } = require('../config/barangay')
const { readAudience, fitsAudience, audienceFilter } = require('../utils/audience')
const Announcement = require('../models/Announcement')
const Points       = require('../models/Points')
const Activity     = require('../models/Activity')
const User         = require('../models/User')
const { archiveDoc } = require('../utils/archivable')
const AuditLog     = require('../models/AuditLog')
const crypto       = require('crypto')
const { pointsEligibility, isFormerKK } = require('../config/pointsPolicy')
const { pointsFor, eventCriterion, criterionOf } = require('../config/awardMatrix')
const { notifyEventPosted, notifyEventChanged, notifyEventCancelled } = require('../utils/notify')

// SK officials check in with the same event QR; their attendance is recorded without points
// (the SK's award matrix is for KK members).
const OFFICIAL_ROLES = ['admin', 'sk_chairperson', 'sk_secretary', 'sk_treasurer', 'sk_kagawad']
const POSITION = { admin: 'SK Chairperson', sk_chairperson: 'SK Chairperson', sk_secretary: 'SK Secretary', sk_treasurer: 'SK Treasurer', sk_kagawad: 'SK Member' }
const isOfficial = (u) => OFFICIAL_ROLES.includes(u?.role)
// An event still to come (today counts), in Philippine time
const isUpcoming = (m) => m.date && new Date(m.date).getTime() >= new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }) + 'T00:00:00+08:00').getTime()

// @GET /api/meetings
const getMeetings = async (req, res) => {
  try {
    // Members see the events for the whole barangay and the ones for their own sitio
    // Members see the events meant for them: their sitio and sex (from their registration)
    const meetings = await Meeting
      .find(audienceFilter(req.user))
      .populate('organizer', 'firstName lastName')
      .populate('createdBy updatedBy', 'firstName lastName') // who created / last changed it
      .populate('minutes.recordedBy', 'firstName lastName role')
      .populate('comments.user', 'firstName lastName role photo')
      .sort({ date: 1 })

    // Strip qrToken from kabataan users — they must scan physically
    const isKabataan = req.user.role === 'kabataan'
    const sanitized  = meetings.map(m => {
      const obj = m.toObject()
      if (isKabataan) { delete obj.qrToken; delete obj.minutes; delete obj.attendanceTakers }
      return obj
    })
    res.json({ meetings: sanitized })
  } catch (error) {
    serverError(res, error)
  }
}

// @GET /api/meetings/:id
const getMeeting = async (req, res) => {
  try {
    const meeting = await Meeting.findById(req.params.id)
      .populate('organizer',        'firstName lastName')
      .populate('checkedIn.user',   'firstName lastName barangay municipality')
      .populate('attendance.user',  'firstName lastName')
      .populate('rsvp.user',        'firstName lastName')
      .populate('comments.user',    'firstName lastName role photo')
      .populate('volunteers.user',  'firstName lastName photo contactNumber purok')
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' })
    if (req.user.role === 'kabataan' && !fitsAudience(meeting, req.user).ok) return res.status(404).json({ message: 'Meeting not found' })

    // Kabataan get no QR token or minutes, and only their own entry in the RSVP, volunteer and
    // check-in lists (with the counts), never other members' phone numbers or purok (Data Privacy Act)
    const obj = meeting.toObject()
    if (req.user.role === 'kabataan') {
      delete obj.qrToken; delete obj.minutes
      const me = String(req.user._id)
      const mine = (list = []) => list.filter((e) => String(e.user?._id || e.user) === me)
      obj.counts = {
        going: (obj.rsvp || []).filter((r) => r.status === 'going').length,
        maybe: (obj.rsvp || []).filter((r) => r.status === 'maybe').length,
        volunteers: (obj.volunteers || []).length,
        checkedIn: (obj.checkedIn || []).length,
      }
      obj.rsvp = mine(obj.rsvp)
      obj.volunteers = mine(obj.volunteers)
      obj.checkedIn = mine(obj.checkedIn)
      obj.attendance = mine(obj.attendance)
    }
    res.json({ meeting: obj })
  } catch (error) {
    serverError(res, error)
  }
}

const pick = require('../utils/pick')
const MEETING_EDITABLE = ['title', 'type', 'date', 'time', 'endTime', 'venue', 'municipality', 'agenda', 'description',
  'criterion', 'needsVolunteers', 'volunteerRole', 'volunteerSlots', 'sitios', 'openToSex']
// Only Tawiran's own sitios; an empty list means the whole barangay
const cleanSitios = (v) => (Array.isArray(v) ? [...new Set(v.filter((s) => lists.has('sitios', s)))] : undefined)
const lists = require('../utils/lists') // the SK's lists (Maintenance)

// The time an event runs: "8:00 AM – 11:00 AM", or just the start
const timeRange = (m) => (m.time ? (m.endTime ? `${m.time} – ${m.endTime}` : m.time) : '')
// "9:00 AM" → minutes after midnight, or null
const minutesOf = (t) => {
  const x = String(t || '').trim().toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/)
  if (!x) return null
  let h = Number(x[1]); const m = Number(x[2] || 0)
  if (m > 59 || (x[3] ? h < 1 || h > 12 : h > 23)) return null // "25:99" or "13:00 PM" isn't a time
  if (x[3] === 'pm' && h < 12) h += 12
  if (x[3] === 'am' && h === 12) h = 0
  return h * 60 + m
}
// An end time needs a start time and must come after it
const endTimeError = (time, endTime) => {
  if (!endTime) return null
  if (!time) return 'Choose the start time before the end time.'
  const a = minutesOf(time), b = minutesOf(endTime)
  if (a == null || b == null) return 'Choose the time from the lists.'
  return b > a ? null : 'The end time must be after the start time.'
}

// The date is a real day, the times are real times, and the text fits
const eventInputError = (b, isNew) => {
  if ((isNew || b.date !== undefined) && !isRealDate(b.date)) return 'Choose a real date for the event.'
  if (b.time && minutesOf(b.time) == null) return 'Choose the time from the list.'
  if (b.endTime && minutesOf(b.endTime) == null) return 'Choose the end time from the list.'
  if (typeof b.title === 'string' && b.title.trim().length > 160) return 'Keep the title within 160 characters.'
  if (typeof b.description === 'string' && b.description.length > 5000) return 'Keep the description within 5,000 characters.'
  return null
}

// Structured details shown on the meeting's auto-announcement
// "KK Assembly is on Tuesday, 24 November, 9:00 AM, at the SK Hall." (the auto announcement's text)
const eventSentence = (m) => {
  const day = m.date ? new Date(m.date).toLocaleDateString('en-PH', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Manila' }) : ''
  return `${m.title} is ${day ? `on ${day}` : 'coming up'}${m.time ? `, ${timeRange(m)}` : ''}${m.venue ? `, at ${m.venue}` : ''}.`
}

const meetingMeta = (meeting, pts) => ({
  kind:          'meeting',
  eventType:     meeting.type || '',
  date:          meeting.date || null,
  time:          timeRange(meeting),
  venue:         meeting.venue ? `${meeting.venue}${meeting.municipality ? ', ' + meeting.municipality : ''}` : '',
  agenda:        meeting.agenda || '',
  points:        pts,
  volunteerRole: meeting.needsVolunteers ? (meeting.volunteerRole || 'Volunteers needed') : '',
})

// @POST /api/meetings
// Auto-generates QR token (inactive until SK activates) + auto-creates a linked announcement
const createMeeting = async (req, res) => {
  try {
    // Points come from the SK's award matrix: the officer picks what the event counts as
    // Events are scheduled from today on (the ISO evaluators)
    if (!req.body.date) return res.status(400).json({ message: 'Choose the date of the event.' })
    const inErr = eventInputError(req.body, true)
    if (inErr) return res.status(400).json({ message: inErr })
    if (req.body.type !== undefined && req.body.type !== '' && !lists.choosable('eventTypes', req.body.type)) return res.status(400).json({ message: 'Choose the event type from the list.' })
    if (isBeforeToday(req.body.date)) return res.status(400).json({ message: 'The event date can’t be in the past.' })
    const tErr = endTimeError(req.body.time, req.body.endTime)
    if (tErr) return res.status(400).json({ message: tErr })
    const criterion = eventCriterion(req.body.criterion)
    const pts       = pointsFor(criterion)
    const qrToken = crypto.randomBytes(32).toString('hex')

    const meeting = await Meeting.create({
      ...pick(req.body, MEETING_EDITABLE),
      sitios: cleanSitios(req.body.sitios) || [],
      openToSex: readAudience(req.body).openToSex || 'all',
      organizer:    req.user._id,
      criterion,
      pointsReward: pts,
      qrToken,
      qrActive:     false,
    })

    // Auto-create a linked announcement. Details live in `meta` (structured),
    // so the UI renders a clean labeled layout instead of a text blob.
    try {
      await Announcement.create({
        title:      meeting.title, // the category (Events) and the date tile already say what it is
        content:    meeting.description?.trim() || eventSentence(meeting),
        category:   'Events',
        sourceType: 'meeting',
        sourceId:   meeting._id,
        meta:       meetingMeta(meeting, pts),
        author:     req.user._id,
        isPinned:   false,
      })
    } catch (annErr) {
      console.log('Auto-announcement (non-critical):', annErr.message)
    }

    await AuditLog.create({
      user:    req.user._id,
      action:  'CREATE_MEETING',
      details: `Created ${meeting.type}: ${meeting.title}`,
    })
    if (isUpcoming(meeting)) await notifyEventPosted(meeting, req.user)

    res.status(201).json({ message: 'Meeting created', meeting })
  } catch (error) {
    serverError(res, error)
  }
}

// @PUT /api/meetings/:id
const updateMeeting = async (req, res) => {
  try {
    const changes = pick(req.body, MEETING_EDITABLE)
    if (changes.sitios !== undefined) changes.sitios = cleanSitios(changes.sitios) || []
    if (changes.openToSex !== undefined) changes.openToSex = readAudience(changes).openToSex
    if (changes.criterion !== undefined) {
      changes.criterion = eventCriterion(changes.criterion)
      changes.pointsReward = pointsFor(changes.criterion)
    }
    const upErr = eventInputError(req.body, false)
    if (upErr) return res.status(400).json({ message: upErr })
    if (req.body.type !== undefined && !lists.has('eventTypes', req.body.type)) return res.status(400).json({ message: 'Choose the event type from the list.' })
    const before = await Meeting.findById(req.params.id).select('date time endTime venue municipality').lean()
    if (!before) return res.status(404).json({ message: 'Meeting not found' })
    const tErr = endTimeError(changes.time !== undefined ? changes.time : before.time, changes.endTime !== undefined ? changes.endTime : before.endTime)
    if (tErr) return res.status(400).json({ message: tErr })
    if (changes.date && new Date(changes.date).getTime() !== new Date(before.date).getTime() && isBeforeToday(changes.date)) {
      return res.status(400).json({ message: 'An event can’t be moved to a past date.' })
    }
    const meeting = await Meeting.findByIdAndUpdate(req.params.id, changes, { new: true, runValidators: true })
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' })

    // Members are told when the date, time or venue of an upcoming event changes
    const changed = [
      String(before.date ? new Date(before.date).getTime() : '') !== String(meeting.date ? new Date(meeting.date).getTime() : '') && 'date',
      ((before.time || '') !== (meeting.time || '') || (before.endTime || '') !== (meeting.endTime || '')) && 'time',
      ((before.venue || '') !== (meeting.venue || '') || (before.municipality || '') !== (meeting.municipality || '')) && 'venue',
    ].filter(Boolean)
    if (changed.length && isUpcoming(meeting)) await notifyEventChanged(meeting, changed)

    // Keep the linked announcement in sync — title and the date/time/venue members read there
    try {
      await Announcement.updateMany(
        { sourceType: 'meeting', sourceId: meeting._id },
        { title: meeting.title, meta: meetingMeta(meeting, meeting.pointsReward) }
      )
    } catch (annErr) {
      console.log('Announcement sync (non-critical):', annErr.message)
    }

    res.json({ message: 'Meeting updated', meeting })
  } catch (error) {
    serverError(res, error)
  }
}

// @DELETE /api/meetings/:id
// Deleting a meeting also removes its linked announcement(s).
const deleteMeeting = async (req, res) => {
  try {
    const meeting = await Meeting.findById(req.params.id)
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' })
    // To the Archive with its auto-announcement; check-ins and points are kept for a restore
    meeting.qrActive = false
    await archiveDoc(meeting, req.user, typeof req.body?.reason === 'string' ? req.body.reason : '')
    await Announcement.updateMany({ sourceType: 'meeting', sourceId: String(meeting._id) }, { $set: { archivedAt: new Date(), archivedBy: req.user._id } }).catch(() => {})
    await AuditLog.create({
      user: req.user._id, action: 'ARCHIVE_MEETING',
      details: `Moved ${meeting.type} to the Archive: ${meeting.title}`,
    })
    if (isUpcoming(meeting)) await notifyEventCancelled(meeting)
    res.json({ message: 'Event moved to the Archive. You can restore it from there.' })
  } catch (error) {
    serverError(res, error)
  }
}

// @PUT /api/meetings/:id/minutes  (Secretary / Chairperson) — body: { text, attendees }
const saveMinutes = async (req, res) => {
  try {
    const text = typeof req.body.text === 'string' ? req.body.text.trim() : ''
    const attendees = typeof req.body.attendees === 'string' ? req.body.attendees.trim() : ''
    if (text.length > 20000) return res.status(400).json({ message: 'Minutes are too long (20,000 characters max).' })
    const meeting = await Meeting.findById(req.params.id)
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' })
    const hadMinutes = !!meeting.minutes?.text
    meeting.minutes = { text, attendees, recordedBy: req.user._id, recordedAt: new Date() }
    await meeting.save()
    await AuditLog.create({
      user: req.user._id, action: hadMinutes ? 'UPDATE_MINUTES' : 'RECORD_MINUTES',
      details: `${req.user.firstName} ${req.user.lastName} ${hadMinutes ? 'updated' : 'recorded'} the minutes of: ${meeting.title}`,
    })
    await meeting.populate('minutes.recordedBy', 'firstName lastName role')
    res.json({ message: 'Minutes saved.', minutes: meeting.minutes })
  } catch (error) {
    serverError(res, error)
  }
}

// @PUT /api/meetings/:id/rsvp
const rsvpMeeting = async (req, res) => {
  try {
    const meeting  = await Meeting.findById(req.params.id)
    if (!meeting)  return res.status(404).json({ message: 'Meeting not found' })
    { const fit = fitsAudience(meeting, req.user); if (!fit.ok) return res.status(403).json({ message: fit.reason }) }
    // Going / Maybe / Not going (the ISO evaluators asked for "not going" and "not available").
    // Choosing the answer already given clears it; no status = the old going on/off toggle.
    const STATUSES = ['going', 'maybe', 'notgoing']
    const asked = STATUSES.includes(req.body?.status) ? req.body.status : null
    const mine = (r) => r.user.toString() === req.user._id.toString()
    const existing = meeting.rsvp.find(mine)
    const next = asked ? (existing?.status === asked ? null : asked) : (existing ? null : 'going')
    meeting.rsvp = meeting.rsvp.filter((r) => !mine(r))
    if (next) meeting.rsvp.push({ user: req.user._id, status: next })
    await meeting.save()
    const LABEL = { going: 'You’re going.', maybe: 'Marked as maybe.', notgoing: 'Marked as not going. Thanks for letting the SK know.' }
    res.json({ message: next ? LABEL[next] : 'Answer cleared.', status: next, meeting })
  } catch (error) {
    serverError(res, error)
  }
}

// @PUT /api/meetings/:id/attendance
const updateAttendance = async (req, res) => {
  try {
    const { userId, present } = req.body
    const meeting = await Meeting.findById(req.params.id)
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' })
    const existing = meeting.attendance.find(a => a.user.toString() === userId)
    if (existing) existing.present = present
    else          meeting.attendance.push({ user: userId, present })
    await meeting.save()
    res.json({ message: 'Attendance updated', meeting })
  } catch (error) {
    serverError(res, error)
  }
}

// @PUT /api/meetings/:id/volunteer
// Kabataan sign up as a volunteer, or withdraw if already signed up (toggle).
const volunteerMeeting = async (req, res) => {
  try {
    const meeting = await Meeting.findById(req.params.id)
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' })
    { const fit = fitsAudience(meeting, req.user); if (!fit.ok) return res.status(403).json({ message: fit.reason }) }
    if (!meeting.needsVolunteers) {
      return res.status(400).json({ message: 'This event is not accepting volunteers.' })
    }

    const idx = meeting.volunteers.findIndex(v => v.user.toString() === req.user._id.toString())

    // Already signed up → withdraw
    if (idx > -1) {
      meeting.volunteers.splice(idx, 1)
      await meeting.save()
      return res.json({
        message: 'You withdrew from volunteering.',
        volunteering: false,
        count: meeting.volunteers.length,
      })
    }

    // Capacity check (0 slots = unlimited)
    if (meeting.volunteerSlots > 0 && meeting.volunteers.length >= meeting.volunteerSlots) {
      return res.status(400).json({ message: 'Volunteer slots are already full.' })
    }

    meeting.volunteers.push({ user: req.user._id, note: String(req.body?.note || '').trim() })
    await meeting.save()

    await AuditLog.create({
      user: req.user._id, action: 'VOLUNTEER_SIGNUP',
      details: `${req.user.firstName} ${req.user.lastName} volunteered for: ${meeting.title}`,
    }).catch(() => {})

    res.json({
      message: 'Thank you for volunteering!',
      volunteering: true,
      count: meeting.volunteers.length,
    })
  } catch (error) {
    serverError(res, error)
  }
}

// @GET /api/meetings/:id/volunteers
const getVolunteers = async (req, res) => {
  try {
    const meeting = await Meeting.findById(req.params.id)
      .populate('volunteers.user', 'firstName lastName photo contactNumber purok')
    if (!meeting) return res.status(404).json({ message: 'Not found' })
    res.json({
      volunteers: meeting.volunteers,
      total: meeting.volunteers.length,
      slots: meeting.volunteerSlots,
      role: meeting.volunteerRole,
    })
  } catch (error) {
    serverError(res, error)
  }
}

// @POST /api/meetings/:id/generate-qr
// SK Officer activates the QR when event starts
const generateQR = async (req, res) => {
  try {
    const meeting = await Meeting.findById(req.params.id)
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' })
    const dayErr = qrDayError(meeting)
    if (dayErr) return res.status(400).json({ message: dayErr })

    if (!meeting.qrToken) {
      meeting.qrToken = crypto.randomBytes(32).toString('hex')
    }
    const asked = Number(req.body.durationMinutes)
    const durationMinutes = Number.isFinite(asked) ? Math.min(Math.max(asked, 5), 720) : 120 // 5 min – 12 h
    meeting.qrActive = true
    // never past midnight of the event's day
    meeting.qrExpiry = new Date(Math.min(Date.now() + durationMinutes * 60 * 1000, endOfEventDay(meeting).getTime()))
    await meeting.save()

    await AuditLog.create({
      user: req.user._id, action: 'GENERATE_QR',
      details: `Activated QR for: ${meeting.title}`,
    })

    res.json({ message: 'QR code activated', qrToken: meeting.qrToken, qrExpiry: meeting.qrExpiry, meeting })
  } catch (error) {
    serverError(res, error)
  }
}

// @PUT /api/meetings/:id/deactivate-qr
const deactivateQR = async (req, res) => {
  try {
    const meeting = await Meeting.findByIdAndUpdate(
      req.params.id,
      { qrActive: false },
      { new: true }
    )
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' })

    // Move this meeting's linked announcement to the "History" category (event ended).
    try {
      await Announcement.updateMany(
        { sourceType: 'meeting', sourceId: meeting._id },
        { category: 'History' }
      )
    } catch (annErr) {
      console.log('Announcement update (non-critical):', annErr.message)
    }

    res.json({ message: 'QR deactivated. Event ended.', meeting })
  } catch (error) {
    serverError(res, error)
  }
}

// Record one member's attendance at an event and give the points — the same rules for
// QR check-in and for an officer marking someone present. Unverified kabataan are
// counted as present; their points are held until their residency is verified.
// Returns { status: 'ok' | 'already' | 'ineligible', points, held, reason }
const recordCheckIn = async (meeting, member, { method = 'qr', markedBy = null } = {}) => {
  if (isOfficial(member)) {
    if (member.isActive === false) return { status: 'ineligible', reason: 'This account is deactivated.' }
    const entry = { user: member._id, checkedInAt: new Date(), official: true }
    if (method !== 'qr') Object.assign(entry, { method, markedBy })
    const claimed = await Meeting.findOneAndUpdate(
      { _id: meeting._id, 'checkedIn.user': { $ne: member._id } },
      { $push: { checkedIn: entry } },
      { new: true }
    )
    return claimed ? { status: 'ok', points: 0, official: true } : { status: 'already', points: 0, official: true }
  }
  // Only the members the event is for: its sitios and sex (the ISO evaluators)
  const fit = fitsAudience(meeting, member)
  if (!fit.ok) return { status: 'ineligible', reason: fit.reason }
  const elig = pointsEligibility(member, { earning: true })
  const unverifiedMember = member.role === 'kabataan' && member.isActive !== false && !member.idVerified && !isFormerKK(member)
  if (!elig.eligible && !unverifiedMember) return { status: 'ineligible', reason: elig.reason }
  const held = !elig.eligible

  // Every member earns the same: the matrix value of what this event counts as
  const criterion = eventCriterion(meeting.criterion)
  const points = pointsFor(criterion)

  if (meeting.checkedIn.some(c => c.user.toString() === member._id.toString())) return { status: 'already', points }

  // Claim the check-in atomically: the update only matches if this member is not
  // in the list yet, so a double-tap or parallel request can never award twice.
  const entry = { user: member._id, checkedInAt: new Date() }
  if (method !== 'qr') Object.assign(entry, { method, markedBy })
  const claimed = await Meeting.findOneAndUpdate(
    { _id: meeting._id, 'checkedIn.user': { $ne: member._id } },
    { $push: { checkedIn: entry } },
    { new: true }
  )
  if (!claimed) return { status: 'already', points }

  // Save to the points ledger; only counted points go to User.points
  await Points.create({
    user:         member._id,
    meeting:      meeting._id,
    pointsEarned: points,
    criterion,
    type:         held ? 'held' : 'earned',
    reason:       `${criterionOf(criterion).label}: ${meeting.title}`,
    checkedInAt:  new Date(),
  })
  if (!held) await User.findByIdAndUpdate(member._id, { $inc: { points } })
  return { status: 'ok', points, held }
}

// @POST /api/meetings/checkin
// Kabataan user scans QR or pastes token
const checkIn = async (req, res) => {
  try {
    // Only a plain string may reach the query — an object such as {"$ne": null}
    // would otherwise match any meeting with QR enabled.
    const qrToken = typeof req.body.qrToken === 'string' ? req.body.qrToken.trim() : ''
    if (!qrToken) return res.status(400).json({ message: 'QR token is required.' })

    const meeting = await Meeting.findOne({ qrToken })
    if (!meeting) {
      // not an event's code: a program activity's QR (SRS M6 a: QR check-in for SK activities and programs)
      const activity = await Activity.findOne({ qrToken }).select('+qrToken')
      if (!activity) return res.status(404).json({ message: 'Invalid QR code. Event not found.' })
      const r = await require('./programController').activityCheckIn(activity, req.user)
      if (r.status !== 200) return res.status(r.status).json({ message: r.message, alreadyCheckedIn: !!r.already })
      return res.json({ message: r.message, pointsAwarded: r.points || 0, pointsHeld: !!r.held, meeting: { title: activity.title, type: 'Activity' } })
    }
    if (!meeting.qrActive) return res.status(400).json({ message: 'QR check-in is not active. Wait for the SK Officer to activate it.' })
    if (meeting.qrExpiry && new Date() > meeting.qrExpiry) {
      return res.status(400).json({ message: 'QR code has expired. Ask your SK Officer.' })
    }
    if (qrDayError(meeting)) return res.status(400).json({ message: 'QR check-in works only on the day of the event.' })

    const r = await recordCheckIn(meeting, req.user)
    if (r.status === 'ineligible') return res.status(403).json({ message: r.reason })
    if (r.status === 'already') {
      return res.status(400).json({ message: 'You already checked in to this event.', alreadyCheckedIn: true, pointsAwarded: r.points })
    }

    if (r.official) {
      const position = POSITION[req.user.role] || 'SK official'
      await AuditLog.create({
        user: req.user._id, action: 'QR_CHECKIN',
        details: `${req.user.firstName} ${req.user.lastName} (${position}) checked in to: ${meeting.title}`,
      })
      return res.json({
        message: `Checked in as ${position}. Your attendance is recorded (officials don't earn points).`,
        pointsAwarded: 0, official: true,
        meeting: { title: meeting.title, type: meeting.type },
      })
    }

    await AuditLog.create({
      user: req.user._id, action: 'QR_CHECKIN',
      details: `${req.user.firstName} ${req.user.lastName} checked in to: ${meeting.title} (+${r.points} pts${r.held ? ', held until residency is verified' : ''})`,
    })

    res.json({
      message: r.held
        ? `Checked in! Your ${r.points} points are saved and will be added once the SK Chairperson verifies your residency.`
        : `Checked in! +${r.points} points.`,
      pointsAwarded: r.points,
      pointsHeld: r.held,
      meeting: { title: meeting.title, type: meeting.type },
    })
  } catch (error) {
    serverError(res, error)
  }
}

// @POST /api/meetings/:id/mark-present  (SK officers) — body: { userId }
// For a member who attended but couldn't scan (no phone, no signal).
const markPresent = async (req, res) => {
  try {
    const userId = typeof req.body.userId === 'string' ? req.body.userId : ''
    if (!userId) return res.status(400).json({ message: 'Choose a member.' })
    const [meeting, member] = await Promise.all([Meeting.findById(req.params.id), User.findById(userId)])
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' })
    if (!member)  return res.status(404).json({ message: 'Member not found.' })
    if (beforeEventDay(meeting)) return res.status(400).json({ message: `Attendance can be marked from the day of the event, ${longDay(meeting.date)}.` })

    const r = await recordCheckIn(meeting, member, { method: 'manual', markedBy: req.user._id })
    if (r.status === 'ineligible') return res.status(400).json({ message: r.reason })
    if (r.status === 'already') return res.status(400).json({ message: `${member.firstName} ${member.lastName} is already marked present.` })

    await AuditLog.create({
      user: req.user._id, action: 'MANUAL_CHECKIN',
      details: `${req.user.firstName} ${req.user.lastName} marked ${member.firstName} ${member.lastName} present at: ${meeting.title}${r.official ? ` (${POSITION[member.role] || 'SK official'})` : ` (+${r.points} pts${r.held ? ', held until residency is verified' : ''})`}`,
    })
    if (r.official) {
      return res.status(201).json({ message: `${member.firstName} ${member.lastName} (${POSITION[member.role] || 'SK official'}) marked present.`, pointsAwarded: 0, official: true })
    }
    res.status(201).json({
      message: `${member.firstName} ${member.lastName} marked present — ${r.points} pts${r.held ? ' (held until their residency is verified)' : ''}.`,
      pointsAwarded: r.points, pointsHeld: r.held,
    })
  } catch (error) {
    serverError(res, error)
  }
}

// @POST /api/meetings/:id/mark-present-many  { userIds: [...] } — tick several members on the
// list at once (the ISO evaluators: no need to give points one by one). Same rules as one by one.
const markPresentMany = async (req, res) => {
  try {
    const ids = [...new Set((Array.isArray(req.body.userIds) ? req.body.userIds : [])
      .filter((v) => typeof v === 'string' && mongoose.Types.ObjectId.isValid(v)))].slice(0, 300)
    if (!ids.length) return res.status(400).json({ message: 'Tick at least one member.' })
    const meeting = await Meeting.findById(req.params.id)
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' })
    if (beforeEventDay(meeting)) return res.status(400).json({ message: `Attendance can be marked from the day of the event, ${longDay(meeting.date)}.` })
    const members = await User.find({ _id: { $in: ids } })
    let marked = 0, held = 0, points = 0
    const skipped = []
    for (const member of members) {
      const r = await recordCheckIn(meeting, member, { method: 'manual', markedBy: req.user._id })
      if (r.status === 'ok') { marked += 1; points += r.points || 0; if (r.held) held += 1 }
      else skipped.push(`${member.firstName} ${member.lastName}${r.status === 'already' ? ' (already present)' : r.reason ? ` (${r.reason})` : ''}`)
    }
    await AuditLog.create({
      user: req.user._id, action: 'MANUAL_CHECKIN',
      details: `${req.user.firstName} ${req.user.lastName} marked ${marked} present at: ${meeting.title} (from the member list)${skipped.length ? `; skipped ${skipped.length}` : ''}`,
    })
    res.status(201).json({
      message: `${marked} marked present${held ? `, ${held} with points held until their residency is verified` : ''}.${skipped.length ? ` Skipped: ${skipped.join(', ')}.` : ''}`,
      marked, held, skipped,
    })
  } catch (error) {
    serverError(res, error)
  }
}

// @DELETE /api/meetings/:id/checkins/:userId  (SK officers) — undo a wrong check-in
const removeCheckIn = async (req, res) => {
  try {
    const { userId } = req.params
    const meeting = await Meeting.findOneAndUpdate(
      { _id: req.params.id, 'checkedIn.user': userId },
      { $pull: { checkedIn: { user: userId } } },
      { new: true }
    )
    if (!meeting) return res.status(404).json({ message: 'That member is not on the attendance list.' })

    // Take back the points from this event (held points were never in the balance)
    const row = await Points.findOneAndDelete({ user: userId, meeting: meeting._id, type: { $in: ['earned', 'held'] } })
    if (row?.type === 'earned') await User.findByIdAndUpdate(userId, { $inc: { points: -row.pointsEarned } })

    const member = await User.findById(userId).select('firstName lastName')
    await AuditLog.create({
      user: req.user._id, action: 'REMOVE_CHECKIN',
      details: `${req.user.firstName} ${req.user.lastName} removed ${member ? `${member.firstName} ${member.lastName}` : 'a member'} from the attendance of: ${meeting.title}${row ? ` (−${row.pointsEarned} pts)` : ''}`,
    })
    res.json({ message: 'Removed from the attendance list.' })
  } catch (error) {
    serverError(res, error)
  }
}

const ageAt = (birthDate, when) => {
  if (!birthDate) return null
  const b = new Date(birthDate), d = new Date(when)
  let age = d.getFullYear() - b.getFullYear()
  if (d.getMonth() < b.getMonth() || (d.getMonth() === b.getMonth() && d.getDate() < b.getDate())) age--
  return Number.isFinite(age) ? age : null
}
const PERSON = 'firstName middleName lastName suffix purok sex birthDate idVerified role'
// Officials in council order: Chairperson, Secretary, Treasurer, then SK Members by name
const RANK = ['SK Chairperson', 'SK Secretary', 'SK Treasurer', 'SK Member']
const byPosition = (a, b) => RANK.indexOf(a.position) - RANK.indexOf(b.position) || a.name.localeCompare(b.name)
const phDate = (d) => new Date(d).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' })
const personRow = (u, when) => ({
  _id: u?._id, name: u ? formalName(u) : 'Deleted member',
  purok: u?.purok || '', sex: u?.sex || '', age: ageAt(u?.birthDate, when), verified: !!u?.idVerified,
  official: isOfficial(u), position: isOfficial(u) ? POSITION[u.role] : '',
})

// @GET /api/meetings/:id/attendance-sheet?kind=attendance|signin  (SK officers)
// Data for the downloadable/printable attendance sheet. Personal data, so every
// download is written to the audit trail.
const getAttendanceSheet = async (req, res) => {
  try {
    const kind = req.query.kind === 'signin' ? 'signin' : 'attendance'
    const meeting = await Meeting.findById(req.params.id)
      .populate('checkedIn.user', PERSON)
      .populate('checkedIn.markedBy', 'firstName lastName')
      .populate('rsvp.user', PERSON)
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' })

    // SK officials and kabataan are kept apart on every sheet
    const present = meeting.checkedIn
      .map((c) => ({ ...personRow(c.user, meeting.date), checkedInAt: c.checkedInAt, method: c.method || 'qr', official: c.official || isOfficial(c.user) }))
      .sort((a, b) => a.name.localeCompare(b.name))
    const attendees = present.filter((a) => !a.official)
    const officials = present.filter((a) => a.official).sort(byPosition)
    const rsvps = meeting.rsvp
      .filter((r) => r.user && !isOfficial(r.user))
      .map((r) => personRow(r.user, meeting.date))
      .sort((a, b) => a.name.localeCompare(b.name))
    // The council, for the officials' part of the blank sign-in sheet
    const council = (await User.find({ role: { $in: OFFICIAL_ROLES }, isActive: true }).select(PERSON).lean())
      .map((u) => personRow(u, meeting.date)).sort(byPosition)

    await AuditLog.create({
      user: req.user._id, action: 'EXPORT_ATTENDANCE',
      details: `${req.user.firstName} ${req.user.lastName} downloaded the ${kind === 'signin' ? 'sign-in sheet' : 'attendance sheet'} of: ${meeting.title}`,
    }).catch(() => {})

    res.json({
      meeting: { _id: meeting._id, title: meeting.title, type: meeting.type, date: meeting.date, time: meeting.time || '', endTime: meeting.endTime || '', venue: meeting.venue || '', municipality: meeting.municipality || '' },
      attendees, officials, rsvps, council,
    })
  } catch (error) {
    serverError(res, error)
  }
}

// @GET /api/meetings/attendance-summary?from=YYYY-MM-DD&to=YYYY-MM-DD  (SK officers)
// Who attended which events and activities in a period (for reports and records).
const getAttendanceSummary = async (req, res) => {
  try {
    const now = new Date()
    const parse = (v, fallback) => { const d = v ? new Date(`${v}T00:00:00+08:00`) : fallback; return Number.isNaN(d?.getTime()) ? fallback : d }
    const from = parse(req.query.from, new Date(now.getFullYear(), now.getMonth(), 1))
    const toDay = parse(req.query.to, now)
    const to = new Date(toDay.getTime() + 864e5 - 1) // whole last day
    if (from > to) return res.status(400).json({ message: 'The start date is after the end date.' })

    const [meetings, activities] = await Promise.all([
      Meeting.find({ date: { $gte: from, $lte: to } }).sort({ date: 1 }).populate('checkedIn.user', PERSON),
      Activity.find({ startDate: { $gte: from, $lte: to }, ...require('../utils/review').APPROVED }).sort({ startDate: 1 }).populate('attendance.user', PERSON),
    ])

    // Kabataan (members) and SK officials are counted and listed separately
    const events = []
    const members = new Map()
    const officials = new Map()
    const mark = (u, eventId, when, official) => {
      if (!u) return
      const list = official ? officials : members
      const id = String(u._id)
      if (!list.has(id)) list.set(id, { ...personRow(u, when), attended: [] })
      list.get(id).attended.push(eventId)
    }
    for (const m of meetings) {
      const isOff = (c) => !!(c.official || isOfficial(c.user))
      events.push({ _id: String(m._id), kind: 'event', title: m.title, type: m.type, date: m.date,
        count: m.checkedIn.filter((c) => !isOff(c)).length, officials: m.checkedIn.filter(isOff).length })
      m.checkedIn.forEach((c) => mark(c.user, String(m._id), m.date, isOff(c)))
    }
    for (const a of activities) {
      const present = a.attendance.filter((x) => x.daysAttended > 0)
      events.push({ _id: String(a._id), kind: 'activity', title: a.title, type: a.type, date: a.startDate,
        count: present.filter((x) => !isOfficial(x.user)).length, officials: present.filter((x) => isOfficial(x.user)).length })
      present.forEach((x) => mark(x.user, String(a._id), a.startDate, isOfficial(x.user)))
    }
    events.sort((x, y) => new Date(x.date) - new Date(y.date))

    if (req.query.export) {
      await AuditLog.create({
        user: req.user._id, action: 'EXPORT_ATTENDANCE',
        details: `${req.user.firstName} ${req.user.lastName} downloaded the attendance summary (${phDate(from)} to ${phDate(toDay)})`,
      }).catch(() => {})
    }

    res.json({
      from, to,
      events,
      members: [...members.values()].sort((a, b) => b.attended.length - a.attended.length || a.name.localeCompare(b.name)),
      officials: [...officials.values()].sort(byPosition),
    })
  } catch (error) {
    serverError(res, error)
  }
}

// @GET /api/meetings/participation/:userId  (every SK official — SRS M6 a "view participation history")
// One KK Member's whole participation: the events they attended, the program activities they
// attended, what they volunteered for and signed up to, and their points.
const getParticipation = async (req, res) => {
  try {
    const id = req.params.userId
    if (!mongoose.Types.ObjectId.isValid(id)) return res.status(404).json({ message: 'Member not found.' })
    const member = await User.findById(id).select('firstName middleName lastName suffix purok sex birthDate idVerified role points isActive').lean()
    if (!member) return res.status(404).json({ message: 'Member not found.' })
    const uid = new mongoose.Types.ObjectId(id)
    const Registration = require('../models/Registration')
    const [checked, marked, acts, vols, regs, ledger] = await Promise.all([
      Meeting.find({ 'checkedIn.user': uid }).select('title type date checkedIn').lean(),
      Meeting.find({ attendance: { $elemMatch: { user: uid, present: true } } }).select('title type date').lean(), // the older present list
      Activity.find({ attendance: { $elemMatch: { user: uid, daysAttended: { $gt: 0 } } } }).select('title type startDate endDate totalDays attendance program').populate('program', 'title').lean(),
      Meeting.find({ 'volunteers.user': uid }).select('title date volunteers').lean(),
      Registration.find({ user: uid }).populate('announcement', 'title').select('announcement createdAt pointsAwardedAt').lean(),
      Points.find({ user: uid }).sort({ createdAt: -1 }).limit(200).select('pointsEarned type reason createdAt').lean(),
    ])
    const events = new Map()
    for (const m of checked) {
      const c = (m.checkedIn || []).find((x) => String(x.user) === id)
      events.set(String(m._id), { _id: m._id, title: m.title, type: m.type, date: m.date, how: c?.method === 'manual' ? 'Marked present' : 'QR check-in', at: c?.checkedInAt })
    }
    for (const m of marked) if (!events.has(String(m._id))) events.set(String(m._id), { _id: m._id, title: m.title, type: m.type, date: m.date, how: 'Marked present' })
    const activities = acts.map((a) => {
      const row = a.attendance.find((x) => String(x.user) === id)
      return { _id: a._id, title: a.title, type: a.type, date: a.startDate, program: a.program?.title || '', days: row?.daysAttended || 0, totalDays: a.totalDays || 1, points: row?.pointsEarned || 0 }
    })
    const year = new Date().getFullYear()
    const sum = (rows) => rows.reduce((s, p) => s + (p.pointsEarned || 0), 0)
    const thisYear = ledger.filter((p) => new Date(p.createdAt).getFullYear() === year)
    res.json({
      member: { _id: member._id, name: formalName(member), purok: member.purok || '', sex: member.sex || '', age: ageAt(member.birthDate, new Date()), verified: !!member.idVerified, official: isOfficial(member), active: member.isActive !== false },
      events: [...events.values()].sort((a, b) => new Date(b.date) - new Date(a.date)),
      activities: activities.sort((a, b) => new Date(b.date) - new Date(a.date)),
      volunteered: vols.map((m) => ({ _id: m._id, title: m.title, date: m.date, note: (m.volunteers || []).find((v) => String(v.user) === id)?.note || '' })).sort((a, b) => new Date(b.date) - new Date(a.date)),
      signups: regs.filter((r) => r.announcement).map((r) => ({ _id: r._id, title: r.announcement.title, at: r.createdAt, pointsGiven: !!r.pointsAwardedAt })).sort((a, b) => new Date(b.at) - new Date(a.at)),
      points: {
        year,
        earnedThisYear: sum(thisYear.filter((p) => ['earned', 'awarded'].includes(p.type))),
        held: sum(ledger.filter((p) => p.type === 'held')),
        left: member.points || 0,
        recent: ledger.slice(0, 15).map((p) => ({ _id: p._id, points: p.pointsEarned, type: p.type, reason: p.reason || '', at: p.createdAt })),
      },
    })
  } catch (error) {
    serverError(res, error)
  }
}

// @GET /api/meetings/:id/checkins
const getCheckIns = async (req, res) => {
  try {
    const meeting = await Meeting.findById(req.params.id)
      .populate('checkedIn.user', 'firstName lastName email barangay municipality purok photo idVerified role')
      .populate('checkedIn.markedBy', 'firstName lastName')
    if (!meeting) return res.status(404).json({ message: 'Not found' })
    res.json({ checkedIn: meeting.checkedIn, total: meeting.checkedIn.length })
  } catch (error) {
    serverError(res, error)
  }
}

// @POST /api/meetings/:id/comments
// Event feedback — any member can post once the event has started (officers any time)
const addComment = async (req, res) => {
  try {
    const text = typeof req.body.text === 'string' ? req.body.text : ''
    if (!text.trim())                  return res.status(400).json({ message: 'Write your feedback first.' })
    if (text.trim().length > 500)      return res.status(400).json({ message: 'Feedback can be up to 500 characters.' })

    const meeting = await Meeting.findById(req.params.id)
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' })
    if (req.user.role === 'kabataan' && new Date(meeting.date) > new Date()) {
      return res.status(400).json({ message: 'Feedback opens when the event starts.' })
    }

    meeting.comments.push({ user: req.user._id, text: text.trim(), createdAt: new Date() })
    await meeting.save()

    const updated  = await Meeting.findById(req.params.id).populate('comments.user', 'firstName lastName role photo')
    const newComment = updated.comments[updated.comments.length - 1]

    res.status(201).json({ message: 'Comment posted', comment: newComment })
  } catch (error) {
    serverError(res, error)
  }
}

// @DELETE /api/meetings/:id/comments/:commentId
const deleteComment = async (req, res) => {
  try {
    const meeting = await Meeting.findById(req.params.id)
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' })

    const comment = meeting.comments.id(req.params.commentId)
    if (!comment) return res.status(404).json({ message: 'Comment not found' })

    const isOwner  = comment.user.toString() === req.user._id.toString()
    const canAdmin = ['admin','sk_chairperson','sk_secretary','sk_treasurer','sk_kagawad'].includes(req.user.role)
    if (!isOwner && !canAdmin) return res.status(403).json({ message: 'Cannot delete this comment.' })

    comment.deleteOne()
    await meeting.save()
    res.json({ message: 'Comment deleted' })
  } catch (error) {
    serverError(res, error)
  }
}

// Taking attendance is the SK Secretary's job (and the Chairperson's). When the Secretary is busy or away,
// the Secretary or the Chairperson asks SK Members to take it for one event; the others keep watching
// the live list only (team, 2026-12-01).
const keepsAttendance = async (req, res, next) => {
  try {
    if (['admin', 'sk_chairperson', 'sk_secretary'].includes(req.user?.role)) return next()
    const m = mongoose.Types.ObjectId.isValid(req.params.id) ? await Meeting.findById(req.params.id).select('attendanceTakers').lean() : null
    if (m && (m.attendanceTakers || []).some((id) => String(id) === String(req.user._id))) return next()
    return res.status(403).json({ message: 'The SK Secretary takes the attendance. Ask the Secretary or the Chairperson to assign you to this event.' })
  } catch (error) { serverError(res, error) }
}

// PUT /api/meetings/:id/attendance-takers { userIds: [] } — the Secretary or the Chairperson
const setAttendanceTakers = async (req, res) => {
  try {
    const meeting = await Meeting.findById(req.params.id)
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' })
    const ids = Array.isArray(req.body?.userIds) ? [...new Set(req.body.userIds.map(String))].filter((v) => mongoose.Types.ObjectId.isValid(v)).slice(0, 5) : []
    const members = ids.length ? await User.find({ _id: { $in: ids }, role: 'sk_kagawad', isActive: true }).select('firstName lastName') : []
    if (members.length !== ids.length) return res.status(400).json({ message: 'Choose active SK Members only.' })
    const before = new Set((meeting.attendanceTakers || []).map(String))
    meeting.attendanceTakers = members.map((u) => u._id)
    await meeting.save()
    const Notification = require('../models/Notification')
    const added = members.filter((u) => !before.has(String(u._id)))
    if (added.length) {
      await Notification.insertMany(added.map((u) => ({
        user: u._id, type: 'ATTENDANCE_ASSIGNED', title: `Take attendance: ${meeting.title}`,
        message: `${req.user.firstName} ${req.user.lastName} asked you to take the attendance at this event.`, link: '/sk/meetings',
      }))).catch(() => {})
    }
    const names = members.map((u) => `${u.firstName} ${u.lastName}`).join(', ')
    await AuditLog.create({ user: req.user._id, action: 'ASSIGN_ATTENDANCE', details: `${req.user.firstName} ${req.user.lastName} ${names ? `asked ${names} to take attendance at` : 'cleared who takes attendance at'} "${meeting.title}"` }).catch(() => {})
    res.json({ message: names ? `${names} can take attendance at this event.` : 'Only the SK Secretary and the Chairperson take attendance at this event now.', attendanceTakers: meeting.attendanceTakers })
  } catch (error) { serverError(res, error) }
}

module.exports = {
  keepsAttendance, setAttendanceTakers,
  markPresentMany, endTimeError, timeRange,
  getMeetings, getMeeting, createMeeting, updateMeeting, deleteMeeting,
  rsvpMeeting, updateAttendance, volunteerMeeting, getVolunteers, saveMinutes,
  generateQR, deactivateQR,
  checkIn, markPresent, removeCheckIn, getAttendanceSheet, getAttendanceSummary, getParticipation,
  getCheckIns, addComment, deleteComment,
}