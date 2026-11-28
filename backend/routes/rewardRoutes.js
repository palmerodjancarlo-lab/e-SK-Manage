// routes/rewardRoutes.js
const express = require('express')
const router  = express.Router()
const { protect } = require('../middleware/authMiddleware')
const { can } = require('../middleware/authorize') // who may do what: config/permissions.js
const { getRewards, createReward, updateReward, deleteReward } = require('../controllers/rewardController')

const {
  requestRedemption, myRedemptions, cancelRedemption, listRedemptions, claimRedemption, rejectRedemption,
} = require('../controllers/redemptionController')

// The reward catalog and reward pickups: SK Chairperson and SK Secretary only.

// Redemptions — named paths before /:id
router.get('/redemptions/mine',        protect, can('rewards.redeem'), myRedemptions)
router.put('/redemptions/:id/cancel',  protect, can('rewards.redeem'), cancelRedemption)
router.get('/redemptions',             protect, can('rewards.manage'), listRedemptions)
router.put('/redemptions/:id/claim',   protect, can('rewards.manage'), claimRedemption)
router.put('/redemptions/:id/reject',  protect, can('rewards.manage'), rejectRedemption)
router.post('/:id/redeem',             protect, can('rewards.redeem'), requestRedemption)

router.get('/',      protect, getRewards)                       // everyone can view rewards
router.post('/',     protect, can('rewards.manage'), createReward)
router.put('/:id',   protect, can('rewards.manage'), updateReward)
router.delete('/:id',protect, can('rewards.manage'), deleteReward)

module.exports = router