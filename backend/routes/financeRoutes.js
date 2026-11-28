// routes/financeRoutes.js
const express  = require('express')
const router   = express.Router()
const { protect } = require('../middleware/authMiddleware')
const authorize   = require('../middleware/authorize')
const {
  getFunds, recordFund, editFund, voidFund,
  getExpenses, recordExpense, attachExpenseReceipt, approveExpense, rejectExpense, voidExpense, linkExpensePpa,
  getSummary, getLedger,
  getReconcile, fixReconcile,
  verifyFund,
  recordPayment, voidPayment,
} = require('../controllers/financeController')
const {
  getAbyipPrefill, getCbydpPrefill, getAnnualBudgetPrefill,
  listReports, listPublishedUtilization, reopenReport, getReport, saveReport, updateReport, deleteReport,
} = require('../controllers/reportController')

// Who may do what lives in config/permissions.js
const { can } = authorize

// ── Funds (Income) — kabataan NOT included (raw income records are not public)
router.get('/funds',          protect, can('finance.view'),           getFunds)
router.post('/funds',         protect, can('finance.record_receipt'), recordFund)
router.put('/funds/:id',      protect, can('finance.edit_receipt'),   editFund)      // describing details only
router.put('/funds/:id/void', protect, can('finance.void'),           voidFund)
router.put('/funds/:id/verify', protect, can('finance.verify_receipt'), verifyFund) // the other person confirms it was received

// ── Expenses
router.get('/expenses',              protect, can('finance.view'),           getExpenses)
router.post('/expenses',             protect, can('finance.record_expense'), recordExpense)
router.put('/expenses/:id/receipt',  protect, can('finance.record_expense'), attachExpenseReceipt)
router.put('/expenses/:id/approve',  protect, can('finance.approve'),        approveExpense)
router.put('/expenses/:id/reject',   protect, can('finance.approve'),        rejectExpense)
router.put('/expenses/:id/void',     protect, can('finance.void'),           voidExpense)
router.post('/expenses/:id/payments',          protect, can('finance.disburse'), recordPayment) // Disbursement Voucher (F-06)
router.put('/expenses/:id/payments/:pid/void', protect, can('finance.void'),     voidPayment)
router.put('/expenses/:id/ppa',      protect, can('finance.charge'),         linkExpensePpa)

// ── Summary / Ledger
// Summary stays open to kabataan, but getSummary returns a stripped "utilized only" view for them
router.get('/summary', protect, can('transparency.view'), getSummary)
router.get('/ledger',  protect, can('finance.view'), getLedger)
// Saved totals checked against the records; the Chairperson recalculates them (audit F-21)
router.get('/reconcile',  protect, can('finance.view'), getReconcile)
// Registers (Phase 8): obligations, disbursements, donations, budget adjustments
router.get('/registers/:type', protect, can('finance.view'), require('../controllers/registerController').getRegister)
router.post('/reconcile', protect, can('finance.reconcile'), fixReconcile)

// ── Reports (Annual Budget / ABYIP / CBYDP). The Financial report was replaced by the Annual
//    Budget document; reports saved with its type ('accomplishment') stay listed.
// Who prepares which report (assigned by the Chairperson)
const tasks = require('../controllers/reportTaskController')
router.get('/report-tasks',            protect, can('reports.view'),     tasks.listTasks)
router.post('/report-tasks',           protect, can('reports.assign'),   tasks.createTask)
router.put('/report-tasks/:id/done',   protect, can('reports.complete'), tasks.markDone)
router.delete('/report-tasks/:id',     protect, can('reports.assign'),   tasks.cancelTask)

router.get('/reports/abyip/prefill',          protect, can('reports.view'),    getAbyipPrefill)          // must precede /reports/:id
router.get('/reports/cbydp/prefill',          protect, can('reports.view'),    getCbydpPrefill)
router.get('/reports/annual-budget/prefill',  protect, can('reports.view'),    getAnnualBudgetPrefill)
router.get('/reports',                        protect, can('reports.view'),    listReports)
// KK members see the Fund Utilization reports the SK finalized (before '/reports/:id')
router.get('/reports/published/utilization',  protect, can('transparency.view'), listPublishedUtilization)
router.get('/reports/:id',                    protect, can('reports.view'),    getReport)
router.post('/reports',                       protect, can('reports.prepare'), saveReport)
router.post('/reports/:id/reopen',            protect, can('reports.reopen'),  reopenReport)  // locked report → draft, copy kept
router.put('/reports/:id',                    protect, can('reports.prepare'), updateReport)
router.delete('/reports/:id',                 protect, can('reports.archive'), deleteReport)

module.exports = router