// routes/committeeRoutes.js
const express = require('express')
const router = express.Router()
const { protect } = require('../middleware/authMiddleware')
const { can } = require('../middleware/authorize') // who may do what: config/permissions.js
const ctrl = require('../controllers/committeeController')


router.get('/',       protect, ctrl.listCommittees) // read by everyone signed in: Our SK Council shows them
router.post('/',      protect, can('committees.manage'), ctrl.createCommittee)
router.put('/:id',    protect, can('committees.manage'), ctrl.updateCommittee)
router.delete('/:id', protect, can('committees.manage'), ctrl.removeCommittee)

module.exports = router
