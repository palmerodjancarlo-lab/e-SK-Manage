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
const phWhen = (m) => {
  const day = m.date ? new Date(m.date).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : ''
  return [day, m.time].filter(Boolean).join(', ')
}
const placeOf = (m) => [m.venue, m.municipality].filter(Boolean).join(', ')
const detailsOf = (m) => [phWhen(m), placeOf(m)].filter(Boolean).join(' · ')

const sendTo = (userIds, doc) => {
  const ids = [...new Set(userIds.map(String))]
  if (!ids.length) return Promise.resolve()
  return Notification.insertMany(ids.map((user) => ({ user, ...doc })), { ordered: false }).catch(log('event notification'))
}
const activeKabataan = async () => (await User.find({ role: 'kabataan', isActive: true }).select('_id').lean()).map((u) => u._id)

const notifyEventPosted = async (meeting) => {
  try {
    await sendTo(await activeKabataan(), {
      type: 'EVENT_POSTED', link: EVENTS_LINK,
      title: `New ${String(meeting.type || 'event').toLowerCase()}: ${meeting.title}`,
      message: detailsOf(meeting) || 'See Events for the details.',
    })
  } catch (e) { log('event notification')(e) }
}

// `changed` = which of date / time / venue changed (from the controller)
const notifyEventChanged = async (meeting, changed) => {
  try {
    await sendTo(await activeKabataan(), {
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
    message: `The SK cancelled this ${String(meeting.type || 'event').toLowerCase()}${phWhen(meeting) ? ` (${phWhen(meeting)})` : ''}.`,
  })
}

module.exports = { notifyResidencyChange, notifyEventPosted, notifyEventChanged, notifyEventCancelled }
