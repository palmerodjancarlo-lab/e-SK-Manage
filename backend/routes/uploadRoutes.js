// routes/uploadRoutes.js
const express  = require('express')
const router   = express.Router()
const { protect } = require('../middleware/authMiddleware')
const { can } = require('../middleware/authorize') // who may do what: config/permissions.js
const { upload, uploadIdDoc, uploadLarge, uploadReceipt, scanReceipt, uploadDocument, uploadPhoto, uploadPpaPhoto, uploadId, uploadLandingHero } = require('../controllers/uploadController')


router.post('/receipt',      protect, can('uploads.official'), uploadLarge.single('file'), uploadReceipt)
router.post('/scan-receipt', protect, can('uploads.official'), uploadLarge.single('file'), scanReceipt)
router.post('/document', protect, can('uploads.official'), upload.single('file'), uploadDocument)
router.post('/ppa-photo', protect, can('uploads.official'), uploadLarge.single('file'), uploadPpaPhoto) // PPA progress photos
router.post('/landing-hero', protect, can('settings.manage'), uploadLarge.single('file'), uploadLandingHero) // landing page background
router.post('/photo',    protect, upload.single('file'), uploadPhoto) // any authenticated user
router.post('/id',       protect, uploadIdDoc.single('file'), uploadId) // any valid ID / residency proof — stored privately

module.exports = router