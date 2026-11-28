const mongoose = require('mongoose')
// controllers/programController.js
// Manages Programs (umbrella), Projects (under program), Activities (under project)
// Budget rolls up: Activity actualCost → Project totalActivityCost → Program totalProjectCost

const Program = require('../models/Program')
const Fund = require('../models/Fund')
const serverError = require('../utils/serverError')
const Project = require('../models/Project')
const Activity = require('../models/Activity')
const Points = require('../models/Points')
const User = require('../models/User')
const Notification = require('../models/Notification')
const { archiveDoc } = require('../utils/archivable')
const { isBeforeToday, implementationText } = require('../utils/dates')
const { readAudience, audienceFilter, audienceLabel } = require('../utils/audience')
const Setting = require('../models/Setting')
const AuditLog = require('../models/AuditLog')
const { pointsEligibility, isFormerKK } = require('../config/pointsPolicy')
const { suggestStage } = require('../utils/stageSuggestions')
const { eventCriterion, criterionOf } = require('../config/awardMatrix')
const Announcement = require('../models/Announcement')
const Expense = require('../models/Expense')
const {
  STAGE_KEYS, normalizeStage, stageLabel, PUBLIC_STAGES, BENEFICIARY_GROUPS, appropriationOf, num, coBudgetError,
} = require('../config/budget')
const { checkProgramBudget, peso, round } = require('../utils/budgetLedger')
const Committee = require('../models/Committee')

// Once a year's Annual Budget is approved, its PPAs' appropriations change only through an applied
// budget adjustment (realignment or supplemental budget, audit F-13), never by editing the PPA
const approvedYear = async (fy) => !!(fy && await require('../models/AnnualBudget').exists({ fiscalYear: fy, status: 'approved' }))
const LOCKED_BUDGET = (fy) => `The FY ${fy} Annual Budget is approved, so this program’s budget changes only through a budget adjustment (Annual Budget → Budget adjustments: a realignment or a supplemental budget). The approved budget is kept.`

// Why a status changed, kept in the record's status history (utils/statusHistory.js)
const noteStatusReason = (doc, reason) => { if (doc && doc.$locals) doc.$locals.statusReason = String(reason || '') }
// The Chairperson manages every PPA. The head of the committee named as the PPA's
// person responsible may also post progress notes and attach documents to it.
const HEAD_ROLES = ['admin', 'sk_chairperson']
const isChair = (user) => HEAD_ROLES.includes(user?.role)
const leadsCommittee = async (program, user) => {
  if (!program.personResponsible || !user?._id) return false
  return !!(await Committee.exists({ name: program.personResponsible, head: user._id, isActive: true }))
}
// The officer named as person responsible (SK Treasurer, SK Member …) may update it too (audit F-24)
const OFFICER_OF_ROLE = { sk_secretary: 'SK Secretary', sk_treasurer: 'SK Treasurer', sk_kagawad: 'SK Member' }
const isResponsible = async (program, user) =>
  (OFFICER_OF_ROLE[user?.role] && program.personResponsible === OFFICER_OF_ROLE[user.role]) || leadsCommittee(program, user)
const NOT_YOURS = 'Only the SK Chairperson, the SK Secretary, or the official responsible for this PPA can do this.'
// The SK Secretary edits every PPA's details too (the SK's decision); the Treasurer and SK Members view them
const isSecretary = (user) => user?.role === 'sk_secretary'
// What only the Chairperson changes on a PPA
const HEAD_ONLY = ['budget', 'fiscalYear', 'status', 'showToKabataan', 'assignedOfficers', 'trainingFund']

// Helper: recalculate project cost from its activities
const syncProjectCost = async (projectId) => {
  const activities = await Activity.find({ project: projectId })
  const total = require('../utils/money').sum(activities.map((a) => a.actualCost || a.estimatedCost || 0))
  await Project.findByIdAndUpdate(projectId, { totalActivityCost: total })
  return total
}

