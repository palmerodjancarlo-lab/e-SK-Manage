// utils/cleanupUser.js
// Tidy up after a member account is deleted (self-delete or by the Chairperson):
// free their RSVP and volunteer slots, and drop their points ledger and notifications.
// Audit log entries are kept — they are the accountability record.
const Points       = require('../models/Points')
const Meeting      = require('../models/Meeting')
const Notification = require('../models/Notification')

const cleanupUser = async (userId) => {
  await Promise.all([
    Meeting.updateMany({}, { $pull: { rsvp: { user: userId }, volunteers: { user: userId } } }),
    Points.deleteMany({ user: userId }),
    Notification.deleteMany({ user: userId }),
  ])
}

module.exports = cleanupUser
