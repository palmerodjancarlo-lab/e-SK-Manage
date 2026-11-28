// models/CouncilTerm.js
// A past SK council and its term (the ISO evaluators: keep a record of previous officials and
// their years). Saved from the current officials at the end of a term, or typed in for older ones.
const mongoose = require('mongoose')

const councilTermSchema = new mongoose.Schema({
  startYear: { type: Number, required: true, min: 1990, max: 2100 },
  endYear:   { type: Number, required: true, min: 1990, max: 2100 },
  officials: [{
    name:     { type: String, required: true, trim: true, maxlength: 120 },
    position: { type: String, required: true, trim: true, maxlength: 80 }, // e.g. SK Chairperson, SK Member
    // Linked account (terms recorded through the handover; older typed records have none)
    user:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    role:     { type: String, enum: ['', 'sk_chairperson', 'sk_secretary', 'sk_treasurer', 'sk_kagawad'], default: '' },
    kind:     { type: String, enum: ['', 'elected', 'appointed'], default: '' },
    _id: false,
  }],
  // past: a finished council · active: the council in office · incoming: elected, waiting for the turnover
  status:    { type: String, enum: ['past', 'active', 'incoming'], default: 'past' },
  startedAt: { type: Date, default: null },  // when the turnover made it active
  endedAt:   { type: Date, default: null },  // when the next turnover ended it
  // The turnover that started this term (JMC No. 1 s. 2025 §6.0: inventory of properties, financial
  // records, documents and money accountabilities before the end of the term)
  turnover: {
    at:            { type: Date, default: null },
    by:            { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    inventoryDone: { type: Boolean, default: false },
    notes:         { type: String, default: '', trim: true, maxlength: 500 },
  },
  notes:     { type: String, default: '', trim: true, maxlength: 500 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true })

councilTermSchema.index({ startYear: -1 })
councilTermSchema.plugin(require('../utils/auditFields').auditFields)

module.exports = mongoose.model('CouncilTerm', councilTermSchema)
