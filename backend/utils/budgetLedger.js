// utils/budgetLedger.js
// One place for the budget arithmetic and rules, so programs, expenses and reports agree:
//   • a PPA's appropriation = its PS + MOOE + CO
//   • the year's appropriations may not exceed the Annual Budget's funds available
//   • Personal Services may not exceed 25% of the funds available
//   • an expense is approved only if it fits the remaining appropriation of its PPA and class
//   • an appropriation can't be cut below what is already spent from it
const mongoose = require('mongoose')
const Program = require('../models/Program')
const Expense = require('../models/Expense')
const AnnualBudget = require('../models/AnnualBudget')
const Fund = require('../models/Fund')
const { CLASS_KEYS, PS_CAP, appropriationOf, classOf } = require('../config/budget')

const round = (n) => Math.round((Number(n) || 0) * 100) / 100
const peso = (n) => `₱${round(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const oid = (v) => new mongoose.Types.ObjectId(String(v))
const COUNTS = { $ne: 'cancelled' }

// Approved (or pending) non-voided spending per program and class.
// Returns { [programId]: { ps, mooe, co, unclassified, total } }
const spendingByProgram = async ({ status = 'approved', programIds = null } = {}) => {
  const match = { status, isVoided: false, program: { $ne: null } }
  if (programIds) match.program = { $in: programIds.map(oid) }
  const rows = await Expense.aggregate([
    { $match: match },
    { $group: { _id: { program: '$program', cls: '$budgetClass' }, total: { $sum: '$amount' } } },
  ])
  const out = {}
  for (const r of rows) {
    const id = String(r._id.program)
    out[id] ||= { ps: 0, mooe: 0, co: 0, unclassified: 0, total: 0 }
    const key = CLASS_KEYS.includes(r._id.cls) ? r._id.cls : 'unclassified'
    out[id][key] = round(out[id][key] + r.total)
    out[id].total = round(out[id].total + r.total)
  }
  return out
}

// Sum of appropriations of a fiscal year's PPAs (cancelled ones don't count)
const appropriatedFor = async (fiscalYear, { exceptId = null } = {}) => {
  const q = { fiscalYear, status: COUNTS }
  if (exceptId) q._id = { $ne: oid(exceptId) }
  const programs = await Program.find(q).select('budget').lean()
  const sum = { ps: 0, mooe: 0, co: 0, total: 0 }
  for (const p of programs) {
    const a = appropriationOf(p)
    sum.ps += a.ps; sum.mooe += a.mooe; sum.co += a.co; sum.total += a.total
  }
  Object.keys(sum).forEach((k) => { sum[k] = round(sum[k]) })
  return sum
}

const availableOf = (ab) => round((ab?.beginningBalance || 0) + (ab?.tenPercentShare || 0) + (ab?.otherReceipts || 0))

// Can a PPA be saved with this appropriation? Returns an error message or null.
// next = { fiscalYear, budget, status }, programId = the program being edited (null when new)
const checkProgramBudget = async ({ next, programId = null }) => {
  const a = appropriationOf(next)
  // Not below what is already spent from each class
  if (programId) {
    const spent = (await spendingByProgram({ programIds: [programId] }))[String(programId)]
    if (spent) {
      for (const k of CLASS_KEYS) {
        if (spent[k] > a[k]) {
          return `${classOf(k).label} can't be lower than the ${peso(spent[k])} already spent from it.`
        }
      }
      if (spent.unclassified && spent.total > a.total) {
        return `The total appropriation can't be lower than the ${peso(spent.total)} already spent.`
      }
    }
  }
  if (next.status === 'cancelled' || !next.fiscalYear) return null

  // Within the year's Annual Budget, when it has been set
  const ab = await AnnualBudget.findOne({ fiscalYear: next.fiscalYear }).lean()
  if (!ab) return null
  const available = availableOf(ab)
  const others = await appropriatedFor(next.fiscalYear, { exceptId: programId })
  const total = round(others.total + a.total)
  if (total > available) {
    return `This would appropriate ${peso(total)} for FY ${next.fiscalYear}, more than the ${peso(available)} available in the Annual Budget (${peso(Math.max(0, available - others.total))} left to appropriate).`
  }
  const ps = round(others.ps + a.ps)
  const cap = round(available * PS_CAP)
  if (ps > cap) {
    return `Personal Services for FY ${next.fiscalYear} would total ${peso(ps)}, over the 25% limit of ${peso(cap)}.`
  }
  return null
}

