// models/Registration.js — a KK member's sign-up from an announcement (e.g. the Liga: name, age,
// sitio). Name, age and sitio are copied from the member's profile when they register, so the list
// the SK Secretary prints stays as it was on that day. Points given from the list are noted here,
// so the same list can't give points twice.
const mongoose = require('mongoose')

const registrationSchema = new mongoose.Schema({
  announcement: { type: mongoose.Schema.Types.ObjectId, ref: 'Announcement', required: true, index: true },
  user:         { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name:         { type: String, trim: true, default: '' },
  age:          { type: Number, default: null },
  sitio:        { type: String, trim: true, default: '' },
  pointsAwardedAt: { type: Date, default: null },
  pointsCriterion: { type: String, default: '' },
}, { timestamps: true })

// One sign-up per member per announcement
registrationSchema.index({ announcement: 1, user: 1 }, { unique: true })

// who created / who last changed (the panel's audit fields on every table)
registrationSchema.plugin(require('../utils/auditFields').auditFields)

module.exports = mongoose.model('Registration', registrationSchema)
