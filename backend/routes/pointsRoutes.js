const express   = require('express')
const router    = express.Router()
const ctrl      = require('../controllers/pointsController')
const { protect } = require('../middleware/authMiddleware')
const authorize   = require('../middleware/authorize')

// Awarding points: SK Chairperson and SK Secretary only
const SK_AWARD = ['admin','sk_chairperson','sk_secretary']

// Named routes before parameterized ones
router.get('/matrix',      protect, ctrl.getMatrix)                                  // the rules, readable by everyone signed in
router.put('/matrix/recognition', protect, authorize(...SK_AWARD), ctrl.updateRecognition)
router.get('/standings',   protect, authorize(...SK_AWARD), ctrl.getStandings)       // members by recognition level
router.get('/my',          protect, ctrl.getMyPoints)
router.get('/history',     protect, ctrl.getHistory)
router.get('/leaderboard', protect, ctrl.getLeaderboard)
router.post('/award',      protect, authorize(...SK_AWARD), ctrl.awardPoints)
router.post('/bulk-award', protect, authorize(...SK_AWARD), ctrl.bulkAward)

module.exports = router