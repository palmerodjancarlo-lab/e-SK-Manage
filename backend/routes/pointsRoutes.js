const express   = require('express')
const router    = express.Router()
const ctrl      = require('../controllers/pointsController')
const { protect } = require('../middleware/authMiddleware')
const { can } = require('../middleware/authorize') // who may do what: config/permissions.js

// Named routes before parameterized ones
router.get('/matrix',      protect, ctrl.getMatrix)                                  // the rules, readable by everyone signed in
router.put('/matrix/recognition', protect, can('points.award'), ctrl.updateRecognition)
router.get('/standings',   protect, can('points.award'), ctrl.getStandings)       // members by recognition level
router.get('/my',          protect, ctrl.getMyPoints)
router.get('/history',     protect, ctrl.getHistory)
router.get('/leaderboard', protect, ctrl.getLeaderboard)
router.post('/award',      protect, can('points.award'), ctrl.awardPoints)
router.post('/bulk-award', protect, can('points.award'), ctrl.bulkAward)

module.exports = router