// controllers/programController.js
// Manages Programs (umbrella), Projects (under program), Activities (under project)
// Budget rolls up: Activity actualCost → Project totalActivityCost → Program totalProjectCost

const Program = require('../models/Program')
const serverError = require('../utils/serverError')
const Project = require('../models/Project')
const Activity = require('../models/Activity')
const Points = require('../models/Points')
const User = require('../models/User')
const { archiveDoc } = require('../utils/archivable')
const Setting = require('../models/Setting')
const AuditLog = require('../models/AuditLog')
const { pointsEligibility } = require('../config/pointsPolicy')
const { eventCriterion, criterionOf } = require('../config/awardMatrix')
const Announcement = require('../models/Announcement')
const Expense = require('../models/Expense')
const {
  STAGE_KEYS, normalizeStage, PUBLIC_STAGES, BENEFICIARY_GROUPS, appropriationOf, num,
} = require('../config/budget')
const { checkProgramBudget, peso, round } = require('../utils/budgetLedger')
const Committee = require('../models/Committee')

// The Chairperson manages every PPA. The head of the committee named as the PPA's
// person responsible may also post progress notes and attach documents to it.
const HEAD_ROLES = ['admin', 'sk_chairperson']
const isChair = (user) => HEAD_ROLES.includes(user?.role)
const leadsCommittee = async (program, user) => {
  if (!program.personResponsible || !user?._id) return false
  return !!(await Committee.exists({ name: program.personResponsible, head: user._id, isActive: true }))
}
const NOT_YOURS = 'Only the SK Chairperson or the head of this PPA’s committee can do this.'

// Helper: recalculate project cost from its activities
const syncProjectCost = async (projectId) => {
  const activities = await Activity.find({ project: projectId })
  const total = activities.reduce((sum, a) => sum + (a.actualCost || a.estimatedCost || 0), 0)
  await Project.findByIdAndUpdate(projectId, { totalActivityCost: total })
  return total
}

// Helper: recalculate program cost from its projects
const syncProgramCost = async (programId) => {
  const projects = await Project.find({ program: programId })
  const total = projects.reduce((sum, p) => sum + (p.totalActivityCost || 0), 0)
  await Program.findByIdAndUpdate(programId, { totalProjectCost: total })
  return total
}

// ── PROGRAMS ──────────────────────────────────────────────────────────────────

const pick = require('../utils/pick')
const PROJECT_EDITABLE = ['title', 'description', 'status', 'startDate', 'endDate', 'adjustedEndDate',
  'coordinator', 'allocatedBudget', 'completionReport', 'notes']
const ACTIVITY_EDITABLE = ['title', 'description', 'type', 'status', 'startDate', 'endDate', 'venue',
  'estimatedCost', 'actualCost', 'criterion', 'notes']

// Programs the SK has published to kabataan (missing flag = published, for older records)
const VISIBLE = { showToKabataan: { $ne: false } }

// GET /api/programs
const getPrograms = async (req, res) => {
  try {
    const programs = await Program.find(req.user?.role === 'kabataan' ? VISIBLE : {})
      .populate('organizer', 'firstName lastName position')
      .populate('progressUpdates.postedBy', 'firstName lastName role')
      .populate('documents.uploadedBy', 'firstName lastName role')
      .populate('createdBy updatedBy', 'firstName lastName') // who created / last changed it
      .sort({ createdAt: -1 })
      .lean()
    programs.forEach((p) => { p.status = normalizeStage(p.status) })
    res.json({ programs })
  } catch (error) {
    serverError(res, error)
  }
}

// GET /api/programs/:id
const getProgram = async (req, res) => {
  try {
    const program = await Program.findById(req.params.id)
      .populate('organizer', 'firstName lastName position')
    if (!program || (req.user?.role === 'kabataan' && program.showToKabataan === false)) {
      return res.status(404).json({ message: 'Program not found' })
    }

    const projects = await Project.find({ program: program._id })
      .populate('coordinator', 'firstName lastName')

    res.json({ program, projects })
  } catch (error) {
    serverError(res, error)
  }
}

// Clean a program form into stored fields (unknown fields are ignored)
const TEXT = ['title', 'description', 'area', 'referenceCode', 'centerOfParticipation', 'objective',
  'performanceIndicator', 'expectedResults', 'dateOfImplementation', 'personResponsible', 'targetBeneficiaries', 'notes']
