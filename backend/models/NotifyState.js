// models/NotifyState.js
// What the reminders (utils/reminders.js) already told each person, so a waiting item goes into the
// notification bell once: again only when it grows (2 IDs to verify → 3) or comes back after it was
// done. scope: 'todo' (an official's To Do) or 'remind' (a member's event reminder).
const mongoose = require('mongoose')

const NotifyStateSchema = new mongoose.Schema({
  user:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  scope: { type: String, enum: ['todo', 'remind'], required: true },
  key:   { type: String, required: true },   // e.g. money:unpaid, minutes:<meetingId>, remind:<meetingId>
  value: { type: Number, default: 1 },       // the count last told (1 for a single item)
}, { timestamps: true })

NotifyStateSchema.index({ user: 1, scope: 1, key: 1 }, { unique: true })
// Old rows clean themselves up; an item still waiting after that is simply told again.
NotifyStateSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 120 * 24 * 3600 })

module.exports = mongoose.model('NotifyState', NotifyStateSchema)
