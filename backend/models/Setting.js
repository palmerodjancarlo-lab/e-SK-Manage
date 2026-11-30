// models/Setting.js
// Singleton document holding public, admin-editable site settings
// (e.g. the Contact block shown on the landing page).
const mongoose = require('mongoose')

const SettingSchema = new mongoose.Schema({
  key:      { type: String, default: 'site', unique: true }, // single row
  address:  { type: String, default: 'SK Office, Barangay Tawiran, Sta. Cruz, Marinduque' },
  email:    { type: String, default: 'sktawiran@gmail.com' },
  phone:    { type: String, default: '' },
  facebook: { type: String, default: '' },
  // (What KK members see of the budget is no longer a setting. The SK decided on full transparency
  // (2026-11-28): members always see the approved budget, each program's budget and what is left,
  // approved expenses with their receipts, and every fund received. Old rows may still hold
  // showProgramBudgets / showReceipts / showFundsReceived; nothing reads them.)
  // (The budget figure members see is no longer a setting: it is always the approved Annual Budget,
  // shown to everyone. Old rows may still hold publishedBudget / showBudgetFigure; nothing reads them.)
  // What the 25% Personal Services and 15% training caps are taken from (audit F-36). JMC No. 1
  // s. 2025 says "of the SK fund"; until the municipal budget officer confirms, the default is all
  // funds available (beginning balance + 10% share + other receipts). 'share' = the year's 10% only.
  capBase: { type: String, enum: ['available', 'share'], default: 'available' },
  // What each recognition level receives, in the SK's words. Empty = the matrix default.
  recognition: {
    platinum: { type: String, default: '', trim: true, maxlength: 120 },
    gold:     { type: String, default: '', trim: true, maxlength: 120 },
    silver:   { type: String, default: '', trim: true, maxlength: 120 },
    bronze:   { type: String, default: '', trim: true, maxlength: 120 },
  },
  // Landing page content the SK Chairperson edited (config/landingDefaults.js fills in the rest).
  // null = the built-in wording.
  landing: { type: mongoose.Schema.Types.Mixed, default: null },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true })

// Who created / last changed each record (stamped from the signed-in user)
SettingSchema.plugin(require('../utils/auditFields').auditFields)

module.exports = mongoose.model('Setting', SettingSchema)