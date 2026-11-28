// models/ReportTask.js — the SK Chairperson assigns who prepares a report, and by when
// (the ISO evaluators: "specify who was assigned to generate a report").
const mongoose = require('mongoose')

const KINDS = ['annual_budget', 'utilization', 'abyip', 'cbydp']

const reportTaskSchema = new mongoose.Schema({
  kind:       { type: String, enum: KINDS, required: true },
  fiscalYear: { type: Number, required: true, min: 2000, max: 2100 },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  dueDate:    { type: Date, default: null },
  note:       { type: String, default: '', trim: true, maxlength: 500 },
  status:     { type: String, enum: ['open', 'done'], default: 'open' },
  doneAt:     { type: Date, default: null },
  createdBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true })

reportTaskSchema.statics.KINDS = KINDS
reportTaskSchema.plugin(require('../utils/auditFields').auditFields)

module.exports = mongoose.model('ReportTask', reportTaskSchema)
