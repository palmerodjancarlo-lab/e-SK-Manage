// routes/donationRoutes.js — donations to the SK, cash or in kind (audit F-07)
const express = require('express')
const router = express.Router()
const { protect } = require('../middleware/authMiddleware')
const { can } = require('../middleware/authorize') // who may do what: config/permissions.js
const ctrl = require('../controllers/donationController')

router.get('/',                 protect, can('donations.view'),   ctrl.listDonations)
router.post('/',                protect, can('donations.record'), ctrl.recordDonation)
router.put('/:id/accept',       protect, can('donations.accept'), ctrl.acceptDonation)
router.put('/:id/decline',      protect, can('donations.accept'), ctrl.declineDonation)
router.put('/:id/acknowledge',  protect, can('donations.record'), ctrl.acknowledgeDonation)
router.put('/:id/use',          protect, can('donations.record'), ctrl.updateUse)

module.exports = router
