// models/Reward.js
// Rewards members can redeem with their points. A starter set is added the first time the
// catalog is opened (controllers/rewardController.js); the SK edits, adds or removes them.

const mongoose = require('mongoose')

const rewardSchema = new mongoose.Schema({
  title:        { type:String, required:[true,'Reward title is required'], trim:true },
  description:  { type:String, trim:true, default:'' },
  pointsRequired:{ type:Number, required:[true,'Points required is needed'], min:1 },
  image:        { type:String, default:'' },   // optional Cloudinary URL
  stock:        { type:Number, default:-1 },    // -1 = unlimited
  isActive:     { type:Boolean, default:true },
  createdBy:    { type:mongoose.Schema.Types.ObjectId, ref:'User', default:null }, // null = starter set
}, { timestamps:true })

// Who created / last changed each record (stamped from the signed-in user)
rewardSchema.plugin(require('../utils/auditFields').auditFields)

module.exports = mongoose.model('Reward', rewardSchema)