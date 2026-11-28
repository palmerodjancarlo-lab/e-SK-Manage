// utils/twoPerson.js
// Two-person control over money (audit F-10, F-17; JMC No. 1 s. 2025 §4.3.4.5 and §4.3.5.7: the SK
// Treasurer has custody of the funds and keeps the records). Whoever records money is never the one
// who checks it:
//   • recorded by the SK Treasurer (or another official) → checked by the SK Chairperson
//   • recorded by the SK Chairperson → checked by the SK Treasurer
// When the SK has no active Treasurer account, the Chairperson's entries go through as before, with
// a note in the record's history, so the SK is never locked out of its own money.
const User = require('../models/User')

const HEAD = ['admin', 'sk_chairperson']
const isHead = (role) => HEAD.includes(role)

// Funds that count as money received: not voided, and verified (funds saved before Phase 5 have no
// needsVerification field and count, as they always did)
const COUNTED_FUND = { isVoided: false, needsVerification: { $ne: true } }

const hasTreasurer = async () => !!(await User.exists({ role: 'sk_treasurer', isActive: true, archivedAt: null }))

// Who checks an entry recorded by this role: 'head', 'treasurer', or null (no second person available)
const checkerFor = async (recorderRole) => {
  if (!isHead(recorderRole)) return 'head'
  return (await hasTreasurer()) ? 'treasurer' : null
}

// May `actor` check (approve, reject, verify) an entry recorded by `recorder`? Returns an error or null.
const checkError = (recorder, actor) => {
  const recorderId = String(recorder?._id || recorder || '')
  if (recorderId && recorderId === String(actor?._id)) return 'You recorded this, so someone else checks it: the SK Chairperson checks the Treasurer’s entries, and the SK Treasurer checks the Chairperson’s.'
  const recorderRole = recorder?.role
  if (isHead(actor?.role)) {
    if (isHead(recorderRole)) return 'The SK Treasurer checks entries recorded by the Chairperson.'
    return null
  }
  if (actor?.role === 'sk_treasurer') return isHead(recorderRole) ? null : 'The SK Treasurer checks only the entries the Chairperson recorded.'
  return 'Only the SK Chairperson or the SK Treasurer checks money entries.'
}

module.exports = { COUNTED_FUND, hasTreasurer, checkerFor, checkError, isHead }
