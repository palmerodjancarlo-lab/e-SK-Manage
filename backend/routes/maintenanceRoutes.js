// routes/maintenanceRoutes.js — Administration → Maintenance (SK Chairperson)
const express = require('express')
const router = express.Router()
const ctrl = require('../controllers/maintenanceController')
const { protect } = require('../middleware/authMiddleware')
const { can } = require('../middleware/authorize') // who may do what: config/permissions.js

router.get('/lists',                 protect, can('maintenance.manage'), ctrl.getLists)
router.put('/lists/:key/order',      protect, can('maintenance.manage'), ctrl.reorderItems)
router.post('/lists/:key',           protect, can('maintenance.manage'), ctrl.addItem)
router.put('/lists/:key/:id',        protect, can('maintenance.manage'), ctrl.updateItem)
router.delete('/lists/:key/:id',     protect, can('maintenance.manage'), ctrl.removeItem)
router.get('/committees',            protect, can('maintenance.manage'), ctrl.getCommittees)
router.get('/check',                 protect, can('maintenance.manage'), ctrl.runCheck)
router.post('/recalculate',          protect, can('maintenance.manage'), ctrl.recalculate)

module.exports = router
