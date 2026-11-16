// models/Program.js
// Umbrella — highest level. Contains multiple Projects.
// Budget = sum of all its Projects' budgets (rolled up automatically)
// Also carries the planning metadata used to generate the CBYDP / ABYIP forms.

const mongoose = require('mongoose')
const { STAGE_KEYS, LEGACY_STAGE, BENEFICIARY_GROUPS } = require('../config/budget')

const programSchema = new mongoose.Schema({
  title:        { type:String, required:true, trim:true },
  description:  { type:String, trim:true },
  category:     { type:String, enum:['Youth Development','Health','Livelihood','Education','Environment','Sports','Peace and Order','Other'], default:'Other' },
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

  // Fund sources — multiple sources allowed (barangay allocation, sponsors, donations)
  fundSources: [{
    source:      { type:String, required:true },
    amount:      { type:Number, required:true, min:0 },
    description: { type:String },
    receivedAt:  { type:Date, default:Date.now },
  }],

  totalBudget:      { type:Number, default:0 },
  totalProjectCost: { type:Number, default:0 },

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
    mooe:              { type:Number, default:0 },
    personnelServices: { type:Number, default:0 },
    capitalOutlay:     { type:Number, default:0 },
  },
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
  beneficiaryGroups:   [{ type:String, enum:BENEFICIARY_GROUPS }],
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

  // Supporting files (proposal, resolution, attendance sheet…). Officers only.
  documents: [{
    name:       { type:String, required:true, trim:true },
    url:        { type:String, required:true },
    uploadedBy: { type:mongoose.Schema.Types.ObjectId, ref:'User' },
    uploadedAt: { type:Date, default:Date.now },
  }],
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

module.exports = mongoose.model('Program', programSchema)