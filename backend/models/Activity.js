// models/Activity.js
// Under a Project. Has a cost and attendance/points tracking.
// This is where kabataan earn points (prorated by attendance)

const mongoose = require('mongoose')
const { EVENT_KEYS, DEFAULT_EVENT_CRITERION, pointsFor, eventCriterion } = require('../config/awardMatrix')

const activitySchema = new mongoose.Schema({
  project:     { type:mongoose.Schema.Types.ObjectId, ref:'Project', required:true },
  program:     { type:mongoose.Schema.Types.ObjectId, ref:'Program', required:true },
  title:       { type:String, required:true, trim:true },
  description: { type:String, trim:true },
  type:        { type:String, trim:true, default:'Other' }, // from the SK's list (Maintenance → Activity types)
  status:      { type:String, enum:['planned','ongoing','completed','cancelled'], default:'planned' },

  // Schedule
  startDate:  { type:Date, required:true },
  endDate:    { type:Date, required:true },
  totalDays:  { type:Number, default:1 },  // computed from startDate to endDate
  venue:      { type:String },

  // Budget
  estimatedCost: { type:Number, default:0, set: require('../utils/money').round },
  actualCost:    { type:Number, default:0, set: require('../utils/money').round },

  // Points — from the SK's award matrix: a member who attended earns the criterion's
  // points once for the activity (config/awardMatrix.js). pointsPerDay is no longer used.
  criterion:     { type:String, enum:EVENT_KEYS, default:DEFAULT_EVENT_CRITERION },
  pointsPerDay:  { type:Number, default:0 },
  totalPoints:   { type:Number, default:0 },  // points for attending = the criterion's value

  // Attendance tracking
  // Each entry: { user, daysAttended, pointsEarned }
  attendance: [{
    user:          { type:mongoose.Schema.Types.ObjectId, ref:'User' },
    daysAttended:  { type:Number, default:0 },
    pointsEarned:  { type:Number, default:0 },   // the criterion's points if they attended, else 0
    recordedAt:    { type:Date, default:Date.now },
    recordedBy:    { type:mongoose.Schema.Types.ObjectId, ref:'User' },
    method:        { type:String, enum:['manual', 'qr'], default:'manual' },
    scanDays:      [{ type:String }],   // the days (YYYY-MM-DD, PH time) the member checked in with the QR
  }],
  // Who keeps the attendance (SRS M6 a): the SK Chairperson and SK Secretary, or an SK Member they assign
  attendanceTakers: [{ type:mongoose.Schema.Types.ObjectId, ref:'User' }],
  // QR check-in, like events: on only on a day of the activity, switched on by whoever keeps the attendance
  qrToken:  { type:String, unique:true, sparse:true, select:false }, // secret: only sent to whoever keeps the attendance
  qrActive: { type:Boolean, default:false },
  qrExpiry: { type:Date, default:null },


  // Progress/proof photos — SK uploads pictures of the actual PPA
  // so kabataan can see the project is real and track progress
  photos: [{
    url:        { type:String, required:true },  // Cloudinary URL
    caption:    { type:String, default:'' },
    uploadedBy: { type:mongoose.Schema.Types.ObjectId, ref:'User' },
    uploadedAt: { type:Date, default:Date.now },
  }],
  // Supporting documents (audit F-14): utils/documentSchema.js
  documents: [require('../utils/documentSchema').documentSchema],
  createdBy: { type:mongoose.Schema.Types.ObjectId, ref:'User', required:true },
  // Added by the SK Secretary: waits for the SK Chairperson's approval (utils/review.js)
  review: { type: require('../utils/review').reviewSchema, default: () => ({ state: 'approved' }) },
  notes:     { type:String },
}, { timestamps:true })

// Auto-compute totalDays and totalPoints before save.
// (Mongoose 9 no longer passes next() to middleware — a next-style hook makes every save throw.)
activitySchema.pre('save', function() {
  if (this.startDate && this.endDate) {
    const diff = (this.endDate - this.startDate) / (1000 * 60 * 60 * 24)
    this.totalDays = Math.max(1, Math.round(diff) + 1)
  }
  this.totalPoints = pointsFor(eventCriterion(this.criterion))
})

// Who created / last changed each record (stamped from the signed-in user)
activitySchema.plugin(require('../utils/auditFields').auditFields)
// Removed activities go to the Archive (restorable), not erased
activitySchema.plugin(require('../utils/archivable').archivable)
// Every status change is kept (who, when, why)
activitySchema.plugin(require('../utils/statusHistory').statusHistory)

module.exports = mongoose.model('Activity', activitySchema)