const CATEGORIES = ['Youth Development', 'Health', 'Livelihood', 'Education', 'Environment', 'Sports', 'Peace and Order', 'Other']
const readProgram = (b = {}) => {
  const out = {}
  for (const k of TEXT) if (typeof b[k] === 'string') out[k] = b[k].trim().slice(0, k === 'title' ? 160 : 1000)
  if (CATEGORIES.includes(b.category)) out.category = b.category
  for (const k of ['startDate', 'endDate']) if (b[k] !== undefined) out[k] = b[k] ? new Date(b[k]) : null
  if (b.showToKabataan !== undefined) out.showToKabataan = b.showToKabataan !== false
  if (b.openAge !== undefined) out.openAge = !!b.openAge
  if (b.fiscalYear !== undefined) { const y = Number(b.fiscalYear); out.fiscalYear = Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : null }
  if (Array.isArray(b.beneficiaryGroups)) out.beneficiaryGroups = [...new Set(b.beneficiaryGroups.filter((g) => BENEFICIARY_GROUPS.includes(g)))]
  if (b.beneficiaryCount !== undefined) {
    const n = Number(b.beneficiaryCount)
    out.beneficiaryCount = b.beneficiaryCount === '' || b.beneficiaryCount === null || !Number.isFinite(n) ? null : Math.max(0, Math.round(n))
  }
  if (b.targets && typeof b.targets === 'object') {
    out.targets = Object.fromEntries(['fy1', 'fy2', 'fy3'].map((k) => [k, typeof b.targets[k] === 'string' ? b.targets[k].trim().slice(0, 300) : '']))
  }
  if (b.budget && typeof b.budget === 'object') {
    out.budget = { mooe: num(b.budget.mooe), personnelServices: num(b.budget.personnelServices), capitalOutlay: num(b.budget.capitalOutlay) }
  }
  return out
}
const invalid = (v) => v.startDate && v.endDate && v.endDate < v.startDate ? 'The end date is before the start date.' : null

// Announce a program to everyone once kabataan can see it (it is under way and published)
const announceIfPublic = async (program, userId) => {
  if (!PUBLIC_STAGES.includes(program.status) || program.showToKabataan === false) return
  try {
    if (await Announcement.exists({ sourceType: 'program', sourceId: program._id })) return
    await Announcement.create({
      title: `New Program: ${program.title}`,
      content: program.description || 'The SK has started a new program. See the details below.',
      category: 'Programs', sourceType: 'program', sourceId: program._id,
      meta: { kind: 'program', status: program.status, startDate: program.startDate || null },
      author: userId, isPinned: false,
    })
  } catch (annErr) {
    console.log('Program auto-announcement (non-critical):', annErr.message)
  }
}

// Rules for moving a program to a stage. Returns an error message or null.
//   ongoing    — needs a supporting document (the panel: it stays a plan until the papers are complete)
//   liquidated — no expense of the program may still be waiting for approval
const stageError = async (program, to) => {
  if (!STAGE_KEYS.includes(to)) return 'Choose a valid stage.'
  // Any move out of Proposed (except cancelling it) needs the papers, so it can't skip straight
  // to Implemented or Liquidated without them either.
  if (to !== 'proposed' && to !== 'cancelled' && normalizeStage(program.status) === 'proposed' && !(program.documents || []).length) {
    const label = { ongoing: 'Ongoing', implemented: 'Implemented', liquidated: 'Liquidated' }[to] || to
    return `Attach the supporting document (approved proposal, SK resolution or Annual Budget) in Files before marking it ${label}.`
  }
  if (to === 'liquidated') {
    const pending = await Expense.countDocuments({ program: program._id, status: 'pending', isVoided: false })
    if (pending) return `${pending} expense${pending === 1 ? ' is' : 's are'} still waiting for approval — approve or reject ${pending === 1 ? 'it' : 'them'} before marking the program Liquidated.`
  }
  return null
}

// POST /api/programs
const createProgram = async (req, res) => {
  try {
    const v = readProgram(req.body)
    if (!v.title) return res.status(400).json({ message: 'Program title is required.' })
    if (invalid(v)) return res.status(400).json({ message: invalid(v) })
    v.status = 'proposed' // every PPA starts as a proposal
    const err = await checkProgramBudget({ next: v })
    if (err) return res.status(400).json({ message: err })

    const program = await Program.create({
      ...v, totalBudget: appropriationOf(v).total, organizer: req.user._id, updatedBy: req.user._id,
    })
    await AuditLog.create({ user: req.user._id, action: 'CREATE_PROGRAM', details: `Created Program: ${program.title} (FY ${program.fiscalYear || '—'}, ${peso(program.totalBudget)})` })
    res.status(201).json({ message: 'Program created.', program })
  } catch (error) {
    serverError(res, error)
  }
}

