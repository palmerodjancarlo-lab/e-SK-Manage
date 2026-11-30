// utils/documentSchema.js
// A supporting document of a program, project or activity (audit F-14): its type, date and reference,
// who may see it, and whether the SK Chairperson verified it. A verified document is never removed:
// a corrected one is uploaded as a new version and the old one is kept as "replaced".
// Documents saved before Phase 5 have no status or type; they show as "not yet reviewed" / Other.
const mongoose = require('mongoose')

const DOC_TYPES = ['proposal', 'activity_design', 'resolution', 'budget', 'attendance', 'report', 'quotation', 'contract', 'photo', 'other']
const DOC_STATUSES = ['pending', 'verified', 'rejected', 'superseded']

const documentSchema = new mongoose.Schema({
  name:       { type: String, required: true, trim: true, maxlength: 120 },
  url:        { type: String, required: true },
  docType:    { type: String, enum: DOC_TYPES, default: 'other' },
  docDate:    { type: Date, default: null },                               // the date on the document
  reference:  { type: String, trim: true, default: '', maxlength: 80 },    // e.g. SK Resolution No. 7, s. 2026
  visibility: { type: String, enum: ['officials', 'members'], default: 'officials' }, // members: shown once verified (Phase 7)
  status:     { type: String, enum: DOC_STATUSES },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  verifiedAt: { type: Date, default: null },
  rejectReason: { type: String, trim: true, default: '', maxlength: 300 },
  replaces:   { type: mongoose.Schema.Types.ObjectId, default: null },     // the earlier version
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  uploadedAt: { type: Date, default: Date.now },
})

module.exports = { documentSchema, DOC_TYPES, DOC_STATUSES }
