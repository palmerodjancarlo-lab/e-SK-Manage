const express = require('express')
const router = express.Router()
const { protect } = require('../middleware/authMiddleware')
const { can } = require('../middleware/authorize') // who may do what: config/permissions.js
const ctrl = require('../controllers/suggestionController')

// Members' questions about the budget (audit F-29) — before the /:id routes
router.post('/questions',              protect, can('questions.ask'),       ctrl.askQuestion)
router.get('/questions',               protect, can('questions.view'),      ctrl.listQuestions)   // members: their own
router.put('/questions/:id/followup',  protect, can('questions.ask'),       ctrl.followUp)
router.put('/questions/:id',           protect, can('questions.answer'),    ctrl.answerQuestion)
router.post('/',            protect, ctrl.createSuggestion)                          // members and officials
router.get('/mine',         protect, ctrl.mySuggestions)
router.get('/',             protect, can('suggestions.view'), ctrl.listSuggestions)
router.put('/:id/review',   protect, can('suggestions.review'), ctrl.reviewSuggestion) // Chairperson decides

module.exports = router
