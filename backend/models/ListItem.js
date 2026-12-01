// models/ListItem.js
// One item of a list the SK keeps in Maintenance (config/lists.js): a sitio, a program category,
// a beneficiary group … Hidden items stay so old records keep their value.
const mongoose = require('mongoose')

const listItemSchema = new mongoose.Schema({
  list:   { type: String, required: true, trim: true, index: true },
  name:   { type: String, required: true, trim: true, maxlength: 80 },
  active: { type: Boolean, default: true },   // false = hidden from the forms
  order:  { type: Number, default: 0 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true })

listItemSchema.index({ list: 1, order: 1 })
// Who created / last changed each item (stamped from the signed-in user)
listItemSchema.plugin(require('../utils/auditFields').auditFields)

module.exports = mongoose.model('ListItem', listItemSchema)
