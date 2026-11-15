// models/Points.js
// Source of truth for all points transactions
// Points can come from: meeting QR check-in OR activity attendance

const mongoose = require('mongoose')

const pointsSchema = new mongoose.Schema({
  user:         { type:mongoose.Schema.Types.ObjectId, ref:'User', required:true },
  meeting:      { type:mongoose.Schema.Types.ObjectId, ref:'Meeting' },   // if from QR check-in
  activity:     { type:mongoose.Schema.Types.ObjectId, ref:'Activity' },  // if from activity attendance
  pointsEarned: { type:Number, required:true, min:1 },
  // Which line of the SK's award matrix this entry is (config/awardMatrix.js). Empty on
  // entries recorded before the matrix.
  criterion:    { type:String, default:'' },
  // 'held' = earned by a member whose residency isn't verified yet. It isn't part of the
  // total until verification turns it into 'earned' (utils/heldPoints.js).
  // 'redeemed' only exists on entries from the old redeem-for-items flow; it is no longer written.
  type:         { type:String, enum:['earned','awarded','redeemed','held'], default:'earned' },
  reason:       { type:String },
  checkedInAt:  { type:Date, default:Date.now },
}, { timestamps:true })

// Who created / last changed each record (stamped from the signed-in user)
pointsSchema.plugin(require('../utils/auditFields').auditFields)

module.exports = mongoose.model('Points', pointsSchema)