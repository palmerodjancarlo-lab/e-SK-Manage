// models/AvatarItem.js — the character avatar parts (Avataaars art) KK members build their avatar from.
// Starts from config/gamification.js; the SK can change a price or take an item out.
const mongoose = require('mongoose')

const avatarItemSchema = new mongoose.Schema({
  key:      { type: String, required: true, unique: true, trim: true },
  kind:     { type: String, enum: ['hair', 'eyes', 'eyebrows', 'mouth', 'top', 'graphic', 'accessory', 'facialHair'], required: true },
  name:     { type: String, required: true, trim: true, maxlength: 40 },
  style:    { type: String, required: true, trim: true },   // look, drawn by the app
  cost:     { type: Number, default: 0, min: 0, max: 1000 }, // points; 0 (and no unlock) = free
  unlock:   { type: String, default: '' },                   // achievement key that gives it free
  isActive: { type: Boolean, default: true },
}, { timestamps: true })

avatarItemSchema.plugin(require('../utils/auditFields').auditFields)

module.exports = mongoose.model('AvatarItem', avatarItemSchema)
