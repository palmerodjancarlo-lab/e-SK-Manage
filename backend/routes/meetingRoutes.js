const express     = require('express')
const router      = express.Router()
const ctrl        = require('../controllers/meetingController')
const { protect }   = require('../middleware/authMiddleware')
const { can } = require('../middleware/authorize') // who may do what: config/permissions.js
// Who runs events: Chairperson, Secretary and SK Members (Kagawad) — not the Treasurer.

// IMPORTANT: /checkin must be declared BEFORE /:id routes
// otherwise Express might try to match 'checkin' as an :id param
router.post('/checkin',           protect, ctrl.checkIn)
router.get('/attendance-summary', protect, can('attendance.view'), ctrl.getAttendanceSummary) // every SK official views (SRS M6 a)
router.get('/participation/:userId', protect, can('attendance.view'), ctrl.getParticipation) // one member's whole participation

router.get('/',                   protect, ctrl.getMeetings)
router.post('/',                  protect, can('events.manage'), ctrl.createMeeting)

router.get('/:id',                protect, ctrl.getMeeting)
router.put('/:id',                protect, can('events.manage'), ctrl.updateMeeting)
router.delete('/:id',             protect, can('events.manage'), ctrl.deleteMeeting)
router.put('/:id/minutes',        protect, can('minutes.manage'), ctrl.saveMinutes) // Secretary records minutes
router.put('/:id/rsvp',           protect, ctrl.rsvpMeeting)
router.put('/:id/volunteer',      protect, ctrl.volunteerMeeting)
router.put('/:id/attendance',     protect, ctrl.keepsAttendance, ctrl.updateAttendance)
router.put('/:id/attendance-takers', protect, can('attendance.manage'), ctrl.setAttendanceTakers) // the Secretary asks an SK Member to take it
router.post('/:id/generate-qr',   protect, can('events.manage'), ctrl.generateQR)
router.put('/:id/deactivate-qr',  protect, can('events.manage'), ctrl.deactivateQR)
router.post('/:id/mark-present-many', protect, ctrl.keepsAttendance, ctrl.markPresentMany) // several from the member list
router.post('/:id/mark-present',  protect, ctrl.keepsAttendance, ctrl.markPresent)       // member without a phone
router.delete('/:id/checkins/:userId', protect, ctrl.keepsAttendance, ctrl.removeCheckIn)
router.get('/:id/attendance-sheet', protect, ctrl.keepsAttendance, ctrl.getAttendanceSheet) // download / print (audit-logged)
router.get('/:id/checkins',       protect, can('events.manage'), ctrl.getCheckIns) // live list while the QR is on
router.get('/:id/volunteers',     protect, can('events.manage'), ctrl.getVolunteers)
router.post('/:id/comments',      protect, ctrl.addComment)
router.delete('/:id/comments/:commentId', protect, ctrl.deleteComment)

module.exports = router