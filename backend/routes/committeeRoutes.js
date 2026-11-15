// routes/committeeRoutes.js
const express = require('express')
const router = express.Router()
const { protect } = require('../middleware/authMiddleware')
const authorize = require('../middleware/authorize')
const ctrl = require('../controllers/committeeController')

const SK_ALL = ['admin', 'sk_chairperson', 'sk_secretary', 'sk_treasurer', 'sk_kagawad']
const CHAIR = ['admin', 'sk_chairperson']

router.get('/',       protect, authorize(...SK_ALL), ctrl.listCommittees)
router.post('/',      protect, authorize(...CHAIR), ctrl.createCommittee)
router.put('/:id',    protect, authorize(...CHAIR), ctrl.updateCommittee)
router.delete('/:id', protect, authorize(...CHAIR), ctrl.removeCommittee)

module.exports = router
