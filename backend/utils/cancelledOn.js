// utils/cancelledOn.js
// When a program, project or activity was cancelled, and whether a receipt can still be charged to it.
// Money spent before the cancellation (a deposit already paid, for example) must still be recorded
// where it was spent, so the books stay complete and nothing is moved to another PPA (the SK does not
// realign). A receipt dated after the cancellation day is refused (team, 2026-11-30).

// the day in Philippine time, as YYYY-MM-DD, so dates compare as text
const day = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
const long = (d) => new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' })

const isCancelled = (doc) => doc?.status === 'cancelled'

// The moment it was cancelled: the last move to Cancelled in its status history. Records cancelled
// before the history was kept fall back to their last change.
const cancelledOn = (doc) => {
  const h = [...(doc?.statusHistory || [])].reverse().find((x) => x.to === 'cancelled')
  return h?.at || doc?.updatedAt || null
}

// Why it was cancelled (the reason written when it was cancelled)
const cancelReasonOf = (doc) => {
  const h = [...(doc?.statusHistory || [])].reverse().find((x) => x.to === 'cancelled')
  return String(h?.reason || doc?.cancelReason || '').trim()
}

// null when a receipt with this date may be charged to it; otherwise the message to show
const cancelledError = (doc, dateSpent) => {
  if (!isCancelled(doc)) return null
  const on = cancelledOn(doc)
  if (on && dateSpent && !Number.isNaN(new Date(dateSpent).getTime()) && day(dateSpent) <= day(on)) return null
  return on
    ? `“${doc.title}” was cancelled on ${long(on)}, so only receipts dated on or before that day can be charged to it.`
    : `“${doc.title}” is cancelled — charge this expense to another PPA.`
}

module.exports = { isCancelled, cancelledOn, cancelReasonOf, cancelledError, day }
