// utils/notify.js
// Creates in-app notifications and sends the matching email. Delivery problems
// are logged, never thrown: the action that triggered them has already happened.
const Notification = require('../models/Notification')
const { sendResidencyVerifiedEmail, sendResidencyRemovedEmail } = require('./sendEmail')

const log = (what) => (err) => console.error(`[notify] ${what} failed:`, err.message)

// `user` needs _id, email and firstName; `released` = held points just added to their balance.
// Returns a promise that always resolves.
const notifyResidencyChange = (user, verified, released = 0) => {
  const inApp = Notification.create(verified
    ? {
        user: user._id, type: 'RESIDENCY_VERIFIED', link: '/kabataan/profile?tab=residency',
        title: 'Your account is verified',
        message: released
          ? `The SK Chairperson verified you as a resident of Barangay Tawiran. The ${released} points from events you checked in to are now in your account.`
          : 'The SK Chairperson verified you as a resident of Barangay Tawiran. You can now join activities, earn points and redeem rewards.',
      }
    : {
        user: user._id, type: 'RESIDENCY_UNVERIFIED', link: '/kabataan/profile?tab=residency',
        title: 'Residency verification removed',
        message: 'Please check that your ID is clear and up to date, or contact the SK Chairperson.',
      }).catch(log('in-app notification'))

  const email = user.email
    ? (verified ? sendResidencyVerifiedEmail(user.email, user.firstName, released) : sendResidencyRemovedEmail(user.email, user.firstName)).catch(log('email'))
    : Promise.resolve()

  return Promise.all([inApp, email])
}

// ── Events ─────────────────────────────────────────────────────────────────
// Kabataan get an in-app notification when an event is posted, when its date, time or venue
// changes, and (if they said they're going or volunteered) when it is cancelled.
// In-app only: emailing every member for every event would run into Gmail's daily limit.
const User = require('../models/User')
const EVENTS_LINK = '/kabataan/events'
const NEWS_LINK = '/kabataan/events?tab=news'
const HEAD_ROLES = ['admin', 'sk_chairperson']
const OFFICER_ROLES = [...HEAD_ROLES, 'sk_secretary', 'sk_treasurer', 'sk_kagawad']
// who works on events and announcements (the Treasurer's console has neither page)
const EVENT_ROLES = [...HEAD_ROLES, 'sk_secretary', 'sk_kagawad']
const consoleOf = (role) => (HEAD_ROLES.includes(role) ? '/admin' : '/sk')
const nameOf = (u) => (u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : '')
const phWhen = (m) => {
  const day = m.date ? new Date(m.date).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : ''
  return [day, m.time ? (m.endTime ? `${m.time} – ${m.endTime}` : m.time) : ''].filter(Boolean).join(', ')
}
const placeOf = (m) => [m.venue, m.municipality].filter(Boolean).join(', ')
const detailsOf = (m) => [phWhen(m), placeOf(m)].filter(Boolean).join(' · ')
// "New meeting", "New sports event": the event's type in words
const KIND = { Meeting: 'meeting', Event: 'event', Workshop: 'workshop', Seminar: 'seminar', Livelihood: 'livelihood activity', Sports: 'sports event' }
const kindOf = (m) => KIND[m.type] || 'event'
const clip = (t, n = 160) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s }

const sendTo = (userIds, doc) => {
  const ids = [...new Set(userIds.map(String))]
  if (!ids.length) return Promise.resolve()
  return Notification.insertMany(ids.map((user) => ({ user, ...doc })), { ordered: false }).catch(log('notification'))
}
// The members an event or program is for: its sitios and sex (none set = the whole barangay)
const audienceQuery = (doc = {}) => {
  const q = { role: 'kabataan', isActive: true, archivedAt: null }
  const sitios = (doc.sitios || []).filter(Boolean)
  if (sitios.length) q.purok = { $in: sitios }
  if (['Male', 'Female'].includes(doc.openToSex)) q.sex = doc.openToSex
  return q
}
const membersFor = async (doc) => (await User.find(audienceQuery(doc)).select('_id').lean()).map((u) => u._id)
// The officials who should hear about something someone else did (never the one who did it); each
// gets the link to their own console
const toOfficers = async (roles, actorId, make) => {
  const people = await User.find({ role: { $in: roles }, isActive: true, archivedAt: null, ...(actorId ? { _id: { $ne: actorId } } : {}) }).select('_id role').lean()
  if (!people.length) return
  await Notification.insertMany(people.map((p) => ({ user: p._id, ...make(consoleOf(p.role)) })), { ordered: false }).catch(log('officer notification'))
}

