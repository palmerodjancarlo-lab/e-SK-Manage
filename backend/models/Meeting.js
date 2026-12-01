// Meeting.js model
// Includes: QR check-in, attendance, RSVP, comments (open forum), volunteer sign-up

const mongoose = require('mongoose')
const { EVENT_KEYS, DEFAULT_EVENT_CRITERION } = require('../config/awardMatrix')

const CommentSchema = new mongoose.Schema({
  user:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text:      { type: String, required: true, maxlength: 500 },
  createdAt: { type: Date, default: Date.now },
})

const MeetingSchema = new mongoose.Schema({
  title: {
    type:     String,
    required: [true, 'Title is required'],
    trim:     true,
  },
  type: {
    type:    String,
    trim:    true, // from the SK's list (Maintenance → Event types)
    default: 'Meeting',
  },
  date: {
    type:     Date,
    required: [true, 'Date is required'],
  },
  time:        String,
  endTime:     { type: String, default: '' }, // optional, e.g. "11:00 AM" (groupmate review, 2026-11-29)
  venue:       String,
  municipality: String,
  agenda:      String,
  description: String,

  organizer: {
    type:     mongoose.Schema.Types.ObjectId,
    ref:      'User',
    required: true,
  },

  // Which line of the SK's award matrix attending this event counts as. The points
  // follow from it (config/awardMatrix.js); pointsReward is kept in step for display.
  criterion: { type: String, enum: EVENT_KEYS, default: DEFAULT_EVENT_CRITERION },

  // Points awarded for checking in to this event
  pointsReward: {
    type:    Number,
    default: 10,
  },

  // QR check-in
  qrToken:  { type: String, unique: true, sparse: true },
  qrActive: { type: Boolean, default: false },
  qrExpiry: { type: Date },

  // Who scanned QR and checked in
  // SK Members the Secretary or Chairperson asked to take attendance at this event (team, 2026-12-01)
  attendanceTakers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  checkedIn: [{
    user:        { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    checkedInAt: { type: Date, default: Date.now },
    method:      { type: String, enum: ['qr', 'manual'], default: 'qr' }, // manual = marked present by an officer
    markedBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    official:    { type: Boolean, default: false }, // an SK official — attendance only, no points
  }],

  // Manual attendance tracking by SK Officer
  attendance: [{
    user:    { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    present: { type: Boolean, default: false },
  }],

  // RSVP
  rsvp: [{
    user:   { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    status: { type: String, enum: ['going', 'notgoing', 'maybe'], default: 'going' },
  }],

  // Open forum — kabataan users comment after event
  comments: [CommentSchema],

  // Minutes of the meeting, written by the SK Secretary (or Chairperson). Officers only.
  minutes: {
    text:       { type: String, default: '', maxlength: 20000 },
    attendees:  { type: String, default: '', maxlength: 2000 },   // who was present (free text)
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    recordedAt: { type: Date, default: null },
  },

  // ── Volunteer sign-up ──
  // SK officer flags an event as needing volunteers; kabataan can sign up.
  needsVolunteers: { type: Boolean, default: false },
  // For particular sitios only (the ISO evaluators). Empty = the whole barangay.
  sitios: [{ type: String, trim: true }],
  // Male or female members only (from their registration). 'all' = everyone.
  openToSex: { type: String, enum: ['all', 'Male', 'Female'], default: 'all' },
  volunteerRole:   { type: String, default: '' },   // what help is needed (e.g. "Registration & crowd control")
  volunteerSlots:  { type: Number, default: 0 },     // 0 = unlimited
  volunteers: [{
    user:       { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    note:       { type: String, default: '', maxlength: 300 },
    signedUpAt: { type: Date, default: Date.now },
  }],

}, { timestamps: true })

// Who created / last changed each record (stamped from the signed-in user)
MeetingSchema.plugin(require('../utils/auditFields').auditFields)
// Removing moves it to the Archive (restorable); archived records are hidden from ordinary reads
MeetingSchema.plugin(require('../utils/archivable').archivable)

module.exports = mongoose.model('Meeting', MeetingSchema)