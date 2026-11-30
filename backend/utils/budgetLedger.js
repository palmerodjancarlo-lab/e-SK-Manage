// utils/budgetLedger.js
// One place for the budget arithmetic and rules, so programs, expenses and reports agree:
//   • a PPA's appropriation = its PS + MOOE + CO
//   • the year's appropriations may not exceed the Annual Budget's funds available
//   • Personal Services may not exceed 25% of the SK fund, the training fund 15% (the base is a setting)
//   • every amount is added in whole centavos (utils/money.js)
//   • an expense is approved only if it fits the remaining appropriation of its PPA and class
//   • an appropriation can't be cut below what is already spent from it
const money = require('../utils/money') // sums in whole centavos (audit F-20)
const mongoose = require('mongoose')
const Program = require('../models/Program')
const Expense = require('../models/Expense')
const AnnualBudget = require('../models/AnnualBudget')
const Fund = require('../models/Fund')
const Setting = require('../models/Setting')
const Project = require('../models/Project')
const Activity = require('../models/Activity')
const { cancelledError } = require('./cancelledOn')
const { CLASS_KEYS, PS_CAP, TRAINING_CAP, appropriationOf, classOf, normalizeStage } = require('../config/budget')

const { round, add, sub, pct } = money
const peso = (n) => `₱${round(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const oid = (v) => new mongoose.Types.ObjectId(String(v))
const COUNTS = { $ne: 'cancelled' }

// Approved (or pending) non-voided spending per program and class.
// Returns { [programId]: { ps, mooe, co, unclassified, total } }
const spendingByProgram = async ({ status = 'approved', programIds = null } = {}) => {
  const match = { status, isVoided: false, program: { $ne: null } }
  if (programIds) match.program = { $in: programIds.map(oid) }
  const rows = await Expense.aggregate(money.cents([
    { $match: match },
    { $group: { _id: { program: '$program', cls: '$budgetClass' }, total: { $sum: '$amount' } } },
  ]))
  const out = {}
  for (const r of rows) {
    const id = String(r._id.program)
    out[id] ||= { ps: 0, mooe: 0, co: 0, unclassified: 0, total: 0 }
    const key = CLASS_KEYS.includes(r._id.cls) ? r._id.cls : 'unclassified'
    out[id][key] = add(out[id][key], r.total)
    out[id].total = add(out[id].total, r.total)
  }
  return out
}

// Sum of appropriations of a fiscal year's PPAs. The SK doesn't move money from one program to
// another during the year (SK Chairperson, 2026-11-29): a program cancelled after it was approved
// keeps its whole budget for the year, and what it didn't spend becomes savings at year end, for a
// later year's budget. Only a program cancelled while still Proposed (never approved) gives its
// budget back; anything spent from it still counts.
const appropriatedFor = async (fiscalYear, { exceptId = null } = {}) => {
  const q = { fiscalYear }
  if (exceptId) q._id = { $ne: oid(exceptId) }
  const programs = await Program.find(q).select('budget trainingFund status statusHistory').lean()
  const cancelled = programs.filter((p) => p.status === 'cancelled' && !wasApproved(p))
  const spentOf = cancelled.length ? await spendingByProgram({ programIds: cancelled.map((p) => p._id) }) : {}
  const sum = { ps: 0, mooe: 0, co: 0, total: 0, training: 0 }
  for (const p of programs) {
    const a = keptOf(p, spentOf[String(p._id)])
    for (const k of ['ps', 'mooe', 'co', 'total']) sum[k] = add(sum[k], a[k])
    if (p.trainingFund) sum.training = add(sum.training, a.total)
  }
  return sum
}

// Was this program ever approved (moved past Proposed)? From its status history; a cancelled
// program with no history (older records) counts as approved, so its money is not reused.
const wasApproved = (p) => {
  const h = p.statusHistory || []
  if (!h.length) return true
  return h.some((x) => x.to && x.to !== 'cancelled' && normalizeStage(x.to) !== 'proposed')
}

// The part of a program's appropriation that counts for the year: all of it, unless it was cancelled
// before being approved; then only what was spent from it (per class)
const keptOf = (p, spent) => {
  const a = appropriationOf(p)
  if (p.status !== 'cancelled' || wasApproved(p)) return a
  if (!spent) return { ps: 0, mooe: 0, co: 0, total: 0 }
  const k = { ps: Math.min(a.ps, spent.ps), mooe: Math.min(a.mooe, spent.mooe), co: Math.min(a.co, spent.co) }
  // spending not yet given a class is taken from what is left of the appropriation
  const rest = Math.max(0, Math.min(sub(a.total, add(k.ps, k.mooe, k.co)), spent.unclassified || 0))
  return { ...k, total: add(k.ps, k.mooe, k.co, rest) }
}

// The year's spending, counted the same way on every page (dashboard, Annual Budget, registers,
// members' budget page): expenses charged to that fiscal year's PPAs (cancelled ones too), and
// expenses not charged to any PPA that were approved in that year (or, if not yet approved, dated in it).
const yearRange = (y) => ({ $gte: new Date(`${y}-01-01T00:00:00+08:00`), $lt: new Date(`${y + 1}-01-01T00:00:00+08:00`) })
const notChargedIn = (y) => ({ program: null, $or: [{ approvedAt: yearRange(y) }, { approvedAt: null, dateSpent: yearRange(y) }] })
const yearExpenseMatch = async (fiscalYear, status = 'approved') => {
  const ids = (await Program.find({ fiscalYear }).select('_id').lean()).map((p) => p._id)
  return { status, isVoided: false, $or: [{ program: { $in: ids } }, notChargedIn(fiscalYear)] }
}

// Approved (or pending) spending of the year not charged to any PPA, per class
const notChargedSpending = async (fiscalYear, status = 'approved') => {
  const rows = await Expense.aggregate(money.cents([
    { $match: { status, isVoided: false, ...notChargedIn(fiscalYear) } },
    { $group: { _id: '$budgetClass', total: { $sum: '$amount' } } },
  ]))
  const out = { ps: 0, mooe: 0, co: 0, unclassified: 0, total: 0 }
  for (const r of rows) {
    const key = CLASS_KEYS.includes(r._id) ? r._id : 'unclassified'
    out[key] = add(out[key], r.total)
    out.total = add(out.total, r.total)
  }
  return out
}

// beginning balance + 10% share + other receipts + applied supplemental budgets
const availableOf = (ab) => add(ab?.beginningBalance || 0, ab?.tenPercentShare || 0, ab?.otherReceipts || 0, ...(ab?.supplements || []).map((s) => s.amount || 0))

// What the caps are taken from (audit F-36): all funds available (default) or the year's 10% share
const capBaseSetting = async () => (await Setting.findOne({ key: 'site' }).select('capBase').lean())?.capBase || 'available'
const capBaseOf = (ab, base) => (base === 'share' ? round(ab?.tenPercentShare || 0) : availableOf(ab))
const BASE_WORDS = { available: 'the funds available', share: 'the year’s 10% SK share' }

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
  const total = add(others.total, a.total)
  if (total > available) {
    return `This would appropriate ${peso(total)} for FY ${next.fiscalYear}, more than the ${peso(available)} available in the Annual Budget (${peso(Math.max(0, sub(available, others.total)))} left to appropriate).`
  }
  const baseKey = await capBaseSetting()
  const base = capBaseOf(ab, baseKey)
  const ps = add(others.ps, a.ps)
  const cap = pct(base, PS_CAP)
  if (ps > cap) {
    return `Personal Services for FY ${next.fiscalYear} would total ${peso(ps)}, over the 25% limit of ${peso(cap)} (25% of ${BASE_WORDS[baseKey]}).`
  }
  const training = add(others.training, next.trainingFund ? a.total : 0)
  const tCap = pct(base, TRAINING_CAP)
  if (next.trainingFund && training > tCap) {
    return `The mandatory and continuing training fund for FY ${next.fiscalYear} would total ${peso(training)}, over the 15% limit of ${peso(tCap)} (15% of ${BASE_WORDS[baseKey]}).`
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
  const baseKey = await capBaseSetting()
  const base = capBaseOf(figures, baseKey)
  if (app.ps > pct(base, PS_CAP)) {
    return `FY ${fiscalYear} PPAs already appropriate ${peso(app.ps)} for Personal Services — over 25% of ${BASE_WORDS[baseKey]} (${peso(base)}).`
  }
  if (app.training > pct(base, TRAINING_CAP)) {
    return `FY ${fiscalYear} training PPAs already appropriate ${peso(app.training)} — over 15% of ${BASE_WORDS[baseKey]} (${peso(base)}).`
  }
  return null
}

// Can this expense be approved? It must be classified, charged to a PPA, and fit the
// PPA's remaining appropriation for its class. Returns an error message or null.
const checkExpenseFits = async (expense) => {
  if (!CLASS_KEYS.includes(expense.budgetClass)) return 'Choose what was bought before approving (Charge to program → What was bought). It decides which part of the program’s budget pays for it.'
  if (!expense.program) return 'Charge this expense to a PPA before approving — every disbursement must come from an appropriation.'
  const program = await Program.findById(expense.program).select('title budget status statusHistory updatedAt').lean()
  if (!program) return 'The PPA of this expense no longer exists. Link it to another PPA first.'
  // A cancelled PPA takes only receipts dated on or before the day it was cancelled — money spent
  // before it stopped stays recorded where it was spent (team, 2026-11-30). A program cancelled
  // before it was ever approved had no money to spend.
  if (program.status === 'cancelled') {
    if (!wasApproved(program)) return `“${program.title}” was cancelled before it was approved, so no money can be charged to it.`
    const cErr = cancelledError(program, expense.dateSpent)
    if (cErr) return cErr
  }
  for (const [Model, ref] of [[Activity, expense.activity], [Project, expense.project]]) {
    if (!ref) continue
    const cErr = cancelledError(await Model.findById(ref).select('title status statusHistory updatedAt').lean(), expense.dateSpent)
    if (cErr) return cErr
  }
  // A proposal is not yet approved: no money is spent from it until the Chairperson moves it to Ongoing
  if (normalizeStage(program.status) === 'proposed') return `“${program.title}” is still Proposed. The Chairperson must approve it first (in Programs: attach the SK resolution or approved proposal, then move it to Ongoing) before money is spent from it.`
  const a = appropriationOf(program)
  const spent = (await spendingByProgram({ programIds: [program._id] }))[String(program._id)] || { ps: 0, mooe: 0, co: 0, total: 0 }
  const cls = expense.budgetClass
  const left = sub(a[cls], spent[cls])
  if (expense.amount > left) {
    const label = classOf(cls).label.replace(/ \(.*\)$/, '')
    return a[cls] === 0
      ? `“${program.title}” has no ${label} appropriation. Charge it to the part of the budget the program has, or add money to it with a supplemental budget (Annual Budget → Budget adjustments).`
      : `This is ${peso(expense.amount)} but “${program.title}” has only ${peso(Math.max(0, left))} of ${label} left. Money isn't moved from other programs; a supplemental budget (Annual Budget → Budget adjustments) can add to it.`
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
    Program.find({ fiscalYear }).select('_id status').lean(),
    Fund.aggregate(money.cents([
      { $match: { isVoided: false, needsVerification: { $ne: true }, dateReceived: { $gte: start, $lt: end } } },
      { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ])),
  ])
  const ids = programs.map((p) => String(p._id))
  const [spent, pending] = ids.length
    ? await Promise.all([spendingByProgram({ programIds: ids }), spendingByProgram({ status: 'pending', programIds: ids })])
    : [{}, {}]
  // spending not charged to a PPA still leaves the year's money
  const [freeSpent, freePending] = await Promise.all([notChargedSpending(fiscalYear), notChargedSpending(fiscalYear, 'pending')])
  if (freeSpent.total) spent._notCharged = freeSpent
  if (freePending.total) pending._notCharged = freePending
  const addRows = (rows) => Object.values(rows).reduce((s, r) => {
    CLASS_KEYS.forEach((k) => { s[k] = add(s[k], r[k]) })
    s.unclassified = add(s.unclassified, r.unclassified || 0)
    s.total = add(s.total, r.total)
    return s
  }, { ps: 0, mooe: 0, co: 0, unclassified: 0, total: 0 })
  const available = ab ? availableOf(ab) : null
  const baseKey = await capBaseSetting()
  const base = ab ? capBaseOf(ab, baseKey) : null
  const spentSum = addRows(spent)
  return {
    fiscalYear,
    annualBudget: ab ? {
      _id: ab._id, beginningBalance: ab.beginningBalance || 0, tenPercentShare: ab.tenPercentShare || 0,
      otherReceipts: ab.otherReceipts || 0, status: ab.status, approvedAt: ab.approvedAt,
      supplements: add(0, ...(ab.supplements || []).map((s) => s.amount || 0)), // applied supplemental budgets (audit F-13)
      resolution: ab.resolution?.number ? { number: ab.resolution.number, date: ab.resolution.date } : null,
      document: ab.document?.url ? ab.document : null, notes: ab.notes || '',
      updatedAt: ab.updatedAt, updatedBy: ab.updatedBy ? `${ab.updatedBy.firstName} ${ab.updatedBy.lastName}` : '',
    } : null,
    available,
    appropriated: app,
    unappropriated: available == null ? null : sub(available, app.total),
    capBase: baseKey,          // what the caps are taken from (audit F-36)
    capBaseAmount: base,
    psCap: base == null ? null : pct(base, PS_CAP),
    psShare: base ? Math.round((app.ps / base) * 10000) / 100 : null,
    trainingCap: base == null ? null : pct(base, TRAINING_CAP),
    trainingShare: base ? Math.round((app.training / base) * 10000) / 100 : null,
    spent: spentSum,
    pending: addRows(pending),
    // what is left of the year's money once spending is counted (the SK's "ending balance")
    endingBalance: available == null ? null : sub(available, spentSum.total),
    notCharged: freeSpent.total,   // part of spent: approved expenses not charged to any PPA
    programs: programs.filter((p) => p.status !== 'cancelled').length,
    received: round(receivedRows[0]?.total || 0),
    receivedCount: receivedRows[0]?.count || 0,
  }
}

// Keep the year's appropriations as approved (taken once; never changed afterwards)
const snapshotOriginal = async (fiscalYear) => {
  const ab = await AnnualBudget.findOne({ fiscalYear })
  if (!ab || ab.originalTakenAt) return ab
  const programs = await Program.find({ fiscalYear, status: COUNTS }).select('title budget').lean()
  ab.originalAppropriations = programs.map((p) => ({ program: p._id, title: p.title, ...appropriationOf(p) }))
  ab.originalTakenAt = new Date()
  await ab.save()
  return ab
}

module.exports = {
  spendingByProgram, appropriatedFor, availableOf, checkProgramBudget, checkAnnualBudget,
  checkExpenseFits, annualSummary, round, peso, capBaseSetting, snapshotOriginal,
  yearExpenseMatch, notChargedIn, notChargedSpending, keptOf, wasApproved,
}
