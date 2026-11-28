// routes/archiveRoutes.js — removed records: list, restore, delete permanently.
// Who may see each type is checked per type in the controller.
const express = require('express')
const router = express.Router()
const { protect } = require('../middleware/authMiddleware')
const { can } = require('../middleware/authorize') // who may do what: config/permissions.js
const ctrl = require('../controllers/archiveController')


router.get('/summary',              protect, can('archive.view'), ctrl.getSummary)
router.post('/year-end',            protect, can('archive.year_end'), ctrl.yearEnd) // archive a finished year
router.get('/:type',                protect, can('archive.view'), ctrl.listArchived)
router.get('/:type/:id/history',    protect, can('archive.view'), ctrl.getHistory) // what happened to it before
router.post('/:type/:id/restore',   protect, can('archive.view'), ctrl.restoreArchived)
router.delete('/:type/:id',         protect, can('archive.view'), ctrl.purgeArchived)

module.exports = router
