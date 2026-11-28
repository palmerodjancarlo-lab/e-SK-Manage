const express = require('express')
const router = express.Router()
const { protect } = require('../middleware/authMiddleware')
const { can } = require('../middleware/authorize') // who may do what: config/permissions.js
const ctrl = require('../controllers/councilController')


router.get('/terms',                  protect, ctrl.listTerms)                         // everyone signed in
router.post('/terms',                 protect, can('terms.manage'), ctrl.createTerm)
router.post('/terms/current',         protect, can('terms.manage'), ctrl.saveCurrentCouncil)
// Handover: record the incoming council, then the turnover makes it the council in office
// (registered before /terms/:id so "incoming" is not read as an id)
router.put('/terms/incoming',         protect, can('terms.manage'), ctrl.saveIncoming)
router.post('/terms/:id/turnover',    protect, can('terms.manage'), ctrl.turnover)
router.put('/terms/:id',              protect, can('terms.manage'), ctrl.updateTerm)
router.delete('/terms/:id',           protect, can('terms.manage'), ctrl.deleteTerm)
router.put('/officials/:id/term',     protect, can('terms.manage'), ctrl.setOfficialTerm)

module.exports = router
