// models/AnnualBudget.js
// The SK's approved Annual Budget for one fiscal year — the ceiling every PPA's appropriation
// must fit under. Mirrors the SK's own form: Part I beginning cash balance, Part II receipts
// program (10% of the barangay general fund + other receipts), and the funds available for
// appropriation. Appropriations themselves are the PPAs' PS / MOOE / CO amounts.
const mongoose = require('mongoose')

const annualBudgetSchema = new mongoose.Schema({
  fiscalYear:       { type: Number, required: true, unique: true },
  beginningBalance: { type: Number, default: 0, min: 0 },   // Part I. Beginning cash balance
  tenPercentShare:  { type: Number, default: 0, min: 0 },   // Ten percent (10%) of the general fund of the barangay
  otherReceipts:    { type: Number, default: 0, min: 0 },   // Miscellaneous income / fund-raising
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
