// utils/review.js
// The SK Chairperson's review of projects and activities the SK Secretary adds (decided by the team):
//   • the Chairperson and the Secretary may add projects and activities;
//   • what the Chairperson adds is approved at once;
//   • what the Secretary adds waits for the Chairperson, who approves it or sends it back with a
//     reason; the Secretary fixes a returned one, and it goes back for review.
// Until approved it is a draft: it can't start, take expenses or attendance, count in the progress,
// or be seen by members. Records from before this have no review and count as approved.
const mongoose = require('mongoose')

const reviewSchema = new mongoose.Schema({
  state:       { type: String, enum: ['approved', 'pending', 'returned'], default: 'approved' },
  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  submittedAt: { type: Date, default: null },
  decidedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  decidedAt:   { type: Date, default: null },
  note:        { type: String, default: '', trim: true, maxlength: 500 }, // why it was sent back
}, { _id: false })

// approved, or from before reviews (no review saved)
const APPROVED = { 'review.state': { $nin: ['pending', 'returned'] } }
const isApproved = (doc) => !doc?.review?.state || doc.review.state === 'approved'
const REVIEW_WORD = { pending: 'waiting for the SK Chairperson’s approval', returned: 'sent back to the SK Secretary' }

module.exports = { reviewSchema, APPROVED, isApproved, REVIEW_WORD }