// PUT /api/programs/:id
const updateProgram = async (req, res) => {
  try {
    const program = await Program.findById(req.params.id)
    if (!program) return res.status(404).json({ message: 'Program not found' })
    const v = readProgram(req.body)
    if (v.title === '') return res.status(400).json({ message: 'Program title is required.' })
    const next = { ...program.toObject(), ...v, status: normalizeStage(program.status) }
    if (invalid(next)) return res.status(400).json({ message: invalid(next) })

    // A stage change through the form follows the same rules as a progress update
    const to = typeof req.body.status === 'string' ? normalizeStage(req.body.status) : null
    if (to && to !== next.status) {
      const sErr = await stageError(program, to)
      if (sErr) return res.status(400).json({ message: sErr })
      next.status = to
    }

    if (v.budget || v.fiscalYear !== undefined || to) {
      const err = await checkProgramBudget({ next, programId: program._id })
      if (err) return res.status(400).json({ message: err })
      // …and not below what its projects already have allocated
      const allocated = round((await Project.find({ program: program._id }).select('allocatedBudget').lean()).reduce((s, p) => s + (p.allocatedBudget || 0), 0))
      if (allocated > appropriationOf(next).total) {
        return res.status(400).json({ message: `Its projects already have ${peso(allocated)} allocated — the program's appropriation can't be lower than that.` })
      }
    }

    const before = { title: program.title, total: program.totalBudget, status: program.status }
    Object.assign(program, v, { status: next.status, totalBudget: appropriationOf(next).total || program.totalBudget, updatedBy: req.user._id })
    await program.save()
    await announceIfPublic(program, req.user._id)

    // Keep the linked announcement's headline in sync
    await Announcement.updateMany({ sourceType: 'program', sourceId: program._id }, { title: `New Program: ${program.title}`, 'meta.status': program.status }).catch(() => {})

    const changes = [
      before.title !== program.title && `title "${before.title}" → "${program.title}"`,
      before.total !== program.totalBudget && `appropriation ${peso(before.total)} → ${peso(program.totalBudget)}`,
      before.status !== program.status && `stage ${before.status} → ${program.status}`,
    ].filter(Boolean)
    await AuditLog.create({ user: req.user._id, action: 'UPDATE_PROGRAM', details: `Updated Program: ${program.title}${changes.length ? ` — ${changes.join('; ')}` : ''}` })
    res.json({ message: 'Program updated.', program })
  } catch (error) {
    serverError(res, error)
  }
}

// DELETE /api/programs/:id — moves the program to the Archive (with its linked announcements).
// Its projects, activities and expenses stay linked, so restoring brings everything back.
// Permanent deletion happens only from the Archive (archiveController).
const deleteProgram = async (req, res) => {
  try {
    const program = await Program.findById(req.params.id)
    if (!program) return res.status(404).json({ message: 'Program not found' })
    await archiveDoc(program, req.user, typeof req.body?.reason === 'string' ? req.body.reason : '')
    await Announcement.updateMany({ sourceType: 'program', sourceId: String(program._id) }, { $set: { archivedAt: new Date(), archivedBy: req.user._id } }).catch(() => {})
    await AuditLog.create({ user: req.user._id, action: 'ARCHIVE_PROGRAM', details: `Moved program to the Archive: ${program.title}` })
    res.json({ message: 'Program moved to the Archive. You can restore it from there.' })
  } catch (error) {
    serverError(res, error)
  }
}

// ── PROJECTS ──────────────────────────────────────────────────────────────────

// The projects of a program may not be allocated more than the program's appropriation
const allocationError = async (program, alloc, exceptProjectId = null) => {
  const q = { program: program._id }
  if (exceptProjectId) q._id = { $ne: exceptProjectId }
  const others = round((await Project.find(q).select('allocatedBudget').lean()).reduce((s, p) => s + (p.allocatedBudget || 0), 0))
  const total = appropriationOf(program).total || program.totalBudget || 0
  if (round(others + alloc) > total) {
    return `“${program.title}” has ${peso(total)} appropriated and ${peso(others)} already allocated to other projects — only ${peso(Math.max(0, total - others))} is left to allocate.`
  }
  return null
}

// The activities of a project may not cost more than the project's allocated budget
const estimateError = async (project, cost, exceptActivityId = null) => {
  const q = { project: project._id }
  if (exceptActivityId) q._id = { $ne: exceptActivityId }
  const others = round((await Activity.find(q).select('estimatedCost').lean()).reduce((s, a) => s + (a.estimatedCost || 0), 0))
  if (round(others + cost) > (project.allocatedBudget || 0)) {
    return `“${project.title}” has ${peso(project.allocatedBudget || 0)} allocated and its other activities are estimated at ${peso(others)} — only ${peso(Math.max(0, (project.allocatedBudget || 0) - others))} is left for this one.`
  }
  return null
}