// A new event: the members it is for, and the other officials
const notifyEventPosted = async (meeting, actor) => {
  try {
    const kind = kindOf(meeting)
    await sendTo(await membersFor(meeting), {
      type: 'EVENT_POSTED', link: EVENTS_LINK,
      title: `New ${kind}: ${meeting.title}`,
      message: detailsOf(meeting) || 'See Events for the details.',
    })
    await toOfficers(EVENT_ROLES, actor?._id, (base) => ({
      type: 'EVENT_POSTED', link: `${base}/meetings`,
      title: `New ${kind}: ${meeting.title}`,
      message: [nameOf(actor) && `Added by ${nameOf(actor)}`, detailsOf(meeting)].filter(Boolean).join(' · '),
    }))
  } catch (e) { log('event notification')(e) }
}

// `changed` = which of date / time / venue changed (from the controller)
const notifyEventChanged = async (meeting, changed) => {
  try {
    await sendTo(await membersFor(meeting), {
      type: 'EVENT_CHANGED', link: EVENTS_LINK,
      title: `Changed: ${meeting.title}`,
      message: `The ${changed.join(' and ')} changed. It is now ${detailsOf(meeting) || 'shown in Events'}.`,
    })
  } catch (e) { log('event notification')(e) }
}

// Only members who were coming (RSVP going / maybe) or volunteered are told it's cancelled
const notifyEventCancelled = (meeting) => {
  const ids = [
    ...(meeting.rsvp || []).filter((r) => r.user && r.status !== 'notgoing').map((r) => r.user),
    ...(meeting.volunteers || []).filter((v) => v.user).map((v) => v.user),
  ]
  return sendTo(ids, {
    type: 'EVENT_CANCELLED', link: EVENTS_LINK,
    title: `Cancelled: ${meeting.title}`,
    message: `The SK cancelled this ${kindOf(meeting)}${phWhen(meeting) ? ` (${phWhen(meeting)})` : ''}.`,
  })
}

// ── Announcements ──────────────────────────────────────────────────────────
// A post written by an official (not the ones the system copies from events and programs, which
// already notify): every member, and the other officials who post announcements
const notifyAnnouncementPosted = async (ann, actor) => {
  try {
    if (ann.sourceType && ann.sourceType !== 'manual') return
    await sendTo(await membersFor({}), {
      type: 'ANNOUNCEMENT_POSTED', link: NEWS_LINK,
      title: `New announcement: ${ann.title}`,
      message: clip(ann.content) || 'Open it in Events → News.',
    })
    await toOfficers(EVENT_ROLES, actor?._id, (base) => ({
      type: 'ANNOUNCEMENT_POSTED', link: `${base}/announcements`,
      title: `New announcement: ${ann.title}`,
      message: nameOf(actor) ? `Posted by ${nameOf(actor)}` : '',
    }))
  } catch (e) { log('announcement notification')(e) }
}

// An official edited the title or text of their post (SRS M5 a: "new and updated announcements"):
// every member is told what it says now
const notifyAnnouncementUpdated = async (ann) => {
  try {
    if (ann.sourceType && ann.sourceType !== 'manual') return
    await sendTo(await membersFor({}), {
      type: 'ANNOUNCEMENT_UPDATED', link: NEWS_LINK,
      title: `Updated announcement: ${ann.title}`,
      message: clip(ann.content) || 'Open it in Events → News.',
    })
  } catch (e) { log('announcement notification')(e) }
}

// ── Programs (PPA) ─────────────────────────────────────────────────────────
// A new program, for the other officials (it starts as Proposed; members can't see it yet)
const notifyProgramProposed = (program, actor) => toOfficers(OFFICER_ROLES, actor?._id, (base) => ({
  type: 'PROGRAM_PROPOSED', link: `${base}/programs/${program._id}`,
  title: `New program proposed: ${program.title}`,
  message: nameOf(actor) ? `Added by ${nameOf(actor)}. It becomes Ongoing once its supporting document is attached and it is approved.` : '',
})).catch(log('program notification'))

// A program members can now see (it is under way): the members it is for
const notifyProgramPublic = async (program) => {
  try {
    await sendTo(await membersFor(program), {
      type: 'PROGRAM_PUBLIC', link: `/kabataan/programs/${program._id}`,
      title: `New program: ${program.title}`,
      message: clip(program.description) || 'It is now under way. See what it is for and how it is going.',
    })
  } catch (e) { log('program notification')(e) }
}

// A progress update on a program members can see
const notifyProgramUpdate = async (program, note) => {
  try {
    await sendTo(await membersFor(program), {
      type: 'PROGRAM_UPDATE', link: `/kabataan/programs/${program._id}`,
      title: `Update on ${program.title}`,
      message: clip(note),
    })
  } catch (e) { log('program notification')(e) }
}

module.exports = {
  notifyResidencyChange, notifyEventPosted, notifyEventChanged, notifyEventCancelled,
  notifyAnnouncementPosted, notifyAnnouncementUpdated, notifyProgramProposed, notifyProgramPublic, notifyProgramUpdate,
  audienceQuery, consoleOf, OFFICER_ROLES, EVENT_ROLES, HEAD_ROLES,
}
