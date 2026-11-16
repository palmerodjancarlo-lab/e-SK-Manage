// routes/archiveRoutes.js — removed records: list, restore, delete permanently.
// Who may see each type is checked per type in the controller.
const express = require('express')
const router = express.Router()
const { protect } = require('../middleware/authMiddleware')
const authorize = require('../middleware/authorize')
const ctrl = require('../controllers/archiveController')

const SK = ['admin', 'sk_chairperson', 'sk_secretary', 'sk_treasurer', 'sk_kagawad']

router.get('/summary',              protect, authorize(...SK), ctrl.getSummary)
router.get('/:type',                protect, authorize(...SK), ctrl.listArchived)
router.post('/:type/:id/restore',   protect, authorize(...SK), ctrl.restoreArchived)
router.delete('/:type/:id',         protect, authorize(...SK), ctrl.purgeArchived)

module.exports = router
