// models/Project.js
// Under a Program. Contains multiple Activities.
// Cost = sum of all its Activities' costs (rolled up automatically)

const mongoose = require('mongoose')

const projectSchema = new mongoose.Schema({
  program:      { type:mongoose.Schema.Types.ObjectId, ref:'Program', required:true },
  title:        { type:String, required:true, trim:true },
  description:  { type:String, trim:true },
  status:       { type:String, enum:['planned','ongoing','completed','cancelled'], default:'planned' },
  startDate:    { type:Date },
  endDate:      { type:Date },
  adjustedEndDate: { type:Date },   // if timeline was extended
  coordinator:  { type:mongoose.Schema.Types.ObjectId, ref:'User' },
  // Supporting documents (audit F-14): utils/documentSchema.js
  documents: [require('../utils/documentSchema').documentSchema],
  createdBy:    { type:mongoose.Schema.Types.ObjectId, ref:'User', required:true },
  // Added by the SK Secretary: waits for the SK Chairperson's approval (utils/review.js)
  review: { type: require('../utils/review').reviewSchema, default: () => ({ state: 'approved' }) },

  // Budget allocated to this project from the program
  allocatedBudget: { type:Number, default:0, set: require('../utils/money').round },

  // Computed from activities
  totalActivityCost: { type:Number, default:0, set: require('../utils/money').round },


  // Progress/proof photos — SK uploads pictures of the actual PPA
  // so kabataan can see the project is real and track progress
  photos: [{
    url:        { type:String, required:true },  // Cloudinary URL
    caption:    { type:String, default:'' },
    uploadedBy: { type:mongoose.Schema.Types.ObjectId, ref:'User' },
    uploadedAt: { type:Date, default:Date.now },
  }],
  completionReport: { type:String },  // narrative report when completed
  notes:            { type:String },
  // Its own target beneficiaries, when they differ from the program's (team, 2026-12-01)
  beneficiaryGroups:   { type:[String], default:[] },
  beneficiaryCount:    { type:Number, default:null, min:0 },
  targetBeneficiaries: { type:String, default:'', trim:true, maxlength:300 },
}, { timestamps:true })

projectSchema.virtual('remainingBudget').get(function() {
  return this.allocatedBudget - this.totalActivityCost
})

// Who created / last changed each record (stamped from the signed-in user)
projectSchema.plugin(require('../utils/auditFields').auditFields)
// Removed projects go to the Archive (restorable), not erased
projectSchema.plugin(require('../utils/archivable').archivable)
// Every status change is kept (who, when, why)
projectSchema.plugin(require('../utils/statusHistory').statusHistory)

module.exports = mongoose.model('Project', projectSchema)