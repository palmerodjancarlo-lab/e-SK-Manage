// models/Suggestion.js
// A suggestion from a KK member or an SK official (the ISO evaluators): a project idea, or where
// the SK's money should go. The SK Chairperson approves or declines it with a reply; an approved
// project idea can become a Proposed PPA.
const mongoose = require('mongoose')

// question: a KK member's question about the published budget figures (audit F-29), with its own
// statuses: submitted → under_review → responded → resolved (reopened by a follow-up)
const KINDS = ['project', 'budget', 'question']
const STATUSES = ['pending', 'approved', 'declined']
const QUESTION_STATUSES = ['submitted', 'under_review', 'responded', 'resolved']

const suggestionSchema = new mongoose.Schema({
  kind:     { type: String, enum: KINDS, required: true },             // project idea / where money should go
  title:    { type: String, required: true, trim: true, maxlength: 120 },
  details:  { type: String, required: true, trim: true, maxlength: 2000 },
  category: { type: String, default: '', trim: true, maxlength: 60 },
  estimatedCost: { type: Number, default: null, min: 0 },              // optional, in pesos
  program:  { type: mongoose.Schema.Types.ObjectId, ref: 'Program', default: null }, // budget: the PPA it is about, if any
  suggestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  status:   { type: String, enum: [...STATUSES, ...QUESTION_STATUSES], default: 'pending', index: true },
  // questions: the statement it is about, and the conversation (member ↔ SK)
  publication: { type: mongoose.Schema.Types.ObjectId, ref: 'Publication', default: null },
  thread: [{ by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, from: { type: String, enum: ['member', 'sk'] }, text: { type: String, trim: true, maxlength: 1500 }, at: { type: Date, default: Date.now }, _id: false }],
  resolvedAt: { type: Date, default: null },
  response: { type: String, default: '', trim: true, maxlength: 1000 }, // the Chairperson's reply
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reviewedAt: { type: Date, default: null },
  createdProgram: { type: mongoose.Schema.Types.ObjectId, ref: 'Program', default: null }, // PPA made from it
}, { timestamps: true })

suggestionSchema.index({ suggestedBy: 1, createdAt: -1 })
suggestionSchema.statics.KINDS = KINDS
suggestionSchema.statics.STATUSES = STATUSES
suggestionSchema.statics.QUESTION_STATUSES = QUESTION_STATUSES

// who created / who last changed (the panel's audit fields on every table)
suggestionSchema.plugin(require('../utils/auditFields').auditFields)

module.exports = mongoose.model('Suggestion', suggestionSchema)