// GET /api/programs/:programId/projects
const getProjects = async (req, res) => {
  try {
    const projects = await Project.find({ program: req.params.programId })
      .populate('coordinator', 'firstName lastName')
      .populate('createdBy', 'firstName lastName')
      .sort({ createdAt: -1 })
    res.json({ projects })
  } catch (error) {
    serverError(res, error)
  }
}

// POST /api/programs/:programId/projects
const createProject = async (req, res) => {
  try {
    const { title, description, status, startDate, endDate, coordinator, allocatedBudget, notes } = req.body
    if (!title) return res.status(400).json({ message: 'Project title is required.' })

    const program = await Program.findById(req.params.programId)
    if (!program) return res.status(404).json({ message: 'Program not found' })
    const alloc = num(allocatedBudget)
    const aErr = await allocationError(program, alloc)
    if (aErr) return res.status(400).json({ message: aErr })

    const project = await Project.create({
      program: program._id, title, description, status,
      startDate, endDate, coordinator, allocatedBudget: alloc,
      createdBy: req.user._id, notes,
    })

    await AuditLog.create({ user: req.user._id, action: 'CREATE_PROJECT', details: `Created Project: ${title} under Program: ${program.title}` })
    res.status(201).json({ message: 'Project created.', project })
  } catch (error) {
    serverError(res, error)
  }
}

// PUT /api/projects/:id
const updateProject = async (req, res) => {
  try {
    const changes = pick(req.body, PROJECT_EDITABLE)
    const current = await Project.findById(req.params.id)
    if (!current) return res.status(404).json({ message: 'Project not found' })
    if (changes.allocatedBudget !== undefined) {
      changes.allocatedBudget = num(changes.allocatedBudget)
      const program = await Program.findById(current.program)
      const aErr = program && await allocationError(program, changes.allocatedBudget, current._id)
      if (aErr) return res.status(400).json({ message: aErr })
      const estimated = round((await Activity.find({ project: current._id }).select('estimatedCost').lean()).reduce((s, a) => s + (a.estimatedCost || 0), 0))
      if (estimated > changes.allocatedBudget) return res.status(400).json({ message: `Its activities already add up to ${peso(estimated)} — the allocated budget can't be lower than that.` })
    }
    const project = await Project.findByIdAndUpdate(req.params.id, changes, { new: true, runValidators: true })

    await syncProgramCost(project.program)

    await AuditLog.create({ user: req.user._id, action: 'UPDATE_PROJECT', details: `Updated Project: ${project.title}` })
    res.json({ message: 'Project updated.', project })
  } catch (error) {
    serverError(res, error)
  }
}

// DELETE /api/projects/:id
const deleteProject = async (req, res) => {
  try {
    const project = await Project.findByIdAndDelete(req.params.id)
    if (!project) return res.status(404).json({ message: 'Project not found' })
    await Activity.deleteMany({ project: project._id })
    await syncProgramCost(project.program)
    await AuditLog.create({ user: req.user._id, action: 'DELETE_PROJECT', details: `Deleted Project: ${project.title}` })
    res.json({ message: 'Project deleted.' })
  } catch (error) {
    serverError(res, error)
  }
}

// ── ACTIVITIES ────────────────────────────────────────────────────────────────

// GET /api/projects/:projectId/activities
const getActivities = async (req, res) => {
  try {
    const activities = await Activity.find({ project: req.params.projectId })
      .populate('createdBy', 'firstName lastName')
      .sort({ startDate: 1 })
    res.json({ activities })
  } catch (error) {
    serverError(res, error)
  }
}

// POST /api/projects/:projectId/activities
const createActivity = async (req, res) => {
  try {
    const { title, description, type, startDate, endDate, venue, estimatedCost, notes } = req.body
    if (!title || !startDate || !endDate) return res.status(400).json({ message: 'Title, start date, and end date are required.' })

    const project = await Project.findById(req.params.projectId).populate('program')
    if (!project) return res.status(404).json({ message: 'Project not found' })
    const eErr = await estimateError(project, num(estimatedCost))
    if (eErr) return res.status(400).json({ message: eErr })

    const activity = await Activity.create({
      project: project._id,
      program: project.program._id,
      title, description, type, startDate, endDate,
      venue, estimatedCost: num(estimatedCost),
      criterion: eventCriterion(req.body.criterion),
      createdBy: req.user._id, notes,
    })

    await syncProjectCost(project._id)
    await syncProgramCost(project.program._id)

    await AuditLog.create({ user: req.user._id, action: 'CREATE_ACTIVITY', details: `Created Activity: ${title} under Project: ${project.title}` })
    res.status(201).json({ message: 'Activity created.', activity })
  } catch (error) {
    serverError(res, error)
  }
}

