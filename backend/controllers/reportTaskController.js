// controllers/reportTaskController.js — who prepares which report, assigned by the Chairperson
const mongoose = require('mongoose')
const ReportTask = require('../models/ReportTask')
const User = require('../models/User')
const Notification = require('../models/Notification')
const AuditLog = require('../models/AuditLog')
const serverError = require('../utils/serverError')

const HEAD = ['admin', 'sk_chairperson']
// Officers who prepare the SK's plans and reports (the Secretary is the usual "Prepared by")
// Who prepares each report: the budget reports are the SK Treasurer's, the plans (ABYIP, CBYDP) the SK Secretary's
const PREPARER_FOR = { annual_budget: 'sk_treasurer', utilization: 'sk_treasurer', abyip: 'sk_secretary', cbydp: 'sk_secretary' }
const PREPARER_LABEL = { sk_treasurer: 'SK Treasurer', sk_secretary: 'SK Secretary' }
const LABEL = { annual_budget: 'Annual Budget', utilization: 'Fund Utilization report', abyip: 'ABYIP', cbydp: 'CBYDP' }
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
    const role = PREPARER_FOR[kind]
    const who = await User.findOne({ _id: req.body.assignedTo, role, isActive: true }).select('firstName lastName role')
    if (!who) return res.status(400).json({ message: `The ${LABEL[kind]} is prepared by the ${PREPARER_LABEL[role]}.` })
    let dueDate = null
    if (req.body.dueDate) {
      dueDate = new Date(req.body.dueDate)
      if (Number.isNaN(dueDate.getTime())) return res.status(400).json({ message: 'Enter a valid due date.' })
    }
    const task = await ReportTask.create({ kind, fiscalYear, assignedTo: who._id, dueDate, note: String(req.body.note || '').trim().slice(0, 500), createdBy: req.user._id })
    const what = `${LABEL[kind]} FY ${fiscalYear}`
    if (String(who._id) !== String(req.user._id)) {
      await Notification.create({
        user: who._id, type: 'REPORT_ASSIGNED', title: `Prepare the ${what}`,
        message: `${name(req.user)} assigned it to you${dueDate ? `, due ${dueDate.toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' })}` : ''}.${task.note ? ` ${task.note}` : ''}`,
        link: '/sk/reports',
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
