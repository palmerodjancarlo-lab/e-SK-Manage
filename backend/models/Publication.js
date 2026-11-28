// models/Publication.js
// What KK members see of the money, one quarter at a time (audit F-27; JMC No. 1 s. 2025 §4.3.6.1–
// 4.3.6.3): the Statement of Actual Receipts and Expenditures (Annex H), worked out from the records
// (utils/statement.js). Prepared → reviewed by another official → certified by the SK Chairperson →
// published. The figures are frozen when certified; members see published statements only. A wrong
// statement is not edited: a corrected one is prepared for the same quarter and replaces it when
// published (the old one stays, marked replaced).
const mongoose = require('mongoose')
const ref = { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
const step = { by: ref, at: { type: Date, default: null }, note: { type: String, trim: true, default: '', maxlength: 500 } }

const publicationSchema = new mongoose.Schema({
  fiscalYear: { type: Number, required: true },
  quarter:    { type: Number, required: true, min: 1, max: 4 },
  status:     { type: String, enum: ['draft', 'under_review', 'certified', 'published', 'replaced', 'withdrawn'], default: 'draft' },
  statement:  { type: mongoose.Schema.Types.Mixed, required: true }, // utils/statement.js; frozen once certified
  prepared:   step,
  reviewed:   step,  // by an official other than whoever prepared it
  certified:  step,  // the SK Chairperson certifies it (§4.3.6.2)
  published:  { ...step, places: { type: String, trim: true, default: '', maxlength: 300 } }, // where it was posted
  replaces:   { type: mongoose.Schema.Types.ObjectId, ref: 'Publication', default: null },
  correctionReason: { type: String, trim: true, default: '', maxlength: 500 },
  history: [{ action: String, by: ref, at: { type: Date, default: Date.now }, detail: { type: String, default: '' }, _id: false }],
}, { timestamps: true })

publicationSchema.plugin(require('../utils/auditFields').auditFields)

module.exports = mongoose.model('Publication', publicationSchema)