// DELETE /api/programs/activities/:id  (points already earned stay in members' history)
const deleteActivity = async (req, res) => {
  try {
    const activity = await Activity.findByIdAndDelete(req.params.id)
    if (!activity) return res.status(404).json({ message: 'Activity not found' })
    await syncProjectCost(activity.project)
    const project = await Project.findById(activity.project)
    if (project) await syncProgramCost(project.program)
    await AuditLog.create({ user: req.user._id, action: 'DELETE_ACTIVITY', details: `Deleted Activity: ${activity.title}` })
    res.json({ message: 'Activity deleted.' })
  } catch (error) {
    serverError(res, error)
  }
}

// PUT /api/activities/:id
const updateActivity = async (req, res) => {
  try {
    // findById + save so the pre-save hook recomputes totalDays / totalPoints
    const activity = await Activity.findById(req.params.id)
    if (activity) {
      const changes = pick(req.body, ACTIVITY_EDITABLE)
      if (changes.criterion !== undefined) changes.criterion = eventCriterion(changes.criterion)
      if (changes.estimatedCost !== undefined) {
        changes.estimatedCost = num(changes.estimatedCost)
        const project = await Project.findById(activity.project)
        const eErr = project && await estimateError(project, changes.estimatedCost, activity._id)
        if (eErr) return res.status(400).json({ message: eErr })
      }
      Object.assign(activity, changes)
      await activity.save()
    }
    if (!activity) return res.status(404).json({ message: 'Activity not found' })

    await syncProjectCost(activity.project)
    const project = await Project.findById(activity.project)
    if (project) await syncProgramCost(project.program)

    await AuditLog.create({ user: req.user._id, action: 'UPDATE_ACTIVITY', details: `Updated Activity: ${activity.title}` })
    res.json({ message: 'Activity updated.', activity })
  } catch (error) {
    serverError(res, error)
  }
}

// ── ATTENDANCE & POINTS (Prorated + Priority bonus) ─────────────────────────────

// POST /api/activities/:id/attendance
// Record attendance for a kabataan — points are prorated AND priority-adjusted
const recordAttendance = async (req, res) => {
  try {
    const userId = typeof req.body.userId === 'string' ? req.body.userId : ''
    const daysAttended = Number(req.body.daysAttended)
    if (!userId || !Number.isInteger(daysAttended) || daysAttended < 0) {
      return res.status(400).json({ message: 'Choose a member and enter the number of days attended.' })
    }

    const activity = await Activity.findById(req.params.id)
    if (!activity) return res.status(404).json({ message: 'Activity not found' })
    if (daysAttended > activity.totalDays) return res.status(400).json({ message: `Cannot exceed total days (${activity.totalDays}).` })

    // The member must be an active kabataan. Attendance counts either way; if their
    // residency isn't verified yet the points are held and released on verification.
    const member = await User.findById(userId)
    if (!member) return res.status(404).json({ message: 'Member not found.' })
    const elig = pointsEligibility(member)
    const unverifiedMember = member.role === 'kabataan' && member.isActive !== false && !member.idVerified
    if (!elig.eligible && !unverifiedMember) return res.status(400).json({ message: elig.reason })
    const held = !elig.eligible

    // The SK's matrix gives points per activity: a member who attended earns the
    // criterion's points once, the same for everyone.
    const criterion = eventCriterion(activity.criterion)
    const finalPoints = daysAttended > 0 ? activity.totalPoints : 0
    const basePoints = finalPoints
    const reason = `${criterionOf(criterion).label}: ${activity.title} (${daysAttended}/${activity.totalDays} days)`

    const existing = activity.attendance.find(a => a.user.toString() === userId)
    if (existing) {
      existing.daysAttended = daysAttended
      existing.pointsEarned = finalPoints
      existing.recordedBy = req.user._id
      existing.recordedAt = new Date()
      await activity.save()

      // Keep the points ledger (source of truth for balances) in step with the edit.
      // Points already counted stay counted; otherwise they're held while unverified.
      // A ledger row needs at least 1 point, so 0 points means no row.
      const row = await Points.findOne({ user: userId, activity: activity._id, type: { $in: ['earned', 'held'] } })
      const wasCounted = row?.type === 'earned'
      const nowCounted = wasCounted || !held
      const diff = (nowCounted ? finalPoints : 0) - (wasCounted ? row.pointsEarned : 0)
      if (diff) await User.findByIdAndUpdate(userId, { $inc: { points: diff } })
      if (finalPoints > 0) {
        await Points.findOneAndUpdate(
          { user: userId, activity: activity._id, type: { $in: ['earned', 'held'] } },
          { pointsEarned: finalPoints, reason, criterion, type: nowCounted ? 'earned' : 'held' },
          { upsert: true, setDefaultsOnInsert: true },
        )
      } else if (row) await Points.deleteOne({ _id: row._id })

      return res.json({
        message: 'Attendance updated.',
        pointsEarned: finalPoints, basePoints, pointsHeld: held && !wasCounted,
        daysAttended,
      })
    }

    activity.attendance.push({ user: userId, daysAttended, pointsEarned: finalPoints, recordedBy: req.user._id })
    await activity.save()

    if (!held) await User.findByIdAndUpdate(userId, { $inc: { points: finalPoints } })

    if (finalPoints > 0) {
      await Points.create({
        user: userId,
        activity: activity._id,
        pointsEarned: finalPoints, type: held ? 'held' : 'earned',
        criterion, reason,
      })
    }

    await AuditLog.create({
      user: req.user._id,
      action: 'RECORD_ATTENDANCE',
      details: `Recorded attendance for activity: ${activity.title} — ${member.firstName} ${member.lastName} earned ${finalPoints} points (${daysAttended}/${activity.totalDays} days${held && finalPoints ? ', held until residency is verified' : ''})`,
    })

    res.status(201).json({
      message: 'Attendance recorded.',
      pointsEarned: finalPoints, basePoints, pointsHeld: held && finalPoints > 0,
      daysAttended, totalDays: activity.totalDays,
    })
  } catch (error) {
    serverError(res, error)
  }
}

