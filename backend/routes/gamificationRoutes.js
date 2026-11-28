const express = require('express')
const router = express.Router()
const { protect } = require('../middleware/authMiddleware')
const { can } = require('../middleware/authorize') // who may do what: config/permissions.js
const ctrl = require('../controllers/gamificationController')


router.get('/me',               protect, can('avatar.use'), ctrl.getMine)
router.post('/items/:key/get',  protect, can('avatar.use'), ctrl.getItem)
router.put('/look',             protect, can('avatar.use'), ctrl.saveLook)
router.get('/items',            protect, can('rewards.manage'), ctrl.listItems)
router.put('/items/:key',       protect, can('rewards.manage'), ctrl.updateItem)

module.exports = router
