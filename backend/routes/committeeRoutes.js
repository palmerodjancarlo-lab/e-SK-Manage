// routes/committeeRoutes.js
const express = require('express')
const router = express.Router()
const { protect } = require('../middleware/authMiddleware')
const authorize = require('../middleware/authorize')
const ctrl = require('../controllers/committeeController')

const CHAIR = ['admin', 'sk_chairperson']

router.get('/',       protect, ctrl.listCommittees) // read by everyone signed in: Our SK Council shows them
router.post('/',      protect, authorize(...CHAIR), ctrl.createCommittee)
router.put('/:id',    protect, authorize(...CHAIR), ctrl.updateCommittee)
router.delete('/:id', protect, authorize(...CHAIR), ctrl.removeCommittee)

module.exports = router
