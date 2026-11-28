// models/BudgetAdjustment.js
// A request to change the approved Annual Budget (audit F-13): a realignment between PPAs / expense
// classes, or a supplemental budget. Submitting a request moves no money and authorizes no spending;
// the program budgets change only when the Chairperson applies a request that passed every step.
//
// Rules from JMC No. 1 s. 2025 (verified in the text):
//   §4.3.3.2   changes in the annual budget may be done through supplemental budgets, (1) when supported
//              by funds actually available as certified by the SK Treasurer, or (2) if covered by new
//              revenue sources, the PPAs consistent with the ABYIP
//   §4.3.3.1   approved by SK Resolution (majority of all members), signed by the Chairperson
//   §4.3.3.3   resolution posted within 5 days;  §4.3.3.4 submitted to the Sangguniang Bayan through the
//              municipal budget officer within 10 days
//   §4.3.4     reviewed within 60 days (operative / with conditions / inoperative in part or entirely /
//              returned if incomplete); no action in 60 days = deemed approved
// NOT settled by the text, so recorded case by case: whether a realignment between existing PPAs needs
// a supplemental budget (and the review) or only an SK Resolution — the Chairperson records which, and
// who confirmed it (Municipal Budget Office or other authority).
const mongoose = require('mongoose')
const roundMoney = require('../utils/money').round
const ref = (m) => ({ type: mongoose.Schema.Types.ObjectId, ref: m, default: null })
const CLS = ['ps', 'mooe', 'co']

const adjustmentSchema = new mongoose.Schema({
  fiscalYear: { type: Number, required: true },
  type: { type: String, enum: ['realignment', 'supplemental'], required: true },
  lines: [{
    fromProgram: ref('Program'), fromClass: { type: String, enum: ['', ...CLS], default: '' }, // realignment only
    toProgram:   { type: mongoose.Schema.Types.ObjectId, ref: 'Program', required: true },
    toClass:     { type: String, enum: CLS, required: true },
    amount:      { type: Number, required: true, min: 0.01, set: roundMoney },
    _id: false,
  }],
  // supplemental: where the money comes from (§4.3.3.2)
  sourceOfFunds: {
    basis:       { type: String, enum: ['', 'certified_available', 'new_revenue'], default: '' },
    description: { type: String, trim: true, default: '', maxlength: 300 },
  },
  reason: { type: String, required: true, trim: true, maxlength: 1000 },
  documents: [{ name: { type: String, trim: true, maxlength: 120 }, url: String, at: { type: Date, default: Date.now }, by: ref('User'), _id: false }],

  // the SK Treasurer's certification of funds actually available (required for a supplemental budget)
  certification: { by: ref('User'), at: { type: Date, default: null }, amount: { type: Number, default: 0, set: roundMoney }, note: { type: String, default: '', maxlength: 300 } },
  // the SK's decision
  skDecision: {
    decision: { type: String, enum: ['', 'approved', 'disapproved'], default: '' },
    resolutionNumber: { type: String, trim: true, default: '', maxlength: 60 },
    resolutionDate: { type: Date, default: null },
    documentUrl: { type: String, default: '' },
    majority: { type: Boolean, default: false },
    reason: { type: String, trim: true, default: '', maxlength: 500 },
    by: ref('User'), at: { type: Date, default: null },
  },
  // realignment: how it was settled whether a supplemental budget is needed (to confirm, see above)
  route: { type: String, enum: ['', 'supplemental', 'resolution_confirmed'], default: '' },
  routeConfirmation: {
    authority: { type: String, trim: true, default: '', maxlength: 120 }, // e.g. Municipal Budget Office
    reference: { type: String, trim: true, default: '', maxlength: 120 }, // letter No., or name and position
    date: { type: Date, default: null }, by: ref('User'), at: { type: Date, default: null },
  },
  // supplemental (or realignment handled as one): posting and submission for review
  posting:    { date: { type: Date, default: null } },
  submission: { date: { type: Date, default: null }, reference: { type: String, trim: true, default: '', maxlength: 120 } },
  review: {
    result: { type: String, enum: ['', 'operative', 'operative_conditions', 'inoperative_part', 'inoperative_entire', 'returned', 'deemed_approved'], default: '' },
    date: { type: Date, default: null }, reference: { type: String, trim: true, default: '', maxlength: 120 },
    conditions: { type: String, trim: true, default: '', maxlength: 500 }, by: ref('User'), at: { type: Date, default: null },
  },
  applied: {
    by: ref('User'), at: { type: Date, default: null },
    changes: [{ program: ref('Program'), cls: String, from: Number, to: Number, _id: false }],
  },
  status: { type: String, enum: ['requested', 'sk_approved', 'for_review', 'ready', 'applied', 'disapproved', 'inoperative', 'withdrawn'], default: 'requested' },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  history: [{ action: String, by: ref('User'), at: { type: Date, default: Date.now }, detail: { type: String, default: '' }, _id: false }],
}, { timestamps: true })

adjustmentSchema.plugin(require('../utils/auditFields').auditFields)

module.exports = mongoose.model('BudgetAdjustment', adjustmentSchema)