// Can the Annual Budget be set to these figures? (not below what the year already appropriates)
const checkAnnualBudget = async (fiscalYear, figures) => {
  const available = availableOf(figures)
  const app = await appropriatedFor(fiscalYear)
  if (app.total > available) {
    return `FY ${fiscalYear} PPAs already appropriate ${peso(app.total)} — the funds available can't be lower than that.`
  }
  if (app.ps > round(available * PS_CAP)) {
    return `FY ${fiscalYear} PPAs already appropriate ${peso(app.ps)} for Personal Services — over 25% of ${peso(available)}.`
  }
  return null
}

// Can this expense be approved? It must be classified, charged to a PPA, and fit the
// PPA's remaining appropriation for its class. Returns an error message or null.
const checkExpenseFits = async (expense) => {
  if (!CLASS_KEYS.includes(expense.budgetClass)) return 'Choose the object of expenditure (PS, MOOE or CO) before approving.'
  if (!expense.program) return 'Charge this expense to a PPA before approving — every disbursement must come from an appropriation.'
  const program = await Program.findById(expense.program).select('title budget status').lean()
  if (!program) return 'The PPA of this expense no longer exists. Link it to another PPA first.'
  if (program.status === 'cancelled') return `“${program.title}” is cancelled — charge this expense to another PPA.`
  const a = appropriationOf(program)
  const spent = (await spendingByProgram({ programIds: [program._id] }))[String(program._id)] || { ps: 0, mooe: 0, co: 0, total: 0 }
  const cls = expense.budgetClass
  const left = round(a[cls] - spent[cls])
  if (expense.amount > left) {
    const label = classOf(cls).label.replace(/ \(.*\)$/, '')
    return a[cls] === 0
      ? `“${program.title}” has no ${label} appropriation. Add it to the PPA's budget (realignment) before approving.`
      : `This is ${peso(expense.amount)} but “${program.title}” has only ${peso(Math.max(0, left))} of ${label} left. Increase the PPA's appropriation first (realignment).`
  }
  return null
}

// The year at a glance: funds available, appropriations (by class), unappropriated balance,
// PS share, and approved / pending spending of the year's PPAs.
const annualSummary = async (fiscalYear) => {
  // Money actually received this year (Funds & Expenses), dated in the fiscal year (Philippine time).
  // The Annual Budget is the plan; this is the cash that has arrived against it.
  const start = new Date(`${fiscalYear}-01-01T00:00:00+08:00`)
  const end = new Date(`${fiscalYear + 1}-01-01T00:00:00+08:00`)
  const [ab, app, programs, receivedRows] = await Promise.all([
    AnnualBudget.findOne({ fiscalYear }).populate('updatedBy', 'firstName lastName').lean(),
    appropriatedFor(fiscalYear),
    Program.find({ fiscalYear, status: COUNTS }).select('_id').lean(),
    Fund.aggregate([
      { $match: { isVoided: false, dateReceived: { $gte: start, $lt: end } } },
      { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]),
  ])
  const ids = programs.map((p) => String(p._id))
  const [spent, pending] = ids.length
    ? await Promise.all([spendingByProgram({ programIds: ids }), spendingByProgram({ status: 'pending', programIds: ids })])
    : [{}, {}]
  const add = (rows) => Object.values(rows).reduce((s, r) => {
    CLASS_KEYS.forEach((k) => { s[k] = round(s[k] + r[k]) })
    s.unclassified = round(s.unclassified + (r.unclassified || 0))
    s.total = round(s.total + r.total)
    return s
  }, { ps: 0, mooe: 0, co: 0, unclassified: 0, total: 0 })
  const available = ab ? availableOf(ab) : null
  const spentSum = add(spent)
  return {
    fiscalYear,
    annualBudget: ab ? {
      _id: ab._id, beginningBalance: ab.beginningBalance || 0, tenPercentShare: ab.tenPercentShare || 0,
      otherReceipts: ab.otherReceipts || 0, status: ab.status, approvedAt: ab.approvedAt,
      document: ab.document?.url ? ab.document : null, notes: ab.notes || '',
      updatedAt: ab.updatedAt, updatedBy: ab.updatedBy ? `${ab.updatedBy.firstName} ${ab.updatedBy.lastName}` : '',
    } : null,
    available,
    appropriated: app,
    unappropriated: available == null ? null : round(available - app.total),
    psCap: available == null ? null : round(available * PS_CAP),
    psShare: available ? round((app.ps / available) * 100) : null,
    spent: spentSum,
    pending: add(pending),
    // what is left of the year's money once spending is counted (the SK's "ending balance")
    endingBalance: available == null ? null : round(available - spentSum.total),
    programs: ids.length,
    received: round(receivedRows[0]?.total || 0),
    receivedCount: receivedRows[0]?.count || 0,
  }
}

module.exports = {
  spendingByProgram, appropriatedFor, availableOf, checkProgramBudget, checkAnnualBudget,
  checkExpenseFits, annualSummary, round, peso,
}
