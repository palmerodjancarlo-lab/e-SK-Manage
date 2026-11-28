// routes/adminRoutes.js
const express  = require('express')
const router   = express.Router()
const { protect } = require('../middleware/authMiddleware')
const { can } = require('../middleware/authorize') // who may do what: config/permissions.js
const {
  getUsers, getUser, createSKAccount, bulkCreateSK, updateUser,
  toggleActive, resetPassword, deleteUser,
  getStats, getAuditLogs, verifyResidency, getIdDocument,
  appointOfficial, makeKabataan,
} = require('../controllers/adminController')


router.get('/users',              protect, can('users.view'), getUsers)
router.get('/users/:id',          protect, can('users.view'), getUser)
router.post('/create-sk',         protect, can('accounts.manage'), createSKAccount)
router.post('/bulk-create-sk',    protect, can('accounts.manage'), bulkCreateSK)

router.put('/users/:id',          protect, can('accounts.manage'), updateUser)
router.put('/users/:id/toggle',   protect, can('accounts.manage'), toggleActive)
router.put('/users/:id/reset-password', protect, can('accounts.manage'), resetPassword)
router.put('/users/:id/appoint',        protect, can('officials.appoint'), appointOfficial) // KK member → SK official
router.put('/users/:id/make-kabataan', protect, can('officials.appoint'), makeKabataan)    // SK official → KK member (no longer an officer)
router.put('/users/:id/verify',         protect, can('residency.verify'), verifyResidency)
router.get('/users/:id/id-document',    protect, can('residency.verify'), getIdDocument)   // streams the private ID
router.delete('/users/:id',       protect, can('accounts.manage'), deleteUser)
router.get('/stats',              protect, can('users.view'), getStats)
router.get('/logs',               protect, can('audit.view'), getAuditLogs)

module.exports = router