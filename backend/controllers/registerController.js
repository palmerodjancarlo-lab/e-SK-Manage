// controllers/registerController.js — Fund utilization for a fiscal year (was "finance registers"):
// the year's approved expenses and the donations, as plain rows the screens print and export.
// Read-only; figures come straight from the records.
const Expense = require('../models/Expense')
const Donation = require('../models/Donation')
const serverError = require('../utils/serverError')
const money = require('../utils/money')
const { accountOf } = require('../config/budget')
const { yearExpenseMatch } = require('../utils/budgetLedger')

const name = (u) => (u?.firstName ? `${u.firstName} ${u.lastName}` : '')

const REGISTERS = {
  // the year's approved expenses (the same set the dashboard and Annual Budget count): an approved
  // expense is spent and paid (no separate payment step, 2026-11-29)
  expenses: async (y) => {
    const list = await Expense.find(await yearExpenseMatch(y))
      .populate('program', 'title').populate('approvedBy recordedBy', 'firstName lastName').sort({ approvedAt: 1 }).lean()
    return list.map((e) => ({
      date: e.approvedAt || e.dateSpent, title: e.title, program: e.program?.title || 'Not charged to a program',
      account: e.objectCode ? (accountOf(e.objectCode)?.title || e.objectCode) : '', cls: e.budgetClass, vendor: e.vendor || '',
      receiptNumber: e.receiptNumber || '', amount: e.amount, recordedBy: name(e.recordedBy), approvedBy: name(e.approvedBy),
    }))
  },
  donations: async (y) => {
    const list = await Donation.find({ dateReceived: { $gte: new Date(`${y}-01-01T00:00:00+08:00`), $lt: new Date(`${y + 1}-01-01T00:00:00+08:00`) } }).populate('program', 'title').sort({ dateReceived: 1 }).lean()
    return list.map((d) => ({
      date: d.dateReceived, donor: d.donor.name, donorType: d.donor.type, kind: d.kind === 'cash' ? 'Cash' : 'In kind',
      what: d.kind === 'cash' ? '' : [d.quantity && `${d.quantity} ${d.unit || ''}`.trim(), d.description].filter(Boolean).join(' '),
      value: d.kind === 'cash' ? d.amount : d.estimatedValue, program: d.program?.title || '', condition: d.restriction || '',
      status: d.status, accepted: d.acceptance?.reference || '', acknowledged: d.acknowledgement?.reference || '', keptBy: d.custodian || '',
    }))
  },
}

// GET /api/finance/registers/:type?year=
const getRegister = async (req, res) => {
  try {
    const build = REGISTERS[req.params.type]
    if (!build) return res.status(404).json({ message: 'Unknown register.' })
    const y = Number(req.query.year) || Number(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }).slice(0, 4))
    const rows = await build(y)
    const amountKey = { expenses: 'amount', donations: 'value' }[req.params.type]
    const counted = req.params.type === 'donations' ? rows.filter((r) => r.status === 'accepted') : rows
    res.json({ type: req.params.type, fiscalYear: y, rows, total: money.sum(counted.map((r) => r[amountKey] || 0)), totalNote: { expenses: 'approved', donations: 'accepted only' }[req.params.type] })
  } catch (error) { serverError(res, error) }
}

module.exports = { getRegister, REGISTERS }