// GET /api/activities/:id/attendance
const getAttendance = async (req, res) => {
  try {
    const activity = await Activity.findById(req.params.id)
      .populate('attendance.user', 'firstName lastName barangay purok sex birthDate idVerified')
      .populate('project', 'title')
      .populate('program', 'title')
    if (!activity) return res.status(404).json({ message: 'Activity not found' })
    // ?export=1 — the officer is downloading/printing the sheet (personal data → audit trail)
    if (req.query.export) {
      await AuditLog.create({
        user: req.user._id, action: 'EXPORT_ATTENDANCE',
        details: `${req.user.firstName} ${req.user.lastName} downloaded the attendance of activity: ${activity.title}`,
      }).catch(() => {})
    }
    res.json({
      attendance: activity.attendance, totalDays: activity.totalDays, totalPoints: activity.totalPoints,
      activity: { _id: activity._id, title: activity.title, type: activity.type, startDate: activity.startDate, endDate: activity.endDate, venue: activity.venue || '', project: activity.project?.title || '', program: activity.program?.title || '' },
    })
  } catch (error) {
    serverError(res, error)
  }
}

// ── PPA PHOTOS ────────────────────────────────────────────────────────────────

// POST /api/programs/:type/:id/photos  — add a photo to program/project/activity
const addPhoto = async (req, res) => {
  try {
    const { type, id } = req.params
    const { url, caption } = req.body
    if (!url) return res.status(400).json({ message: 'Photo URL is required.' })

    const Model = { program: Program, project: Project, activity: Activity }[type]
    if (!Model) return res.status(400).json({ message: 'Invalid type.' })

    const doc = await Model.findById(id)
    if (!doc) return res.status(404).json({ message: 'Not found.' })

    doc.photos.push({ url, caption: caption || '', uploadedBy: req.user._id })
    await doc.save()

    await AuditLog.create({ user: req.user._id, action: 'ADD_PPA_PHOTO', details: `${req.user.firstName} ${req.user.lastName} added a photo to ${type}: ${doc.title}` })
    res.json({ message: 'Photo added.', photos: doc.photos })
  } catch (e) { serverError(res, e) }
}

// DELETE /api/programs/:type/:id/photos/:photoId
const deletePhoto = async (req, res) => {
  try {
    const { type, id, photoId } = req.params
    const Model = { program: Program, project: Project, activity: Activity }[type]
    if (!Model) return res.status(400).json({ message: 'Invalid type.' })

    const doc = await Model.findById(id)
    if (!doc) return res.status(404).json({ message: 'Not found.' })

    doc.photos = doc.photos.filter(p => p._id.toString() !== photoId)
    await doc.save()
    res.json({ message: 'Photo removed.', photos: doc.photos })
  } catch (e) { serverError(res, e) }
}


// GET /api/programs/public
// Kabataan-safe PPA tree: Program → Project → Activity with photos, status,
// and "spent" (approved expenses) rolled up. No planned/allocated budget is exposed.
// ── PROGRESS UPDATES & DOCUMENTS ─────────────────────────────────────────────

