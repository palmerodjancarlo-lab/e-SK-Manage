// routes/settingRoutes.js
const express     = require('express')
const router      = express.Router()
const ctrl        = require('../controllers/settingController')
const { protect } = require('../middleware/authMiddleware')
const { can } = require('../middleware/authorize') // who may do what: config/permissions.js
// Public — the landing page reads the Contact block (no login).
router.get('/public', ctrl.getPublicSettings)
router.get('/landing', ctrl.getLanding)                                                    // public: landing page content

// Head only — chairperson/admin edits the Contact block from the console.
router.put('/', protect, can('settings.manage'), ctrl.updateSettings)

// Head only — the SK Chairperson edits the landing page (Head Console → Landing Page)
router.put('/landing', protect, can('settings.manage'), ctrl.updateLanding)
router.delete('/landing', protect, can('settings.manage'), ctrl.resetLanding)

// Head only — live system health + counts for the Settings monitor panel.
router.get('/system', protect, can('settings.manage'), ctrl.getSystemInfo)

// Head only — every record as one JSON file (Settings → System → Export data); logged
router.get('/export', protect, can('settings.manage'), ctrl.exportData)

module.exports = router