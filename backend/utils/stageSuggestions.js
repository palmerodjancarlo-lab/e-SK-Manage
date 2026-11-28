// utils/stageSuggestions.js — the system keeps track of each PPA's stage from what it already
// knows (its dates, its supporting document, its expenses) and tells the SK Chairperson when a
// stage is due. Nothing moves by itself: the Chairperson confirms with one click, and the move
// goes through the normal stage change (same rules, history and audit log).
const { normalizeStage, stageLabel } = require('../config/budget')
const { isBeforeToday } = require('./dates')

const fmt = (d) => new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' })

// program: { status, startDate, endDate, documents }; pending: its expenses waiting for approval.
// Returns { to, reason, note } — `to` is '' when it needs attention but there is no stage to move to
// yet — or null when nothing is due.
const suggestStage = (program, pending = 0) => {
  const stage = normalizeStage(program.status)
  if (stage === 'proposed') {
    if ((program.documents || []).length) {
      return { to: 'ongoing', reason: 'Its supporting document is attached. Approve it to start; money can then be spent from it.', note: 'Approved: the supporting document is attached.' }
    }
    if (program.startDate && isBeforeToday(program.startDate)) {
      return { to: '', reason: `Its start date (${fmt(program.startDate)}) has passed, but it is still Proposed. Attach the supporting document to approve it, or change its dates.`, note: '' }
    }
    return null
  }
  if (stage === 'ongoing' && program.endDate && isBeforeToday(program.endDate)) {
    return { to: 'implemented', reason: `Its end date (${fmt(program.endDate)}) has passed.`, note: `Marked ${stageLabel('implemented')}: its end date (${fmt(program.endDate)}) has passed.` }
  }
  if (stage === 'implemented' && !pending) {
    return { to: 'liquidated', reason: 'No expense is waiting for approval. If every receipt is in, mark it Liquidated.', note: 'Marked Liquidated: every expense is accounted for.' }
  }
  return null
}

module.exports = { suggestStage }
