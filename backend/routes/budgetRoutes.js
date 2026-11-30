// routes/budgetRoutes.js
const express = require('express')
const router  = express.Router()
const { protect } = require('../middleware/authMiddleware')
const authorize   = require('../middleware/authorize')
const { getReference, getAnnual, saveAnnual, getProgramBreakdown, getBudgetOverview, getKabataanBudget, reopenAnnual, setCapBase, getMoneyFlow, getMoneyTodo } = require('../controllers/budgetController')

// Who may do what lives in config/permissions.js. PPA budgets are for SK officers; kabataan see
// spending through /finance/summary, /budget/kabataan and /programs/public.
const { can } = authorize

router.get('/reference',    protect, can('budget.view'), getReference)
router.get('/annual',       protect, can('budget.view'), getAnnual)
router.put('/annual/:year', protect, can('budget.prepare'), saveAnnual) // approving also needs budget.approve (checked in the controller)
router.post('/annual/:year/reopen', protect, can('budget.reopen'), reopenAnnual) // approved by mistake → draft, kept in history
router.put('/cap-base',     protect, can('budget.approve'), setCapBase) // what the 25%/15% caps are taken from (audit F-36)
router.get('/flow',         protect, can('budget.view'), getMoneyFlow)   // allocated → obligated → disbursed (Phase 8)
router.get('/todo',         protect, can('budget.view'), getMoneyTodo)   // what waits for me in the money steps
router.get('/overview',     protect, can('budget.view'), getBudgetOverview)
router.get('/program/:id',  protect, can('budget.view'), getProgramBreakdown)
// Members: the signed budget copy and each program's spending broken down (no fund totals)
router.get('/kabataan',     protect, can('transparency.view'), getKabataanBudget)
// Whether kabataan see each program's budget on their Programs page (the Chairperson decides)

module.exports = router