// POST /api/programs/:id/updates  { note, status? }
// Progress is shown by stage (proposed → ongoing → implemented → liquidated), not a typed %.
const addProgressUpdate = async (req, res) => {
  try {
    const note = typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 1000) : ''
    if (!note) return res.status(400).json({ message: 'Write what happened.' })

    const program = await Program.findById(req.params.id)
    if (!program) return res.status(404).json({ message: 'Program not found' })
    const chair = isChair(req.user)
    if (!chair && !(await leadsCommittee(program, req.user))) return res.status(403).json({ message: NOT_YOURS })
    const from = normalizeStage(program.status)
    const to = req.body.status ? normalizeStage(req.body.status) : ''
    const status = to && to !== from ? to : ''
    if (status && !chair) return res.status(403).json({ message: 'Only the SK Chairperson can change a PPA’s stage. Post your update and ask the Chairperson to move it.' })
    if (status) {
      const sErr = await stageError(program, status)
      if (sErr) return res.status(400).json({ message: sErr })
      if (status !== 'cancelled' && from === 'cancelled') {
        const bErr = await checkProgramBudget({ next: { ...program.toObject(), status }, programId: program._id })
        if (bErr) return res.status(400).json({ message: bErr })
      }
    }
    program.progressUpdates.push({ note, progress: null, status, postedBy: req.user._id, postedAt: new Date() })
    program.status = status || from
    program.updatedBy = req.user._id
    await program.save()
    if (status) {
      await announceIfPublic(program, req.user._id)
      await Announcement.updateMany({ sourceType: 'program', sourceId: program._id }, { 'meta.status': program.status }).catch(() => {})
    }

    await AuditLog.create({ user: req.user._id, action: 'PROGRAM_UPDATE', details: `Progress update on "${program.title}"${status ? ` — stage: ${from} → ${status}` : ''}: ${note.slice(0, 120)}` })
    res.status(201).json({ message: 'Update posted.', program })
  } catch (error) {
    serverError(res, error)
  }
}

// DELETE /api/programs/:id/updates/:updateId
const deleteProgressUpdate = async (req, res) => {
  try {
    const program = await Program.findById(req.params.id)
    if (!program) return res.status(404).json({ message: 'Program not found' })
    const u = program.progressUpdates.id(req.params.updateId)
    if (!u) return res.status(404).json({ message: 'Update not found' })
    if (!isChair(req.user) && String(u.postedBy) !== String(req.user._id)) return res.status(403).json({ message: 'You can only remove updates you posted.' })
    if (!isChair(req.user) && u.status) return res.status(403).json({ message: 'A stage change can only be removed by the SK Chairperson.' })
    u.deleteOne()
    await program.save()
    await AuditLog.create({ user: req.user._id, action: 'DELETE_PROGRAM_UPDATE', details: `Removed a progress update from "${program.title}": ${u.note.slice(0, 80)}` })
    res.json({ message: 'Update removed.', program })
  } catch (error) {
    serverError(res, error)
  }
}

// POST /api/programs/:id/documents  { name, url }  (url from /upload/document)
const addDocument = async (req, res) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 120) : ''
    const url = typeof req.body.url === 'string' ? req.body.url.trim() : ''
    if (!name || !/^https:\/\//.test(url)) return res.status(400).json({ message: 'A file and a name are required.' })
    const program = await Program.findById(req.params.id)
    if (!program) return res.status(404).json({ message: 'Program not found' })
    if (!isChair(req.user) && !(await leadsCommittee(program, req.user))) return res.status(403).json({ message: NOT_YOURS })
    program.documents.push({ name, url, uploadedBy: req.user._id, uploadedAt: new Date() })
    await program.save()
    await AuditLog.create({ user: req.user._id, action: 'ADD_PROGRAM_DOCUMENT', details: `Attached "${name}" to "${program.title}"` })
    res.status(201).json({ message: 'Document attached.', program })
  } catch (error) {
    serverError(res, error)
  }
}

// DELETE /api/programs/:id/documents/:docId
const deleteDocument = async (req, res) => {
  try {
    const program = await Program.findById(req.params.id)
    if (!program) return res.status(404).json({ message: 'Program not found' })
    const d = program.documents.id(req.params.docId)
    if (!d) return res.status(404).json({ message: 'Document not found' })
    if (!isChair(req.user) && String(d.uploadedBy) !== String(req.user._id)) return res.status(403).json({ message: 'You can only remove documents you attached.' })
    d.deleteOne()
    await program.save()
    await AuditLog.create({ user: req.user._id, action: 'DELETE_PROGRAM_DOCUMENT', details: `Removed "${d.name}" from "${program.title}"` })
    res.json({ message: 'Document removed.', program })
  } catch (error) {
    serverError(res, error)
  }
}