// Helper: recalculate program cost from its projects
const syncProgramCost = async (programId) => {
  const projects = await Project.find({ program: programId })
  const total = require('../utils/money').sum(projects.map((p) => p.totalActivityCost || 0))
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
    const programs = await Program.find(req.user?.role === 'kabataan' ? { ...VISIBLE, ...audienceFilter(req.user) } : {})
      .populate('organizer', 'firstName lastName position')
      .populate('assignedOfficers', 'firstName lastName role')
      .populate('budgetHistory.by', 'firstName lastName role')
      .populate('stageRequest.requestedBy', 'firstName lastName role')
      .populate('progressUpdates.postedBy', 'firstName lastName role')
      .populate('documents.uploadedBy', 'firstName lastName role')
      .populate('statusHistory.by milestones.doneBy milestones.verifiedBy', 'firstName lastName role')
      .populate('createdBy updatedBy', 'firstName lastName') // who created / last changed it
      .sort({ createdAt: -1 })
      .lean()
    programs.forEach((p) => { p.status = normalizeStage(p.status) })
    // how many projects and activities each program has (cancelled ones left out), for the list
    const ids = programs.map((p) => p._id)
    const [projCounts, actCounts] = ids.length ? await Promise.all([
      Project.aggregate([{ $match: { program: { $in: ids }, status: { $ne: 'cancelled' } } }, { $group: { _id: '$program', n: { $sum: 1 } } }]),
      Activity.aggregate([{ $match: { program: { $in: ids }, status: { $ne: 'cancelled' } } }, { $group: { _id: '$program', n: { $sum: 1 } } }]),
    ]) : [[], []]
    const countOf = (rows, id) => rows.find((r) => String(r._id) === String(id))?.n || 0
    programs.forEach((p) => { p.projectCount = countOf(projCounts, p._id); p.activityCount = countOf(actCounts, p._id) })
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
  // "Other" with the SK's own wording (the ISO evaluators)
  if (typeof b.categoryOther === 'string') out.categoryOther = b.categoryOther.trim().slice(0, 60)
  if (out.category && out.category !== 'Other') out.categoryOther = ''
  for (const k of ['startDate', 'endDate']) if (b[k] !== undefined) out[k] = b[k] ? new Date(b[k]) : null
  if (b.showToKabataan !== undefined) out.showToKabataan = b.showToKabataan !== false
  // Who it is for: sitios and/or male or female members only (the ISO evaluators)
  Object.assign(out, readAudience(b))
  if (b.openAge !== undefined) out.openAge = !!b.openAge
  if (b.trainingFund !== undefined) out.trainingFund = b.trainingFund === true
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
      title: program.title, // the Programs category and the tile already say it's a program
      content: program.description || `${program.title} is now under way.`,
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
//   and stages only move forward (the panel): Proposed → Ongoing → Completed → Liquidated, never back
//   to an earlier stage; Cancelled only from Proposed or Ongoing, and a cancelled program stays so
const STAGE_FLOW = ['proposed', 'ongoing', 'implemented', 'liquidated']
const backwardStage = (from, to) => {
  if (from === to) return null
  if (from === 'cancelled') return 'This program was cancelled. A cancelled program can’t be moved to another stage.'
  if (to === 'cancelled') return ['proposed', 'ongoing'].includes(from) ? null : `It is already ${stageLabel(from)}, so it can’t be cancelled.`
  if (STAGE_FLOW.indexOf(to) < STAGE_FLOW.indexOf(from)) return `It is already ${stageLabel(from)}. A stage can’t go back to ${stageLabel(to)}.`
  return null
}
// correction: the Chairperson fixing a stage set by mistake (with a reason, checked by the caller)
const stageError = async (program, to, { correction = false } = {}) => {
  if (!STAGE_KEYS.includes(to)) return 'Choose a valid stage.'
  const back = backwardStage(normalizeStage(program.status), to)
  if (back && !correction) return `${back} If it was set by mistake, the SK Chairperson can correct it, with a reason.`
  // Any move out of Proposed (except cancelling it) needs the papers, so it can't skip straight
  // to Completed or Liquidated without them either.
  if (to !== 'proposed' && to !== 'cancelled' && normalizeStage(program.status) === 'proposed' && !(program.documents || []).some((d) => d.status !== 'rejected' && d.status !== 'superseded')) {
    const label = stageLabel(to)
    return `Attach the supporting document (approved proposal, SK resolution or Annual Budget) in Files before marking it ${label}.`
  }
  if (to === 'liquidated') {
    const pending = await Expense.countDocuments({ program: program._id, status: 'pending', isVoided: false })
    if (pending) return `${pending} expense${pending === 1 ? ' is' : 's are'} still waiting for approval — approve or reject ${pending === 1 ? 'it' : 'them'} before marking the program Liquidated.`
  }
  return null
}

// GET /api/programs/stage-suggestions — PPAs whose next stage is due (from their dates, supporting
// document and expenses), for the SK Chairperson to confirm with one click
const getStageSuggestions = async (req, res) => {
  try {
    const programs = await Program.find({ status: { $in: ['proposed', 'planned', 'ongoing', 'implemented', 'completed'] } })
      .select('title status startDate endDate documents fiscalYear').lean()
    const pendingRows = programs.length
      ? await Expense.aggregate([{ $match: { program: { $in: programs.map((p) => p._id) }, status: 'pending', isVoided: false } }, { $group: { _id: '$program', n: { $sum: 1 } } }])
      : []
    const pending = Object.fromEntries(pendingRows.map((r) => [String(r._id), r.n]))
    const suggestions = programs.map((p) => {
      const s = suggestStage(p, pending[String(p._id)] || 0)
      return s && { _id: p._id, title: p.title, from: normalizeStage(p.status), ...s, toLabel: s.to ? stageLabel(s.to) : '' }
    }).filter(Boolean)
    // Things to move first, then the ones that only need attention
    suggestions.sort((a, b) => Number(!a.to) - Number(!b.to) || a.title.localeCompare(b.title))
    res.json({ suggestions })
  } catch (error) { serverError(res, error) }
}

// POST /api/programs
const createProgram = async (req, res) => {
  try {
    const v = readProgram(req.body)
    if (!v.title) return res.status(400).json({ message: 'Program title is required.' })
    if (invalid(v)) return res.status(400).json({ message: invalid(v) })
    if (coBudgetError(v.budget)) return res.status(400).json({ message: coBudgetError(v.budget) })
    if (v.startDate && isBeforeToday(v.startDate)) return res.status(400).json({ message: 'The start date can’t be in the past.' })
    if (v.category === 'Other' && !v.categoryOther) return res.status(400).json({ message: 'Type the category when you choose Other.' })
    // The ABYIP's "Date of implementation" follows the start and end dates
    if (v.startDate || v.endDate) v.dateOfImplementation = implementationText(v.startDate, v.endDate)
    v.status = 'proposed' // every PPA starts as a proposal
    if (appropriationOf(v).total > 0 && await approvedYear(v.fiscalYear)) return res.status(409).json({ message: `${LOCKED_BUDGET(v.fiscalYear)} Save the program with no budget, then fund it through an adjustment.` })
    const err = await checkProgramBudget({ next: v })
    if (err) return res.status(400).json({ message: err })

    const first = appropriationOf(v)
    const program = await Program.create({
      ...v, totalBudget: first.total, organizer: req.user._id, updatedBy: req.user._id,
      budgetHistory: first.total > 0 ? [{ by: req.user._id, from: { ps: 0, mooe: 0, co: 0, total: 0 }, to: first, reason: 'First budget' }] : [],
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
    const chair = isChair(req.user)
    if (!chair && !isSecretary(req.user)) return res.status(403).json({ message: 'Only the SK Chairperson or the SK Secretary can edit a PPA.' })
    const v = readProgram(req.body)
    if (v.title === '') return res.status(400).json({ message: 'Program title is required.' })
    if (!chair) {
      // The Secretary edits the details; the Chairperson's fields are ignored
      for (const k of HEAD_ONLY) delete v[k]
      if (typeof req.body.status === 'string' && normalizeStage(req.body.status) !== normalizeStage(program.status)) {
        return res.status(403).json({ message: 'Only the SK Chairperson can change a PPA’s stage.' })
      }
    }
    const next = { ...program.toObject(), ...v, status: normalizeStage(program.status) }
    if (invalid(next)) return res.status(400).json({ message: invalid(next) })
    // A CO budget below ₱50,000 is refused when it is set or changed (older programs keep theirs until edited)
    if (v.budget && num(v.budget.capitalOutlay) !== num(program.budget?.capitalOutlay) && coBudgetError(v.budget)) return res.status(400).json({ message: coBudgetError(v.budget) })
    // Moving the start date into the past is refused; an older start date can stay as it is
    const sameDay = (a, b) => (a ? new Date(a).getTime() : null) === (b ? new Date(b).getTime() : null)
    if (v.startDate && !sameDay(v.startDate, program.startDate) && isBeforeToday(v.startDate)) {
      return res.status(400).json({ message: 'The start date can’t be moved to a past date.' })
    }
    if (next.category === 'Other' && !next.categoryOther) return res.status(400).json({ message: 'Type the category when you choose Other.' })
    if (v.startDate !== undefined || v.endDate !== undefined) {
      const text = implementationText(next.startDate, next.endDate)
      if (text) v.dateOfImplementation = text
    }

    // A stage change through the form follows the same rules as a progress update
    const to = typeof req.body.status === 'string' ? normalizeStage(req.body.status) : null
    const reasonText = typeof req.body.statusReason === 'string' ? req.body.statusReason.trim() : ''
    const formCorrection = !!to && to !== next.status && isChair(req.user) && req.body.correction === true && !!backwardStage(normalizeStage(program.status), to)
    if (formCorrection && reasonText.length < 10) return res.status(400).json({ message: 'Write why the stage is being corrected (at least 10 characters).' })
    if (to && to !== next.status) {
      const sErr = await stageError(program, to, { correction: formCorrection })
      if (sErr) return res.status(400).json({ message: sErr })
      next.status = to
    }
    if (to && to !== normalizeStage(program.status)) noteStatusReason(program, formCorrection ? `Correction: ${reasonText.slice(0, 1000)}` : reasonText ? reasonText.slice(0, 1000) : 'Changed in the program form')
    if (formCorrection) await AuditLog.create({ user: req.user._id, action: 'CORRECT_PROGRAM_STAGE', details: `${req.user.firstName} ${req.user.lastName} corrected the stage of "${program.title}" from ${stageLabel(normalizeStage(program.status))} back to ${stageLabel(to)}: ${reasonText.slice(0, 200)}` }).catch(() => {})

    if (v.budget || v.fiscalYear !== undefined || to || (v.trainingFund !== undefined && v.trainingFund !== !!program.trainingFund)) {
      const err = await checkProgramBudget({ next, programId: program._id })
      if (err) return res.status(400).json({ message: err })
      // …and not below what its projects already have allocated
      const allocated = round((await Project.find({ program: program._id }).select('allocatedBudget').lean()).reduce((s, p) => s + (p.allocatedBudget || 0), 0))
      if (allocated > appropriationOf(next).total) {
        return res.status(400).json({ message: `Its projects already have ${peso(allocated)} allocated — the program's appropriation can't be lower than that.` })
      }
    }

    // A changed appropriation is recorded with its reason (realignment, added donation, …)
    const was = appropriationOf(program)
    const now = v.budget ? appropriationOf(next) : was
    const budgetChanged = ['ps', 'mooe', 'co'].some((k) => was[k] !== now[k])
    const yearMoved = v.fiscalYear !== undefined && v.fiscalYear !== program.fiscalYear && was.total > 0
    if ((budgetChanged || yearMoved) && (await approvedYear(program.fiscalYear) || await approvedYear(next.fiscalYear))) {
      return res.status(409).json({ message: LOCKED_BUDGET(await approvedYear(program.fiscalYear) ? program.fiscalYear : next.fiscalYear) })
    }
    if (budgetChanged) {
      const reason = typeof req.body.budgetReason === 'string' ? req.body.budgetReason.trim().slice(0, 300) : ''
      if (reason.length < 5) return res.status(400).json({ message: 'Write the reason for changing this PPA’s budget (e.g. realignment per SK Resolution No. 5, or a donation was added).' })
      program.budgetHistory.push({ by: req.user._id, from: was, to: now, reason })
    }

    const before = { title: program.title, total: program.totalBudget, status: program.status, training: !!program.trainingFund }
    Object.assign(program, v, { status: next.status, totalBudget: appropriationOf(next).total || program.totalBudget, updatedBy: req.user._id })
    await program.save()
    await announceIfPublic(program, req.user._id)

    // Keep the linked announcement's headline in sync
    await Announcement.updateMany({ sourceType: 'program', sourceId: program._id }, { title: program.title, 'meta.status': program.status }).catch(() => {})

    const changes = [
      before.title !== program.title && `title "${before.title}" → "${program.title}"`,
      before.total !== program.totalBudget && `appropriation ${peso(before.total)} → ${peso(program.totalBudget)}`,
      before.status !== program.status && `stage ${before.status} → ${program.status}`,
      before.training !== !!program.trainingFund && (program.trainingFund ? 'marked as mandatory and continuing training' : 'no longer marked as training'),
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
    if (!isChair(req.user)) return res.status(403).json({ message: 'Only the SK Chairperson can remove a PPA.' })
    await archiveDoc(program, req.user, typeof req.body?.reason === 'string' ? req.body.reason : '')
    await Announcement.updateMany({ sourceType: 'program', sourceId: String(program._id) }, { $set: { archivedAt: new Date(), archivedBy: req.user._id } }).catch(() => {})
    await AuditLog.create({ user: req.user._id, action: 'ARCHIVE_PROGRAM', details: `Moved program to the Archive: ${program.title}` })
    res.json({ message: 'Program moved to the Archive. You can restore it from there.' })
  } catch (error) {
    serverError(res, error)
  }
}

// ── PROJECTS ──────────────────────────────────────────────────────────────────

// A project or activity can't be under way or done while its program is only proposed or is
// cancelled (audit F-31: the levels use the same stages)
const WORK_STATUSES = ['ongoing', 'completed']
const statusError = (program, status) => {
  if (!program || !WORK_STATUSES.includes(status)) return null
  const stage = normalizeStage(program.status)
  if (stage === 'proposed') return `“${program.title}” is still Proposed. Move the program to Ongoing first.`
  if (stage === 'cancelled') return `“${program.title}” is cancelled, so its projects and activities can’t be ${status === 'ongoing' ? 'Ongoing' : 'Completed'}.`
  return null
}
const STATUS_WORDS = ['planned', 'ongoing', 'completed', 'cancelled']
// Projects and activities also only move forward: Planned → Ongoing → Completed (shown as
// Proposed → Ongoing → Completed); Cancelled only from Planned or Ongoing; Completed and Cancelled stay
const WORK_FLOW = ['planned', 'ongoing', 'completed']
const WORD = { planned: 'Proposed', ongoing: 'Ongoing', completed: 'Completed', cancelled: 'Cancelled' }
const backwardStatus = (from, to) => {
  if (from === to) return null
  if (from === 'cancelled') return 'It was cancelled, so its status can’t change any more.'
  if (to === 'cancelled') return ['planned', 'ongoing'].includes(from) ? null : `It is already ${WORD[from]}, so it can’t be cancelled.`
  if (WORK_FLOW.indexOf(to) < WORK_FLOW.indexOf(from)) return `It is already ${WORD[from]}. Its status can’t go back to ${WORD[to]}.`
  return null
}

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

    if (status !== undefined && !STATUS_WORDS.includes(status)) return res.status(400).json({ message: 'Choose a status from the list.' })
    const cErr = statusError(program, status)
    if (cErr) return res.status(400).json({ message: cErr })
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
    if (changes.status !== undefined && changes.status !== current.status) {
      if (!STATUS_WORDS.includes(changes.status)) return res.status(400).json({ message: 'Choose a status from the list.' })
      // only the Chairperson edits projects; a status set by mistake is corrected with a reason
      const back = backwardStatus(current.status, changes.status)
      const reason = typeof req.body.statusReason === 'string' ? req.body.statusReason.trim() : ''
      if (back && req.body.correction !== true) return res.status(400).json({ message: `${back} If it was set by mistake, tick “Correct a mistake” and give the reason.` })
      if (back && reason.length < 10) return res.status(400).json({ message: 'Write why the status is being corrected (at least 10 characters).' })
      if (back) {
        req.body.statusReason = `Correction: ${reason}`
        await AuditLog.create({ user: req.user._id, action: 'CORRECT_PROJECT_STATUS', details: `${req.user.firstName} ${req.user.lastName} corrected project "${current.title}" from ${WORD[current.status]} back to ${WORD[changes.status]}: ${reason.slice(0, 200)}` }).catch(() => {})
      }
      const sErr = statusError(await Program.findById(current.program).select('title status').lean(), changes.status)
      if (sErr) return res.status(400).json({ message: sErr })
      noteStatusReason(current, typeof req.body.statusReason === 'string' ? req.body.statusReason.trim() : '')
    }
    // findById + save (not findByIdAndUpdate) so the status history is kept
    Object.assign(current, changes)
    const project = await current.save()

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
    // Moved to the Archive with its activities (restorable), never erased here
    const project = await Project.findById(req.params.id)
    if (!project) return res.status(404).json({ message: 'Project not found' })
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : ''
    await archiveDoc(project, req.user, reason)
    await Activity.updateMany({ project: project._id }, { $set: { archivedAt: project.archivedAt, archivedBy: req.user._id, archiveReason: 'Its project was moved to the Archive' } })
    await syncProgramCost(project.program)
    await AuditLog.create({ user: req.user._id, action: 'ARCHIVE_PROJECT', details: `Moved Project to the Archive: ${project.title}${reason ? ` — ${reason}` : ''}` })
    res.json({ message: 'Project moved to the Archive.' })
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
    // Moved to the Archive (restorable), never erased here
    const activity = await Activity.findById(req.params.id)
    if (!activity) return res.status(404).json({ message: 'Activity not found' })
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : ''
    await archiveDoc(activity, req.user, reason)
    await syncProjectCost(activity.project)
    const project = await Project.findById(activity.project)
    if (project) await syncProgramCost(project.program)
    await AuditLog.create({ user: req.user._id, action: 'ARCHIVE_ACTIVITY', details: `Moved Activity to the Archive: ${activity.title}${reason ? ` — ${reason}` : ''}` })
    res.json({ message: 'Activity moved to the Archive.' })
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
      if (changes.status !== undefined && changes.status !== activity.status) {
        if (!STATUS_WORDS.includes(changes.status)) return res.status(400).json({ message: 'Choose a status from the list.' })
        const back = backwardStatus(activity.status, changes.status)
        const reason = typeof req.body.statusReason === 'string' ? req.body.statusReason.trim() : ''
        if (back && req.body.correction !== true) return res.status(400).json({ message: `${back} If it was set by mistake, tick “Correct a mistake” and give the reason.` })
        if (back && reason.length < 10) return res.status(400).json({ message: 'Write why the status is being corrected (at least 10 characters).' })
        if (back) {
          req.body.statusReason = `Correction: ${reason}`
          await AuditLog.create({ user: req.user._id, action: 'CORRECT_ACTIVITY_STATUS', details: `${req.user.firstName} ${req.user.lastName} corrected activity "${activity.title}" from ${WORD[activity.status]} back to ${WORD[changes.status]}: ${reason.slice(0, 200)}` }).catch(() => {})
        }
        const sErr = statusError(await Program.findById(activity.program).select('title status').lean(), changes.status)
        if (sErr) return res.status(400).json({ message: sErr })
        noteStatusReason(activity, typeof req.body.statusReason === 'string' ? req.body.statusReason.trim() : '')
      }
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
    const elig = pointsEligibility(member, { earning: true })
    const unverifiedMember = member.role === 'kabataan' && member.isActive !== false && !member.idVerified && !isFormerKK(member)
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

// PUT /api/programs/:id/stage-request { decision: 'approve'|'decline', reason } — Chairperson
const reviewStageRequest = async (req, res) => {
  try {
    const program = await Program.findById(req.params.id)
    if (!program) return res.status(404).json({ message: 'Program not found' })
    const r = program.stageRequest
    if (!r?.to) return res.status(400).json({ message: 'There is no stage change waiting for approval.' })
    const approve = req.body.decision === 'approve'
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 300) : ''
    if (!approve && reason.length < 3) return res.status(400).json({ message: 'Tell the officer why, so they know what to do next.' })
    const from = normalizeStage(program.status)
    const to = normalizeStage(r.to)
    if (approve) {
      const sErr = await stageError(program, to)
      if (sErr) return res.status(400).json({ message: sErr })
      if (to !== 'cancelled' && from === 'cancelled') {
        const bErr = await checkProgramBudget({ next: { ...program.toObject(), status: to }, programId: program._id })
        if (bErr) return res.status(400).json({ message: bErr })
      }
      program.status = to
      noteStatusReason(program, [r.note, reason].filter(Boolean).join(' · ') || 'Approved stage request')
      program.cancelReason = to === 'cancelled' ? (r.note || reason) : ''
      program.progressUpdates.push({ note: `Stage moved to ${stageLabel(to)}, as requested.${reason ? ` ${reason}` : ''}`, progress: null, status: to, postedBy: req.user._id, postedAt: new Date() })
    }
    const requester = r.requestedBy
    program.stageRequest = { to: '', note: '', requestedBy: null, requestedAt: null }
    program.updatedBy = req.user._id
    await program.save()
    if (approve) {
      await announceIfPublic(program, req.user._id)
      await Announcement.updateMany({ sourceType: 'program', sourceId: program._id }, { 'meta.status': program.status }).catch(() => {})
    }
    if (requester) {
      await Notification.create({
        user: requester, type: approve ? 'STAGE_APPROVED' : 'STAGE_DECLINED',
        title: approve ? `“${program.title}” moved to ${stageLabel(to)}` : `Stage change not approved: ${program.title}`,
        message: reason, link: '/sk/programs',
      }).catch(() => {})
    }
    await AuditLog.create({ user: req.user._id, action: approve ? 'APPROVE_STAGE_CHANGE' : 'DECLINE_STAGE_CHANGE', details: `${approve ? 'Approved' : 'Declined'} moving “${program.title}” from ${from} to ${to}${reason ? ` — ${reason}` : ''}` })
    res.json({ message: approve ? `Moved to ${stageLabel(to)}.` : 'Request declined.', program })
  } catch (error) {
    serverError(res, error)
  }
}

// POST /api/programs/:id/updates  { note, status? }
// Progress is shown by stage (proposed → ongoing → implemented → liquidated), not a typed %.
const addProgressUpdate = async (req, res) => {
  try {
    const note = typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 1000) : ''
    if (!note) return res.status(400).json({ message: 'Write what happened.' })

    const program = await Program.findById(req.params.id)
    if (!program) return res.status(404).json({ message: 'Program not found' })
    const chair = isChair(req.user)
    if (!chair && !isSecretary(req.user) && !(await isResponsible(program, req.user))) return res.status(403).json({ message: NOT_YOURS })
    const from = normalizeStage(program.status)
    const to = req.body.status ? normalizeStage(req.body.status) : ''
    const status = to && to !== from ? to : ''
    // The Chairperson may correct a stage set by mistake (moving it back), with a reason of at least
    // 10 characters; it is kept in the status history and the Audit Logs as a correction
    const correction = chair && req.body.correction === true && !!status && !!backwardStage(from, status)
    if (correction && note.length < 10) return res.status(400).json({ message: 'Write why the stage is being corrected (at least 10 characters).' })
    // Cancelling needs a real reason (kept on the program and shown with its stage)
    if (status === 'cancelled' && note.length < 10) return res.status(400).json({ message: 'Write the reason for cancelling (at least 10 characters).' })
    // An officer's stage change waits for the Chairperson: the update is posted now, the stage
    // moves once the Chairperson approves (the ISO evaluators)
    if (status && !chair) {
      const sErr = await stageError(program, status)
      if (sErr) return res.status(400).json({ message: sErr })
      program.progressUpdates.push({ note, progress: null, status: '', postedBy: req.user._id, postedAt: new Date() })
      program.stageRequest = { to: status, note, requestedBy: req.user._id, requestedAt: new Date() }
      program.updatedBy = req.user._id
      await program.save()
      const heads = await User.find({ role: { $in: HEAD_ROLES }, isActive: true }).select('_id').lean()
      await Notification.insertMany(heads.map((h) => ({
        user: h._id, type: 'STAGE_REQUEST', title: `Stage change requested: ${program.title}`,
        message: `${req.user.firstName} ${req.user.lastName} asks to move it to ${stageLabel(normalizeStage(status))}: ${note}`, link: '/admin/programs',
      }))).catch(() => {})
      await AuditLog.create({ user: req.user._id, action: 'REQUEST_STAGE_CHANGE', details: `${req.user.firstName} ${req.user.lastName} asked to move “${program.title}” from ${from} to ${status}` })
      return res.json({ message: 'Update posted. The SK Chairperson was asked to approve the stage change.', program })
    }
    if (status) {
      const sErr = await stageError(program, status, { correction })
      if (sErr) return res.status(400).json({ message: sErr })
      if (status !== 'cancelled' && from === 'cancelled') {
        const bErr = await checkProgramBudget({ next: { ...program.toObject(), status }, programId: program._id })
        if (bErr) return res.status(400).json({ message: bErr })
      }
    }
    program.progressUpdates.push({ note, progress: null, status, postedBy: req.user._id, postedAt: new Date() })
    program.status = status || from
    if (status) noteStatusReason(program, correction ? `Correction: ${note}` : note)
    if (status) program.cancelReason = status === 'cancelled' ? note : ''
    program.updatedBy = req.user._id
    await program.save()
    if (status) {
      await announceIfPublic(program, req.user._id)
      await Announcement.updateMany({ sourceType: 'program', sourceId: program._id }, { 'meta.status': program.status }).catch(() => {})
    }

    await AuditLog.create({ user: req.user._id, action: correction ? 'CORRECT_PROGRAM_STAGE' : 'PROGRAM_UPDATE', details: correction
      ? `${req.user.firstName} ${req.user.lastName} corrected the stage of "${program.title}" from ${stageLabel(from)} back to ${stageLabel(status)}: ${note.slice(0, 200)}`
      : `Progress update on "${program.title}"${status ? ` — stage: ${from} → ${status}` : ''}: ${note.slice(0, 120)}` })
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

// ── Supporting documents of a program, project or activity (audit F-14) ────────────────────────
// POST /api/programs/:id/documents (a program) or /api/programs/:type/:id/documents (project|activity)
// { name, url, docType?, docDate?, reference?, visibility? }  (url from /upload/document)
const { DOC_TYPES } = require('../utils/documentSchema')
const DOC_OWNERS = { program: Program, project: Project, activity: Activity }
// the record that holds the documents, and the program whose officials may add to it
const docOwner = async (type, id) => {
  const Model = DOC_OWNERS[type]
  if (!Model || !mongoose.isValidObjectId(String(id))) return {}
  const owner = await Model.findById(id)
  if (!owner) return {}
  const program = type === 'program' ? owner : await Program.findById(owner.program)
  return { owner, program }
}
const canAddDocs = async (program, user) => isChair(user) || isSecretary(user) || (program && await isResponsible(program, user))
const readDoc = (b, user) => {
  const name = typeof b.name === 'string' ? b.name.trim().slice(0, 120) : ''
  const url = typeof b.url === 'string' ? b.url.trim() : ''
  if (!name || !/^https:\/\//.test(url)) return { error: 'A file and a name are required.' }
  const docDate = b.docDate ? new Date(b.docDate) : null
  return {
    name, url,
    docType: DOC_TYPES.includes(b.docType) ? b.docType : 'other',
    docDate: docDate && !Number.isNaN(docDate.getTime()) ? docDate : null,
    reference: typeof b.reference === 'string' ? b.reference.trim().slice(0, 80) : '',
    // only the Chairperson decides that members may see a document (shown to them once verified)
    visibility: isChair(user) && b.visibility === 'members' ? 'members' : 'officials',
    status: 'pending', uploadedBy: user._id, uploadedAt: new Date(),
  }
}
const addDocument = async (req, res) => {
  try {
    const type = req.params.type || 'program'
    const { owner, program } = await docOwner(type, req.params.id)
    if (!owner) return res.status(404).json({ message: 'Not found.' })
    if (!(await canAddDocs(program, req.user))) return res.status(403).json({ message: NOT_YOURS })
    const d = readDoc(req.body || {}, req.user)
    if (d.error) return res.status(400).json({ message: d.error })
    owner.documents.push(d)
    await owner.save()
    await AuditLog.create({ user: req.user._id, action: 'ADD_PROGRAM_DOCUMENT', details: `Attached "${d.name}" (${d.docType}) to the ${type} "${owner.title}"` })
    res.status(201).json({ message: 'Document attached. The SK Chairperson reviews it.', [type]: owner, program: type === 'program' ? owner : undefined })
  } catch (error) {
    serverError(res, error)
  }
}

// PUT /api/programs/:type/:id/documents/:docId/verify { decision: 'verify'|'reject', reason?, visibility? } — the Chairperson
const reviewDocument = async (req, res) => {
  try {
    const { owner } = await docOwner(req.params.type, req.params.id)
    if (!owner) return res.status(404).json({ message: 'Not found.' })
    const d = owner.documents.id(req.params.docId)
    if (!d) return res.status(404).json({ message: 'Document not found.' })
    if (d.status === 'superseded') return res.status(400).json({ message: 'This version was replaced by a newer one.' })
    if (d.status === 'verified') return res.status(400).json({ message: 'Already verified.' })
    const verify = req.body?.decision === 'verify'
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : ''
    if (!verify && reason.length < 5) return res.status(400).json({ message: 'Say what is wrong with it, so it can be corrected.' })
    d.status = verify ? 'verified' : 'rejected'
    d.verifiedBy = req.user._id
    d.verifiedAt = new Date()
    d.rejectReason = verify ? '' : reason
    if (req.body?.visibility === 'members' || req.body?.visibility === 'officials') d.visibility = req.body.visibility
    await owner.save()
    await AuditLog.create({ user: req.user._id, action: verify ? 'VERIFY_DOCUMENT' : 'REJECT_DOCUMENT', details: `${verify ? 'Verified' : 'Rejected'} "${d.name}" of "${owner.title}"${reason ? ` — ${reason}` : ''}` })
    res.json({ message: verify ? 'Document verified.' : 'Document rejected. Upload a corrected version.', [req.params.type]: owner })
  } catch (error) { serverError(res, error) }
}

// POST /api/programs/:type/:id/documents/:docId/replace { name, url, … } — a new version; the old one is kept
const replaceDocument = async (req, res) => {
  try {
    const { owner, program } = await docOwner(req.params.type, req.params.id)
    if (!owner) return res.status(404).json({ message: 'Not found.' })
    if (!(await canAddDocs(program, req.user))) return res.status(403).json({ message: NOT_YOURS })
    const old = owner.documents.id(req.params.docId)
    if (!old) return res.status(404).json({ message: 'Document not found.' })
    if (old.status === 'superseded') return res.status(400).json({ message: 'A newer version already exists. Replace that one.' })
    const d = readDoc({ docType: old.docType, reference: old.reference, docDate: old.docDate, ...req.body }, req.user)
    if (d.error) return res.status(400).json({ message: d.error })
    if (old.visibility === 'members' && !isChair(req.user)) d.visibility = 'members'
    old.status = 'superseded'
    owner.documents.push({ ...d, replaces: old._id })
    await owner.save()
    await AuditLog.create({ user: req.user._id, action: 'REPLACE_DOCUMENT', details: `New version of "${old.name}" on "${owner.title}": "${d.name}" (the earlier version is kept)` })
    res.status(201).json({ message: 'New version attached. The earlier one is kept as replaced.', [req.params.type]: owner })
  } catch (error) { serverError(res, error) }
}



// ── PHYSICAL PROGRESS: MILESTONES (audit F-31) ──────────────────────────────────────────────
// Optional. The plan's weights total 100. An official reports a milestone done with evidence; the
// Chairperson verifies it or sends it back. Progress = the weights of verified milestones.
const physicalProgress = (program) => (program.milestones || []).reduce((s, m) => s + (m.verifiedAt ? m.weight : 0), 0)
const msPopulate = (q) => q.populate('statusHistory.by milestones.doneBy milestones.verifiedBy', 'firstName lastName role')

// PUT /api/programs/:id/milestones  { milestones: [{ _id?, title, weight }] } — the plan (Chairperson or Secretary)
const saveMilestones = async (req, res) => {
  try {
    const program = await Program.findById(req.params.id)
    if (!program) return res.status(404).json({ message: 'Program not found' })
    if (!isChair(req.user) && !isSecretary(req.user)) return res.status(403).json({ message: 'Only the SK Chairperson or the SK Secretary plans the milestones.' })
    const rows = Array.isArray(req.body.milestones) ? req.body.milestones : []
    const list = rows.map((m) => ({ _id: m?._id ? String(m._id) : null, title: typeof m?.title === 'string' ? m.title.trim().slice(0, 160) : '', weight: Number(m?.weight) }))
    if (list.length && list.some((m) => !m.title)) return res.status(400).json({ message: 'Give every milestone a name.' })
    if (list.some((m) => !Number.isInteger(m.weight) || m.weight < 1 || m.weight > 100)) return res.status(400).json({ message: 'Each weight is a whole number from 1 to 100.' })
    const total = list.reduce((s, m) => s + m.weight, 0)
    if (list.length && total !== 100) return res.status(400).json({ message: `The weights add up to ${total}%. They must total exactly 100%.` })
    // Reported or verified milestones are evidence: they stay, with the same name and weight
    const kept = program.milestones.filter((m) => m.doneAt || m.verifiedAt)
    for (const k of kept) {
      const row = list.find((m) => m._id === String(k._id))
      if (!row || row.title !== k.title || row.weight !== k.weight) {
        return res.status(409).json({ message: `“${k.title}” is already ${k.verifiedAt ? 'verified' : 'reported done'}, so it stays with the same name and weight. Plan the others around it.` })
      }
    }
    const byId = Object.fromEntries(program.milestones.map((m) => [String(m._id), m]))
    program.milestones = list.map((m) => (m._id && byId[m._id] ? Object.assign(byId[m._id], { title: m.title, weight: m.weight }) : { title: m.title, weight: m.weight }))
    await program.save()
    await AuditLog.create({ user: req.user._id, action: 'PLAN_MILESTONES', details: `Milestones of “${program.title}”: ${list.map((m) => `${m.title} (${m.weight}%)`).join(', ') || 'none'}` })
    res.json({ message: 'Milestones saved.', program: await msPopulate(Program.findById(program._id)) })
  } catch (error) { serverError(res, error) }
}

// POST /api/programs/:id/milestones/:mid/done  { evidence, evidenceUrl? } — the responsible official
const reportMilestone = async (req, res) => {
  try {
    const program = await Program.findById(req.params.id)
    if (!program) return res.status(404).json({ message: 'Program not found' })
    if (!isChair(req.user) && !isSecretary(req.user) && !(await isResponsible(program, req.user))) return res.status(403).json({ message: NOT_YOURS })
    const m = program.milestones.id(req.params.mid)
    if (!m) return res.status(404).json({ message: 'Milestone not found.' })
    if (m.verifiedAt) return res.status(409).json({ message: 'This milestone is already verified.' })
    if (!['ongoing', 'implemented'].includes(normalizeStage(program.status))) return res.status(400).json({ message: 'Milestones are reported while the program is Ongoing or Completed.' })
    const evidence = typeof req.body.evidence === 'string' ? req.body.evidence.trim().slice(0, 1000) : ''
    const evidenceUrl = typeof req.body.evidenceUrl === 'string' && /^https:\/\//.test(req.body.evidenceUrl) ? req.body.evidenceUrl.slice(0, 500) : ''
    if (evidence.length < 10) return res.status(400).json({ message: 'Describe what shows it is done (at least 10 characters), e.g. the attendance sheet or the delivery receipt.' })
    Object.assign(m, { doneAt: new Date(), doneBy: req.user._id, evidence, evidenceUrl, returnedReason: '' })
    program.progressUpdates.push({ note: `Milestone reported done: ${m.title} (${m.weight}%). ${evidence}`, progress: null, status: '', postedBy: req.user._id, postedAt: new Date() })
    await program.save()
    if (!isChair(req.user)) {
      const heads = await User.find({ role: { $in: HEAD_ROLES }, isActive: true }).select('_id').lean()
      await Notification.insertMany(heads.map((h) => ({ user: h._id, type: 'MILESTONE_REPORTED', title: `Milestone to verify: ${program.title}`, message: `${m.title} (${m.weight}%) — ${evidence}`, link: '/admin/programs' }))).catch(() => {})
    }
    await AuditLog.create({ user: req.user._id, action: 'REPORT_MILESTONE', details: `Reported “${m.title}” (${m.weight}%) of “${program.title}” done: ${evidence.slice(0, 160)}` })
    res.json({ message: isChair(req.user) ? 'Reported. Verify it to count it in the progress.' : 'Reported. The SK Chairperson will verify it.', program: await msPopulate(Program.findById(program._id)) })
  } catch (error) { serverError(res, error) }
}

// PUT /api/programs/:id/milestones/:mid/verify  { decision: 'verify'|'return', reason? } — the Chairperson
const verifyMilestone = async (req, res) => {
  try {
    const program = await Program.findById(req.params.id)
    if (!program) return res.status(404).json({ message: 'Program not found' })
    const m = program.milestones.id(req.params.mid)
    if (!m) return res.status(404).json({ message: 'Milestone not found.' })
    if (!m.doneAt) return res.status(400).json({ message: 'This milestone has not been reported done.' })
    if (m.verifiedAt) return res.status(409).json({ message: 'This milestone is already verified.' })
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 500) : ''
    const verify = req.body.decision === 'verify'
    if (!verify && reason.length < 5) return res.status(400).json({ message: 'Say what is missing, so the official knows what to do.' })
    if (verify) Object.assign(m, { verifiedAt: new Date(), verifiedBy: req.user._id })
    else Object.assign(m, { doneAt: null, doneBy: null, returnedReason: reason })
    const pct = physicalProgress(program)
    program.progressUpdates.push({ note: verify ? `Milestone verified: ${m.title} (${m.weight}%). Physical progress: ${pct}%.` : `Milestone sent back: ${m.title}. ${reason}`, progress: null, status: '', postedBy: req.user._id, postedAt: new Date() })
    await program.save()
    await AuditLog.create({ user: req.user._id, action: verify ? 'VERIFY_MILESTONE' : 'RETURN_MILESTONE', details: `${verify ? 'Verified' : 'Sent back'} “${m.title}” of “${program.title}”${verify ? `; physical progress ${pct}%` : ` — ${reason}`}` })
    res.json({ message: verify ? `Verified. Physical progress: ${pct}%.` : 'Sent back to the official.', program: await msPopulate(Program.findById(program._id)) })
  } catch (error) { serverError(res, error) }
}

// DELETE /api/programs/:id/documents/:docId (a program) or /api/programs/:type/:id/documents/:docId
// A mistaken upload can be removed while it is not yet verified; a verified one is kept (replace it).
const deleteDocument = async (req, res) => {
  try {
    const type = req.params.type || 'program'
    const { owner } = await docOwner(type, req.params.id)
    if (!owner) return res.status(404).json({ message: 'Not found.' })
    const d = owner.documents.id(req.params.docId)
    if (!d) return res.status(404).json({ message: 'Document not found' })
    if (!isChair(req.user) && String(d.uploadedBy) !== String(req.user._id)) return res.status(403).json({ message: 'You can only remove documents you attached.' })
    if (d.status === 'verified' || d.status === 'superseded') return res.status(400).json({ message: 'A verified document is kept. Upload a corrected version instead (Replace).' })
    d.deleteOne()
    await owner.save()
    await AuditLog.create({ user: req.user._id, action: 'DELETE_PROGRAM_DOCUMENT', details: `Removed the unverified document "${d.name}" from "${owner.title}"` })
    res.json({ message: 'Document removed.', [type]: owner, program: type === 'program' ? owner : undefined })
  } catch (error) {
    serverError(res, error)
  }
}


const getPublicPrograms = async (req, res) => {
  try {
    const [programs, projects, activities, site] = await Promise.all([
      // Members see the programs meant for them: their sitio and sex (from their registration)
      Program.find({ ...VISIBLE, status: { $in: PUBLIC_STAGES }, ...audienceFilter(req.user) }).populate('organizer', 'firstName lastName').sort({ createdAt: -1 }).lean(),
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

    // Donations, grants and sponsors given for a program — acknowledged to members by name and
    // reason (the ISO evaluators). The barangay's own SK Fund is not listed per program.
    const gifts = await Fund.find({ isVoided: false, needsVerification: { $ne: true }, program: { $in: programs.map((g) => g._id) }, sourceType: { $ne: 'barangay_allocation' } })
      .select('program source sourceType amount purpose dateReceived').sort({ dateReceived: 1 }).lean()
    const giftsOf = {}
    for (const f of gifts) {
      (giftsOf[String(f.program)] ||= []).push({ source: f.source, sourceType: f.sourceType, purpose: f.purpose || '', date: f.dateReceived, ...(showBudgets ? { amount: money(f.amount) } : {}) })
    }

    const result = programs.map((g) => ({
      _id: g._id, title: g.title, description: g.description, category: (g.category === 'Other' && g.categoryOther) || g.category, status: normalizeStage(g.status),
      audience: audienceLabel(g),
      startDate: g.startDate, endDate: g.endDate,
      beneficiaryGroups: g.beneficiaryGroups || [], openAge: !!g.openAge,
      organizer: g.organizer ? `${g.organizer.firstName} ${g.organizer.lastName}` : '',
      targetBeneficiaries: g.targetBeneficiaries || '', beneficiaryCount: g.beneficiaryCount ?? null,
      // progress log, newest first (documents stay with the officers)
      updates: (g.progressUpdates || []).map((u) => ({ _id: u._id, note: u.note, status: u.status ? normalizeStage(u.status) : '', postedAt: u.postedAt })).reverse(),
      spent: spentProg[g._id.toString()] || 0,
      ...(showBudgets ? { budget: appropriationOf(g).total || money(g.totalBudget) } : {}),
      photos: safePhotos(g.photos),
      supporters: giftsOf[g._id.toString()] || [],
      projects: projByProgram[g._id.toString()] || [],
    }))

    res.json({ programs: result, showBudgets })
  } catch (e) {
    serverError(res, e)
  }
}

module.exports = {
  reviewDocument, replaceDocument,
  saveMilestones, reportMilestone, verifyMilestone, physicalProgress, statusError, backwardStage, backwardStatus,
  reviewStageRequest, getStageSuggestions,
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