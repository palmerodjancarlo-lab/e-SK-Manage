// controllers/registerController.js — finance registers for a fiscal year (Phase 8): obligations,
// disbursements, donations and budget adjustments, as plain rows the screens print and export.
// Read-only; figures come straight from the records.
const Expense = require('../models/Expense')
const Donation = require('../models/Donation')
const BudgetAdjustment = require('../models/BudgetAdjustment')
const Program = require('../models/Program')
const serverError = require('../utils/serverError')
const money = require('../utils/money')
const { accountOf } = require('../config/budget')

const name = (u) => (u?.firstName ? `${u.firstName} ${u.lastName}` : '')
const inYear = (d, y) => d && Number(new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }).slice(0, 4)) === y
const paidOf = (e) => (e.paymentTracked === true ? money.sum((e.payments || []).filter((p) => !p.voided).map((p) => p.amount)) : e.amount)

const REGISTERS = {
  // approved expenses charged to the year's programs (or approved in the year)
  obligations: async (y) => {
    const progs = await Program.find({ fiscalYear: y }).select('_id').lean()
    const list = await Expense.find({ status: 'approved', isVoided: false, $or: [{ program: { $in: progs.map((p) => p._id) } }, { approvedAt: { $gte: new Date(`${y}-01-01T00:00:00+08:00`), $lt: new Date(`${y + 1}-01-01T00:00:00+08:00`) } }] })
      .populate('program', 'title').populate('approvedBy recordedBy', 'firstName lastName').sort({ approvedAt: 1 }).lean()
    return list.map((e) => {
      const paid = paidOf(e)
      return {
        date: e.approvedAt || e.dateSpent, title: e.title, program: e.program?.title || '', account: e.objectCode ? (accountOf(e.objectCode)?.title || e.objectCode) : '',
        cls: e.budgetClass, vendor: e.vendor || '', amount: e.amount, paid, unpaid: money.sub(e.amount, paid),
        status: e.paymentTracked !== true ? 'Counted as paid (before payments were tracked)' : money.sub(e.amount, paid) === 0 ? 'Paid' : paid > 0 ? 'Partly paid' : 'Unpaid',
        recordedBy: name(e.recordedBy), approvedBy: name(e.approvedBy),
      }
    })
  },
  // every payment made in the year, by Disbursement Voucher
  disbursements: async (y) => {
    const list = await Expense.find({ paymentTracked: true, 'payments.0': { $exists: true } }).populate('program', 'title').populate('payments.paidBy', 'firstName lastName').lean()
    return list.flatMap((e) => (e.payments || []).filter((p) => inYear(p.date, y)).map((p) => ({
      date: p.date, dvNumber: p.dvNumber, mode: p.mode, reference: p.reference || '', payee: p.payee || e.vendor || '', title: e.title, program: e.program?.title || '',
      amount: p.amount, status: p.voided ? `Voided: ${p.voidReason}` : 'Paid', paidBy: name(p.paidBy),
    }))).sort((a, b) => new Date(a.date) - new Date(b.date))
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
  adjustments: async (y) => {
    const list = await BudgetAdjustment.find({ fiscalYear: y }).populate('lines.fromProgram lines.toProgram', 'title').populate('requestedBy', 'firstName lastName').sort({ createdAt: 1 }).lean()
    return list.map((a) => ({
      date: a.createdAt, type: a.type === 'supplemental' ? 'Supplemental budget' : 'Realignment',
      lines: a.lines.map((l) => `${l.fromProgram ? `${l.fromProgram.title} (${l.fromClass}) → ` : ''}${l.toProgram?.title} (${l.toClass}): ${l.amount}`).join('; '),
      amount: money.sum(a.lines.map((l) => l.amount)), reason: a.reason, resolution: a.skDecision?.resolutionNumber || '', review: a.review?.result || '',
      status: a.status, requestedBy: name(a.requestedBy), appliedAt: a.applied?.at || null,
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
    const amountKey = { obligations: 'amount', disbursements: 'amount', donations: 'value', adjustments: 'amount' }[req.params.type]
    const counted = req.params.type === 'disbursements' ? rows.filter((r) => r.status === 'Paid') : req.params.type === 'donations' ? rows.filter((r) => r.status === 'accepted') : req.params.type === 'adjustments' ? rows.filter((r) => r.status === 'applied') : rows
    res.json({ type: req.params.type, fiscalYear: y, rows, total: money.sum(counted.map((r) => r[amountKey] || 0)), totalNote: { obligations: 'all approved', disbursements: 'not voided', donations: 'accepted only', adjustments: 'applied only' }[req.params.type] })
  } catch (error) { serverError(res, error) }
}

module.exports = { getRegister, REGISTERS }