const getPublicPrograms = async (req, res) => {
  try {
    const [programs, projects, activities, site] = await Promise.all([
      Program.find({ ...VISIBLE, status: { $in: PUBLIC_STAGES } }).populate('organizer', 'firstName lastName').sort({ createdAt: -1 }).lean(),
      Project.find().lean(),
      Activity.find().lean(),
      Setting.findOne({ key: 'site' }).select('showProgramBudgets').lean(),
    ])
    // The SK Chairperson decides whether kabataan see each program's budget (default: yes)
    const showBudgets = site?.showProgramBudgets !== false
    const money = (v) => Math.round((Number(v) || 0) * 100) / 100

    // lookup maps
    const projToProg = {}, actToProj = {}, actToProg = {}
    projects.forEach((p) => { if (p.program) projToProg[p._id.toString()] = p.program.toString() })
    activities.forEach((a) => { if (a.project) actToProj[a._id.toString()] = a.project.toString(); if (a.program) actToProg[a._id.toString()] = a.program.toString() })

    // spent rollup from approved, non-voided expenses
    const expenses = await Expense.find({ status: 'approved', isVoided: false }, 'amount program project activity').lean()
    const spentProg = {}, spentProj = {}, spentAct = {}
    const add = (map, id, amt) => { if (id) map[id] = (map[id] || 0) + amt }
    for (const e of expenses) {
      const amt = Number(e.amount) || 0
      if (e.activity) {
        const aid = e.activity.toString()
        add(spentAct, aid, amt); add(spentProj, actToProj[aid], amt); add(spentProg, actToProg[aid], amt)
      } else if (e.project) {
        const pid = e.project.toString()
        add(spentProj, pid, amt); add(spentProg, projToProg[pid], amt)
      } else if (e.program) {
        add(spentProg, e.program.toString(), amt)
      }
    }

    const safePhotos = (arr = []) => arr.map((p) => ({ url: p.url, caption: p.caption || '' }))

    const actByProject = {}
    activities.forEach((a) => {
      const pid = (a.project || '').toString()
      if (!actByProject[pid]) actByProject[pid] = []
      actByProject[pid].push({
        _id: a._id, title: a.title, description: a.description, type: a.type, status: a.status,
        startDate: a.startDate, endDate: a.endDate, venue: a.venue,
        points: a.totalPoints || 0,
        spent: spentAct[a._id.toString()] || 0,
        ...(showBudgets ? { budget: money(a.estimatedCost) } : {}),
        photos: safePhotos(a.photos),
      })
    })

    const projByProgram = {}
    projects.forEach((p) => {
      const gid = (p.program || '').toString()
      if (!projByProgram[gid]) projByProgram[gid] = []
      projByProgram[gid].push({
        _id: p._id, title: p.title, description: p.description, status: p.status,
        startDate: p.startDate, endDate: p.endDate,
        spent: spentProj[p._id.toString()] || 0,
        ...(showBudgets ? { budget: money(p.allocatedBudget) } : {}),
        photos: safePhotos(p.photos),
        activities: actByProject[p._id.toString()] || [],
      })
    })

    const result = programs.map((g) => ({
      _id: g._id, title: g.title, description: g.description, category: g.category, status: normalizeStage(g.status),
      startDate: g.startDate, endDate: g.endDate,
      beneficiaryGroups: g.beneficiaryGroups || [], openAge: !!g.openAge,
      organizer: g.organizer ? `${g.organizer.firstName} ${g.organizer.lastName}` : '',
      targetBeneficiaries: g.targetBeneficiaries || '', beneficiaryCount: g.beneficiaryCount ?? null,
      // progress log, newest first (documents stay with the officers)
      updates: (g.progressUpdates || []).map((u) => ({ _id: u._id, note: u.note, status: u.status ? normalizeStage(u.status) : '', postedAt: u.postedAt })).reverse(),
      spent: spentProg[g._id.toString()] || 0,
      ...(showBudgets ? { budget: appropriationOf(g).total || money(g.totalBudget) } : {}),
      photos: safePhotos(g.photos),
      projects: projByProgram[g._id.toString()] || [],
    }))

    res.json({ programs: result, showBudgets })
  } catch (e) {
    serverError(res, e)
  }
}

module.exports = {
  // Programs
  getPrograms, getProgram, createProgram, updateProgram, deleteProgram,
  // Projects
  getProjects, createProject, updateProject, deleteProject,
  // Activities
  getActivities, createActivity, updateActivity, deleteActivity,
  // Attendance
  recordAttendance, getAttendance,
  addPhoto, deletePhoto,
  addProgressUpdate, deleteProgressUpdate, addDocument, deleteDocument,
  getPublicPrograms,
}