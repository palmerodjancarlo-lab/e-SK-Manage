// models/Committee.js
// SK committees (Education, Sports, Health, …) and who chairs each one. Used for a PPA's
// Person Responsible and for the SK council chart. The SK Chairperson keeps this list.
const mongoose = require('mongoose')

const committeeSchema = new mongoose.Schema({
  name:      { type: String, required: true, trim: true, maxlength: 80, unique: true },
  head:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, // SK member chairing it, if set
  isActive:  { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true })

// Who created / last changed each record (stamped from the signed-in user)
committeeSchema.plugin(require('../utils/auditFields').auditFields)

module.exports = mongoose.model('Committee', committeeSchema)
