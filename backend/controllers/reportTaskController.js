// controllers/reportTaskController.js — who prepares which report, assigned by the Chairperson
const mongoose = require('mongoose')
const ReportTask = require('../models/ReportTask')
const User = require('../models/User')
const Notification = require('../models/Notification')
const AuditLog = require('../models/AuditLog')
const serverError = require('../utils/serverError')

const HEAD = ['admin', 'sk_chairperson']
// Officers who prepare the SK's plans and reports (the Secretary is the usual "Prepared by")
// Who prepares each report (team, 2026-11-30): the SK Treasurer prepares the Annual Budget, the Fund
// Utilization report, the ABYIP and the CBYDP; the SK Secretary's only report is the Accomplishment Report.
// Who may be given each task: Programs & Projects go to the SK Secretary; Meetings & Events and
// Announcements to the SK Secretary or a specific SK Member (SK Members also create and edit events)
const PREPARER_FOR = { annual_budget: ['sk_treasurer'], utilization: ['sk_treasurer'], abyip: ['sk_treasurer'], cbydp: ['sk_treasurer'],
  accomplishment_report: ['sk_secretary'],
  programs: ['sk_secretary'], events: ['sk_secretary', 'sk_kagawad'], announcements: ['sk_secretary', 'sk_kagawad'] }
const PREPARER_LABEL = { annual_budget: 'the SK Treasurer', utilization: 'the SK Treasurer', abyip: 'the SK Treasurer', cbydp: 'the SK Treasurer',
  accomplishment_report: 'the SK Secretary',
  programs: 'the SK Secretary', events: 'the SK Secretary or an SK Member', announcements: 'the SK Secretary or an SK Member' }
const LABEL = { annual_budget: 'Annual Budget', utilization: 'Fund Utilization report', abyip: 'ABYIP', cbydp: 'CBYDP',
  accomplishment_report: 'Accomplishment Report',
  programs: 'Programs & Projects', events: 'Meetings & Events', announcements: 'Announcements' }
const TASKS = ['programs', 'events', 'announcements'] // work on a page, not a report to prepare
const PAGE = { programs: '/sk/programs', events: '/sk/meetings', announcements: '/sk/announcements' }
const isId = (v) => typeof v === 'string' && mongoose.Types.ObjectId.isValid(v)
const name = (u) => `${u.firstName} ${u.lastName}`

// GET /api/finance/report-tasks — the Chairperson sees all; officers see theirs
const listTasks = async (req, res) => {
  try {
    const q = HEAD.includes(req.user.role) ? {} : { assignedTo: req.user._id }
    const tasks = await ReportTask.find(q).sort({ status: -1, dueDate: 1, createdAt: -1 }).limit(100)
      .populate('assignedTo', 'firstName lastName role').populate('createdBy', 'firstName lastName').lean()
    res.json({ tasks, labels: LABEL })
  } catch (e) { serverError(res, e) }
}

// POST /api/finance/report-tasks { kind, fiscalYear, assignedTo, dueDate?, note? } — Chairperson
const createTask = async (req, res) => {
  try {
    const kind = ReportTask.KINDS.includes(req.body.kind) ? req.body.kind : null
    const fiscalYear = Number(req.body.fiscalYear)
    if (!kind) return res.status(400).json({ message: 'Choose the report.' })
    if (!Number.isInteger(fiscalYear) || fiscalYear < 2000 || fiscalYear > 2100) return res.status(400).json({ message: 'Choose the fiscal year.' })
    if (!isId(req.body.assignedTo)) return res.status(400).json({ message: 'Choose who prepares it.' })
    const who = await User.findOne({ _id: req.body.assignedTo, role: { $in: PREPARER_FOR[kind] }, isActive: true }).select('firstName lastName role')
    if (!who) return res.status(400).json({ message: TASKS.includes(kind) ? `${LABEL[kind]} can be assigned to ${PREPARER_LABEL[kind]}.` : `The ${LABEL[kind]} is prepared by ${PREPARER_LABEL[kind]}.` })
    if (TASKS.includes(kind) && String(req.body.note || '').trim().length < 5) return res.status(400).json({ message: 'Write what needs to be done.' })
    let dueDate = null
    if (req.body.dueDate) {
      dueDate = new Date(req.body.dueDate)
      if (Number.isNaN(dueDate.getTime())) return res.status(400).json({ message: 'Enter a valid due date.' })
    }
    const task = await ReportTask.create({ kind, fiscalYear, assignedTo: who._id, dueDate, note: String(req.body.note || '').trim().slice(0, 500), createdBy: req.user._id })
    const what = TASKS.includes(kind) ? LABEL[kind] : `${LABEL[kind]} FY ${fiscalYear}`
    if (String(who._id) !== String(req.user._id)) {
      await Notification.create({
        user: who._id, type: 'REPORT_ASSIGNED', title: TASKS.includes(kind) ? `Task: ${what}` : `Prepare the ${what}`,
        message: `${name(req.user)} assigned it to you${dueDate ? `, due ${dueDate.toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' })}` : ''}.${task.note ? ` ${task.note}` : ''}`,
        link: PAGE[kind] || '/sk/reports',
      }).catch(() => {})
    }
    await AuditLog.create({ user: req.user._id, action: 'ASSIGN_REPORT', details: `${name(req.user)} assigned the ${what} to ${name(who)}` })
    res.status(201).json({ message: `Assigned to ${name(who)}.`, task })
  } catch (e) { serverError(res, e) }
}

// PUT /api/finance/report-tasks/:id/done — the assignee (or the Chairperson) marks it done
const markDone = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Assignment not found.' })
    const task = await ReportTask.findById(req.params.id)
    if (!task) return res.status(404).json({ message: 'Assignment not found.' })
    if (!HEAD.includes(req.user.role) && String(task.assignedTo) !== String(req.user._id)) return res.status(403).json({ message: 'This report is assigned to someone else.' })
    task.status = 'done'
    task.doneAt = new Date()
    await task.save()
    await AuditLog.create({ user: req.user._id, action: 'REPORT_DONE', details: `${name(req.user)} marked the ${LABEL[task.kind]} FY ${task.fiscalYear} as prepared` })
    res.json({ message: 'Marked as done.', task })
  } catch (e) { serverError(res, e) }
}

// DELETE /api/finance/report-tasks/:id — Chairperson cancels an assignment
const cancelTask = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Assignment not found.' })
    const task = await ReportTask.findByIdAndDelete(req.params.id).populate('assignedTo', 'firstName lastName')
    if (!task) return res.status(404).json({ message: 'Assignment not found.' })
    await AuditLog.create({ user: req.user._id, action: 'CANCEL_REPORT_ASSIGNMENT', details: `${name(req.user)} cancelled the ${LABEL[task.kind]} FY ${task.fiscalYear} assignment${task.assignedTo ? ` of ${name(task.assignedTo)}` : ''}` })
    res.json({ message: 'Assignment cancelled.' })
  } catch (e) { serverError(res, e) }
}

module.exports = { listTasks, createTask, markDone, cancelTask, HEAD }
