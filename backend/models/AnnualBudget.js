// models/AnnualBudget.js
// The SK's approved Annual Budget for one fiscal year — the ceiling every PPA's appropriation
// must fit under. Mirrors the SK's own form: Part I beginning cash balance, Part II receipts
// program (10% of the barangay general fund + other receipts), and the funds available for
// appropriation. Appropriations themselves are the PPAs' PS / MOOE / CO amounts.
const mongoose = require('mongoose')

const annualBudgetSchema = new mongoose.Schema({
  fiscalYear:       { type: Number, required: true, unique: true },
  beginningBalance: { type: Number, default: 0, min: 0, set: require('../utils/money').round },   // Part I. Beginning cash balance
  tenPercentShare:  { type: Number, default: 0, min: 0, set: require('../utils/money').round },   // Ten percent (10%) of the general fund of the barangay
  otherReceipts:    { type: Number, default: 0, min: 0, set: require('../utils/money').round },   // Miscellaneous income / fund-raising
  status:           { type: String, enum: ['draft', 'approved'], default: 'draft' },
  approvedAt:       { type: Date, default: null },
  // Scanned copy of the signed Annual Budget (the SK asked to keep it in the system)
  document: {
    name: { type: String, default: '', trim: true },
    url:  { type: String, default: '' },
    uploadedAt: { type: Date, default: null },
    // The SK Chairperson asked that kabataan can open the signed copy; he can switch it off
    showToKabataan: { type: Boolean, default: true },
  },
  // The SK Resolution approving the budget (JMC No. 1 s. 2025 §4.3.3.1); required to mark it approved
  resolution: {
    number: { type: String, default: '', trim: true, maxlength: 60 },
    date:   { type: Date, default: null },
  },
  // Every save, approval and reopening, never cleared (audit F-05)
  history: [{
    at:      { type: Date, default: Date.now },
    by:      { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    action:  { type: String, enum: ['saved', 'approved', 'reopened'] },
    figures: { beginningBalance: Number, tenPercentShare: Number, otherReceipts: Number },
    reason:  { type: String, default: '', trim: true, maxlength: 500 },
    _id: false,
  }],
  // The PPAs' appropriations as approved (audit F-13): taken when the budget is approved, or before
  // the first adjustment for a budget approved earlier. Never changed afterwards.
  originalAppropriations: [{
    program: { type: mongoose.Schema.Types.ObjectId, ref: 'Program' }, title: String,
    ps: Number, mooe: Number, co: Number, total: Number, _id: false,
  }],
  originalTakenAt: { type: Date, default: null },
  // Applied supplemental budgets: money added to the year's funds available (models/BudgetAdjustment.js)
  supplements: [{
    adjustment: { type: mongoose.Schema.Types.ObjectId, ref: 'BudgetAdjustment' },
    amount: { type: Number, set: require('../utils/money').round }, source: String, at: { type: Date, default: Date.now }, _id: false,
  }],
  notes:     { type: String, default: '', trim: true, maxlength: 500 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true })

annualBudgetSchema.virtual('totalAvailable').get(function () {
  return Math.round(((this.beginningBalance || 0) + (this.tenPercentShare || 0) + (this.otherReceipts || 0)) * 100) / 100
})

// Who created / last changed each record (stamped from the signed-in user)
annualBudgetSchema.plugin(require('../utils/auditFields').auditFields)

module.exports = mongoose.model('AnnualBudget', annualBudgetSchema)
