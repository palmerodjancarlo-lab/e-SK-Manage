// routes/programRoutes.js
const express  = require('express')
const router   = express.Router()
const { protect } = require('../middleware/authMiddleware')
const { can } = require('../middleware/authorize') // who may do what: config/permissions.js
const {
  getPrograms, getProgram, createProgram, updateProgram, deleteProgram,
  getProjects, createProject, reviewProject, updateProject, deleteProject,
  getActivities, createActivity, reviewActivity, updateActivity, deleteActivity,
  recordAttendance, getAttendance, setActivityTakers, generateActivityQR, deactivateActivityQR,
  addPhoto, deletePhoto, getPublicPrograms,
  addProgressUpdate, reviewStageRequest, getStageSuggestions, getProjectCounts, deleteProgressUpdate, addDocument, deleteDocument,
  saveMilestones, reportMilestone, verifyMilestone,
  reviewDocument, replaceDocument,
} = require('../controllers/programController')


// ── Public PPA (no login) — used by the landing page AND kabataan.
// MUST be declared before '/:id' so 'public' isn't matched as an :id.
// Members only: it carries each program's approved spending (budget figures are not public)
router.get('/public', protect, getPublicPrograms)

// PPAs whose next stage is due — the Chairperson confirms each (before '/:id')
router.get('/stage-suggestions', protect, can('ppa.manage'), getStageSuggestions)
router.get('/project-counts', protect, can('ppa.view'), getProjectCounts)

// ── Programs
router.get('/',      protect, can('ppa.view'), getPrograms)       // officers; kabataan use /public (no budgets)
router.get('/:id',   protect, can('ppa.view'), getProgram)
router.post('/',     protect, can('ppa.manage'), createProgram)
router.put('/:id',   protect, can('ppa.contribute'), updateProgram)   // Chairperson, or the Secretary (details only; checked in the controller)
router.delete('/:id',protect, can('ppa.manage'), deleteProgram)   // Chairperson only (moves it to the Archive)

// ── Progress updates + supporting documents: the Chairperson, or the head of the PPA's
// committee (checked in the controller). Only the Chairperson changes a PPA's stage.
router.post('/:id/updates',                protect, can('ppa.contribute'), addProgressUpdate)
// Physical progress: milestones (plan: Chairperson/Secretary; report: responsible official; verify: Chairperson)
router.put('/:id/milestones',                 protect, can('ppa.contribute'), saveMilestones)
router.post('/:id/milestones/:mid/done',      protect, can('ppa.contribute'), reportMilestone)
router.put('/:id/milestones/:mid/verify',     protect, can('ppa.manage'), verifyMilestone)
// Documents of a project or activity, and reviewing / replacing any document (audit F-14)
router.post('/:type/:id/documents',                    protect, can('ppa.contribute'), addDocument)
router.delete('/:type/:id/documents/:docId',           protect, can('ppa.contribute'), deleteDocument)
router.put('/:type/:id/documents/:docId/verify',       protect, can('ppa.manage'),     reviewDocument)
router.post('/:type/:id/documents/:docId/replace',     protect, can('ppa.contribute'), replaceDocument)
router.put('/:id/stage-request',           protect, can('ppa.manage'), reviewStageRequest) // Chairperson approves an officer's stage change
router.delete('/:id/updates/:updateId',    protect, can('ppa.contribute'), deleteProgressUpdate)
router.post('/:id/documents',              protect, can('ppa.contribute'), addDocument)
router.delete('/:id/documents/:docId',     protect, can('ppa.contribute'), deleteDocument)

// ── Projects under a program
router.get('/:programId/projects',   protect, can('ppa.view'), getProjects)
// The Chairperson or the Secretary adds and edits them (checked in the controller); what the
// Secretary adds waits for the Chairperson's approval (utils/review.js)
router.post('/:programId/projects',  protect, can('ppa.contribute'), createProject)
router.put('/projects/:id/review',   protect, can('ppa.manage'), reviewProject)
router.put('/projects/:id',          protect, can('ppa.contribute'), updateProject)
router.delete('/projects/:id',       protect, can('ppa.contribute'), deleteProject)

// ── Activities under a project
router.get('/projects/:projectId/activities',  protect, can('ppa.view'), getActivities)
router.post('/projects/:projectId/activities', protect, can('ppa.contribute'), createActivity)
router.put('/activities/:id/review',           protect, can('ppa.manage'), reviewActivity)
router.put('/activities/:id',                  protect, can('ppa.contribute'), updateActivity)
router.delete('/activities/:id',               protect, can('ppa.contribute'), deleteActivity)

// ── Attendance (SRS M6 a): every official views it; the SK Chairperson and SK Secretary keep it, or an
// SK Member they assign (checked in the controller). Kabataan check in with the QR (/api/meetings/checkin).
router.get('/activities/:id/attendance',  protect, can('ppa.attendance'), getAttendance)
router.post('/activities/:id/attendance', protect, can('ppa.attendance'), recordAttendance)
router.put('/activities/:id/attendance-takers', protect, can('attendance.manage'), setActivityTakers)
router.post('/activities/:id/generate-qr', protect, can('ppa.attendance'), generateActivityQR)
router.put('/activities/:id/deactivate-qr', protect, can('ppa.attendance'), deactivateActivityQR)

router.post('/:type/:id/photos',            protect, can('ppa.photos'), addPhoto)
router.delete('/:type/:id/photos/:photoId', protect, can('ppa.photos'), deletePhoto)

module.exports = router