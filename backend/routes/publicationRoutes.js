// routes/publicationRoutes.js — quarterly statements for KK members (audit F-11, F-27)
const express = require('express')
const router = express.Router()
const { protect } = require('../middleware/authMiddleware')
const { can } = require('../middleware/authorize') // who may do what: config/permissions.js
const ctrl = require('../controllers/publicationController')

router.get('/',               protect, can('transparency.view'),    ctrl.listPublications)   // members: published only
router.post('/',              protect, can('transparency.prepare'), ctrl.preparePublication)
router.put('/:id/refresh',    protect, can('transparency.prepare'), ctrl.refreshPublication)
router.put('/:id/review',     protect, can('transparency.prepare'), ctrl.reviewPublication)  // not by whoever prepared it
router.put('/:id/withdraw',   protect, can('transparency.prepare'), ctrl.withdrawPublication)
router.put('/:id/certify',    protect, can('transparency.publish'), ctrl.certifyPublication)
router.put('/:id/publish',    protect, can('transparency.publish'), ctrl.publishPublication)

module.exports = router
