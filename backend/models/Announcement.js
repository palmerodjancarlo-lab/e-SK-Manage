const mongoose = require('mongoose')

const AnnouncementSchema = new mongoose.Schema(
  {
    title: {
      type:     String,
      required: [true, 'Announcement title is required'],
      trim:     true,
    },
    content: {
      type:     String,
      required: [true, 'Announcement content is required'],
      trim:     true,
    },
    category: {
      type:    String,
      enum:    ['General', 'Sports', 'Suggestion', 'Events', 'Programs', 'Opportunities', 'Reminder', 'History'],
      default: 'General',
    },
    isPinned: {
      type:    Boolean,
      default: false,
    },
    // Links an auto-generated announcement back to the Meeting/Program it came from,
    // so deleting that source also removes this announcement (cascade).
    sourceType: {
      type:    String,
      enum:    ['manual', 'meeting', 'program'],
      default: 'manual',
    },
    sourceId: {
      type:    mongoose.Schema.Types.ObjectId,
      default: null,
    },
    // Structured details for auto-posted announcements, rendered as a clean
    // labeled layout instead of a text blob. Shape depends on meta.kind:
    //   meeting  → { kind, eventType, date, time, venue, agenda, points, volunteerRole }
    //   program  → { kind, status, startDate }
    meta: {
      type:    mongoose.Schema.Types.Mixed,
      default: {},
    },
    // Members can sign up from the announcement (e.g. the Liga: name, age, sitio from their profile).
    // closesAt: last day to register (PH date, inclusive); limit: 0 = no limit.
    registration: {
      open:     { type: Boolean, default: false },
      closesAt: { type: Date, default: null },
      limit:    { type: Number, default: 0, min: 0, max: 5000 },
    },
    author: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
    },
  },
  { timestamps: true }   // adds createdAt / updatedAt
)

// Who created / last changed each record (stamped from the signed-in user)
AnnouncementSchema.plugin(require('../utils/auditFields').auditFields)
// Removing moves it to the Archive (restorable); archived records are hidden from ordinary reads
AnnouncementSchema.plugin(require('../utils/archivable').archivable)

module.exports = mongoose.model('Announcement', AnnouncementSchema)