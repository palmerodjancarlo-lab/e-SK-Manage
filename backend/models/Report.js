// models/Report.js
// Stores a generated report (e.g. ABYIP, CBYDP) with an editable snapshot of its
// data, so a finalized/submitted copy always reflects the figures at that time.
const mongoose = require('mongoose')

const reportSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  type: {
    type: String,
    enum: ['abyip', 'cbydp', 'financial', 'ppa', 'accomplishment', 'attendance', 'annual_budget', 'utilization', 'accomplishment_report', 'custom'],
    default: 'abyip',
  },
  fiscalYear: { type: Number },              // for ABYIP (single year)
  periodStart: { type: Date },
  periodEnd: { type: Date },

  // The editable form content (funding header, areas, rows, signatories…)
  data: { type: mongoose.Schema.Types.Mixed, default: {} },
  // Computed totals snapshot
  summary: { type: mongoose.Schema.Types.Mixed, default: {} },

  fileUrl: { type: String, default: '' },    // optional exported copy
  status: { type: String, enum: ['draft', 'finalized', 'submitted'], default: 'draft' },
  // A finalized or submitted report is locked. To correct it the Chairperson reopens it with a reason;
  // the copy as it was finalized is kept here, so what was certified is never lost (audit F-04).
  versions: [{
    status:     { type: String },
    title:      { type: String },
    data:       { type: mongoose.Schema.Types.Mixed },
    summary:    { type: mongoose.Schema.Types.Mixed },
    keptAt:     { type: Date, default: Date.now },
    reopenedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reason:     { type: String, trim: true, maxlength: 500 },
    _id: false,
  }],

  generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  notes: { type: String, default: '' },
}, { timestamps: true })

// Who created / last changed each record (stamped from the signed-in user)
reportSchema.plugin(require('../utils/auditFields').auditFields)
// Removing moves it to the Archive (restorable); archived records are hidden from ordinary reads
reportSchema.plugin(require('../utils/archivable').archivable)

module.exports = mongoose.model('Report', reportSchema)