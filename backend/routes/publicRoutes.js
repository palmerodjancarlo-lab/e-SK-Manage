// routes/publicRoutes.js — public, no authentication (landing page data)
const express = require('express')
const router  = express.Router()
const { getPublicOverview } = require('../controllers/publicController')

router.get('/overview', getPublicOverview)
// the SK's lists (sitios, categories, types): registration needs the sitios before sign-in
router.get('/lists', require('../controllers/maintenanceController').getPublicLists)

module.exports = router