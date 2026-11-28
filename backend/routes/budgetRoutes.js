// routes/budgetRoutes.js
const express = require('express')
const router  = express.Router()
const { protect } = require('../middleware/authMiddleware')
const authorize   = require('../middleware/authorize')
const { getReference, getAnnual, saveAnnual, getProgramBreakdown, getBudgetOverview, getKabataanBudget, getKabataanView, setKabataanView, reopenAnnual, setCapBase, getMoneyFlow, getMoneyTodo } = require('../controllers/budgetController')

// Who may do what lives in config/permissions.js. PPA budgets are for SK officers; kabataan see
// spending through /finance/summary, /budget/kabataan and /programs/public.
const { can } = authorize

router.get('/reference',    protect, can('budget.view'), getReference)
router.get('/annual',       protect, can('budget.view'), getAnnual)
router.put('/annual/:year', protect, can('budget.prepare'), saveAnnual) // approving also needs budget.approve (checked in the controller)
router.post('/annual/:year/reopen', protect, can('budget.reopen'), reopenAnnual) // approved by mistake → draft, kept in history
router.put('/cap-base',     protect, can('budget.approve'), setCapBase) // what the 25%/15% caps are taken from (audit F-36)
// Adjustments to the approved budget (audit F-13): realignments and supplemental budgets
const adj = require('../controllers/adjustmentController')
router.get('/adjustments',                 protect, can('budget.view'),           adj.listAdjustments)
router.post('/adjustments/check',          protect, can('budget.adjust_request'), adj.previewAdjustment)
router.post('/adjustments',                protect, can('budget.adjust_request'), adj.createAdjustment)
router.post('/adjustments/:id/documents',  protect, can('budget.adjust_request'), adj.addAdjustmentDocument)
router.put('/adjustments/:id/certify',     protect, can('budget.certify_funds'),  adj.certify)
router.put('/adjustments/:id/decision',    protect, can('budget.adjust_decide'),  adj.decide)
router.put('/adjustments/:id/route',       protect, can('budget.adjust_decide'),  adj.setRoute)
router.put('/adjustments/:id/submission',  protect, can('budget.adjust_submit'),  adj.recordSubmission)
router.put('/adjustments/:id/review',      protect, can('budget.adjust_decide'),  adj.recordReview)
router.put('/adjustments/:id/apply',       protect, can('budget.adjust_decide'),  adj.applyAdjustment)
router.put('/adjustments/:id/withdraw',    protect, can('budget.adjust_request'), adj.withdraw)
router.get('/flow',         protect, can('budget.view'), getMoneyFlow)   // allocated → obligated → disbursed (Phase 8)
router.get('/todo',         protect, can('budget.view'), getMoneyTodo)   // what waits for me in the money steps
router.get('/overview',     protect, can('budget.view'), getBudgetOverview)
router.get('/program/:id',  protect, can('budget.view'), getProgramBreakdown)
// Members: the signed budget copy and each program's spending broken down (no fund totals)
router.get('/kabataan',     protect, can('transparency.view'), getKabataanBudget)
// Whether kabataan see each program's budget on their Programs page (the Chairperson decides)
router.get('/kabataan-view', protect, can('budget.view'), getKabataanView)
router.put('/kabataan-view', protect, can('transparency.publish'), setKabataanView)

module.exports = router
