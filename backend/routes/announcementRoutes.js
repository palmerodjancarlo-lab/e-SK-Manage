const express   = require('express')
const router    = express.Router()
const ctrl      = require('../controllers/announcementController')
const { protect }   = require('../middleware/authMiddleware')
const { can } = require('../middleware/authorize') // who may do what: config/permissions.js
// Who can manage announcements: Chairperson + Secretary (per SK duties)
// Admin included for oversight
const MANAGE = ['admin', 'sk_chairperson', 'sk_secretary']


router.get('/',          protect, ctrl.getAnnouncements)
router.get('/with-registrations', protect, can('registrations.view'), ctrl.listWithRegistrations) // before '/:id'
router.get('/:id',       protect, ctrl.getAnnouncement)
// KK members sign up from an announcement (e.g. the Liga), and can cancel while it is open
router.post('/:id/register',   protect, can('registrations.join'), ctrl.register)
router.delete('/:id/register', protect, can('registrations.join'), ctrl.unregister)
router.get('/:id/registrations', protect, can('registrations.view'), ctrl.getRegistrations)
router.post('/',         protect, can('announcements.post'), ctrl.createAnnouncement)
router.put('/:id',       protect, can('announcements.post'), ctrl.updateAnnouncement)
router.delete('/:id',    protect, can('announcements.post'), ctrl.deleteAnnouncement)
router.put('/:id/pin',   protect, can('announcements.pin'), ctrl.togglePin)

module.exports = router