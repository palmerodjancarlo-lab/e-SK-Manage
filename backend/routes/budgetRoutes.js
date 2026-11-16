// routes/budgetRoutes.js
const express = require('express')
const router  = express.Router()
const { protect } = require('../middleware/authMiddleware')
const authorize   = require('../middleware/authorize')
const { getReference, getAnnual, saveAnnual, getProgramBreakdown, getBudgetOverview, getKabataanBudget } = require('../controllers/budgetController')

// PPA budgets are for SK officers; kabataan see spending through /finance/summary and /programs/public
const SK_ALL = ['admin','sk_chairperson','sk_secretary','sk_treasurer','sk_kagawad']
// The Annual Budget is prepared by the Treasurer and approved by the Chairperson
const BUDGET_EDIT = ['admin','sk_chairperson','sk_treasurer']

router.get('/reference',    protect, authorize(...SK_ALL), getReference)
router.get('/annual',       protect, authorize(...SK_ALL), getAnnual)
router.put('/annual/:year', protect, authorize(...BUDGET_EDIT), saveAnnual)
router.get('/overview',     protect, authorize(...SK_ALL), getBudgetOverview)
router.get('/program/:id',  protect, authorize(...SK_ALL), getProgramBreakdown)
// Members: the signed budget copy and each program's spending broken down (no fund totals)
router.get('/kabataan',     protect, getKabataanBudget)

module.exports = router
