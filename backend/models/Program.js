// models/Program.js
// Umbrella — highest level. Contains multiple Projects.
// Budget = sum of all its Projects' budgets (rolled up automatically)
// Also carries the planning metadata used to generate the CBYDP / ABYIP forms.

const mongoose = require('mongoose')
const { STAGE_KEYS, LEGACY_STAGE, BENEFICIARY_GROUPS, normalizeStage } = require('../config/budget')

const programSchema = new mongoose.Schema({
  title:        { type:String, required:true, trim:true },
  description:  { type:String, trim:true },
  category:     { type:String, trim:true, default:'Other' }, // from the SK's list (Maintenance → Program categories)
  categoryOther:{ type:String, default:'', trim:true, maxlength:60 }, // the SK's own wording when the category is Other
  // Stage: proposed → ongoing → implemented → liquidated (or cancelled). Older records may still
  // say planned/completed until the startup migration renames them (utils/migrations.js).
  status:       { type:String, enum:[...STAGE_KEYS, ...Object.keys(LEGACY_STAGE)], default:'proposed' },
  // Published to kabataan (Programs page, landing page). Off = officers only.
  showToKabataan: { type:Boolean, default:true },
  startDate:    { type:Date },
  endDate:      { type:Date },
  municipality: { type:String },
  barangay:     { type:String },
  organizer:    { type:mongoose.Schema.Types.ObjectId, ref:'User', required:true },
  // Every change to the appropriation, with who, when and why (the ISO evaluators: each budget
  // allocation must be traceable). The first entry is the original appropriation.
  budgetHistory: [{
    at:     { type:Date, default:Date.now },
    by:     { type:mongoose.Schema.Types.ObjectId, ref:'User' },
    from:   { ps:Number, mooe:Number, co:Number, total:Number },
    to:     { ps:Number, mooe:Number, co:Number, total:Number },
    reason: { type:String, trim:true, maxlength:300 },
    _id: false,
  }],
  // SK officials the Chairperson assigned to update / remove this PPA (the ISO evaluators).
  // The stage, budget and publishing stay with the Chairperson.
  assignedOfficers: [{ type:mongoose.Schema.Types.ObjectId, ref:'User' }],
  // An officer's request to move the PPA to another stage, waiting for the Chairperson (the ISO
  // evaluators: officials update the status, approved by the SK Chairman). One at a time.
  cancelReason: { type:String, default:'', trim:true, maxlength:1000 }, // why it was cancelled (shown with the stage)
  stageRequest: {
    to:          { type:String, default:'' },
    note:        { type:String, default:'', trim:true, maxlength:500 },
    requestedBy: { type:mongoose.Schema.Types.ObjectId, ref:'User', default:null },
    requestedAt: { type:Date, default:null },
  },
  // Who the PPA is for (the ISO evaluators): particular sitios and/or male or female members only,
  // matched against what members gave at registration. Empty / 'all' = everyone.
  sitios:    [{ type:String, trim:true }],
  openToSex: { type:String, enum:['all','Male','Female'], default:'all' },

  // Fund sources — multiple sources allowed (barangay allocation, sponsors, donations)
  fundSources: [{
    source:      { type:String, required:true },
    amount:      { type:Number, required:true, min:0, set: require('../utils/money').round },
    description: { type:String },
    receivedAt:  { type:Date, default:Date.now },
  }],

  totalBudget:      { type:Number, default:0, set: require('../utils/money').round },
  totalProjectCost: { type:Number, default:0, set: require('../utils/money').round },

  // ── ABYIP / CBYDP planning fields ──────────────────────────────────────────
  fiscalYear:           { type:Number },           // ABYIP year this PPA belongs to
  area:                 { type:String, default:'' },// ABYIP grouping, e.g. "General Administrative Program"
  referenceCode:        { type:String, default:'' },// e.g. "1000-001-001"
  centerOfParticipation:{ type:String, default:'' },// CBYDP grouping (Education, Environment, …)
  objective:            { type:String, default:'' },// CBYDP
  performanceIndicator: { type:String, default:'' },// CBYDP & ABYIP
  expectedResults:      { type:String, default:'' },// ABYIP
  dateOfImplementation: { type:String, default:'' },// ABYIP text range, e.g. "January - December 2026"
  personResponsible:    { type:String, default:'' },// e.g. "SK Treasurer", "SK C.O. Education"

  // CBYDP 3-year targets
  targets: {
    fy1: { type:String, default:'' },
    fy2: { type:String, default:'' },
    fy3: { type:String, default:'' },
  },

  // ABYIP budget classification (MOOE / Personnel Services / Capital Outlay)
  budget: {
    mooe:              { type:Number, default:0, set: require('../utils/money').round },
    personnelServices: { type:Number, default:0, set: require('../utils/money').round },
    capitalOutlay:     { type:Number, default:0, set: require('../utils/money').round },
  },
  // Part of the mandatory and continuing training fund: together these may not exceed 15% of the
  // SK fund (JMC No. 1 s. 2025 §4.3.4.2.4; audit F-12). Set by the Chairperson.
  trainingFund: { type:Boolean, default:false },
  // ───────────────────────────────────────────────────────────────────────────

  photos: [{
    url:        { type:String, required:true },
    caption:    { type:String, default:'' },
    uploadedBy: { type:mongoose.Schema.Types.ObjectId, ref:'User' },
    uploadedAt: { type:Date, default:Date.now },
  }],
  notes: { type:String },

  // Who the PPA is for: groups from a fixed list, open age (adults may benefit too),
  // optional details, and how many
  beneficiaryGroups:   [{ type:String, trim:true }], // from the SK's list (Maintenance → Beneficiary groups)
  openAge:             { type:Boolean, default:false },
  targetBeneficiaries: { type:String, default:'', trim:true },
  beneficiaryCount:    { type:Number, default:null, min:0 },
  updatedBy:           { type:mongoose.Schema.Types.ObjectId, ref:'User', default:null },

  // Dated progress log, newest last. Kabataan see these on the Programs page.
  progressUpdates: [{
    note:     { type:String, required:true, trim:true },
    progress: { type:Number, min:0, max:100, default:null }, // only on updates from before the stages
    status:   { type:String, default:'' },                   // status set with this update, if any
    postedBy: { type:mongoose.Schema.Types.ObjectId, ref:'User' },
    postedAt: { type:Date, default:Date.now },
  }],

  // Physical progress (audit F-31, master prompt 6.5): optional milestones whose weights total 100.
  // Progress counts only milestones the Chairperson verified; it is never computed from money.
  milestones: [{
    title:      { type:String, required:true, trim:true, maxlength:160 },
    weight:     { type:Number, required:true, min:1, max:100 },
    // reported done by an official, with evidence
    doneAt:     { type:Date, default:null },
    doneBy:     { type:mongoose.Schema.Types.ObjectId, ref:'User', default:null },
    evidence:   { type:String, default:'', trim:true, maxlength:1000 },  // what shows it is done
    evidenceUrl:{ type:String, default:'' },                             // a file from /upload/document
    // checked by the Chairperson
    verifiedAt: { type:Date, default:null },
    verifiedBy: { type:mongoose.Schema.Types.ObjectId, ref:'User', default:null },
    returnedReason: { type:String, default:'', trim:true, maxlength:500 }, // last time it was sent back
  }],

  // Supporting files (proposal, resolution, attendance sheet…). Officers only.
  // type, date, reference, visibility, verification and versions: utils/documentSchema.js (audit F-14)
  documents: [require('../utils/documentSchema').documentSchema],
}, { timestamps:true })

// Virtual: remaining budget
programSchema.virtual('remainingBudget').get(function() {
  return this.totalBudget - this.totalProjectCost
})

// Virtual: ABYIP line total (MOOE + PS + CO), falls back to totalBudget
programSchema.virtual('abyipTotal').get(function() {
  const b = this.budget || {}
  const sum = (b.mooe || 0) + (b.personnelServices || 0) + (b.capitalOutlay || 0)
  return sum || this.totalBudget || 0
})

// Who created / last changed each record (stamped from the signed-in user)
programSchema.plugin(require('../utils/auditFields').auditFields)
// Removing moves it to the Archive (restorable); archived records are hidden from ordinary reads
programSchema.plugin(require('../utils/archivable').archivable)
// Every stage change is kept (who, when, why); the old words planned/completed are the same stages
programSchema.plugin(require('../utils/statusHistory').statusHistory, { same: (a, b) => normalizeStage(a) === normalizeStage(b) })

module.exports = mongoose.model('Program', programSchema)