// utils/moneyFlow.js
// Where the year's money stands (audit Phase 8; master prompt Part 16 as summarised in
// docs/IMPROVEMENT_ROADMAP.md): for the year and for each program,
//   allocated  = the program's appropriation (PS + MOOE + CO)
//   obligated  = approved expenses charged to it (paid or not)
//   disbursed  = amounts actually paid (Disbursement Vouchers); an expense approved before payments
//                were tracked counts as paid
//   unpaid     = obligated − disbursed
//   uncommitted = allocated − obligated
// Every percentage is given with what it is a percentage of (its denominator), so no figure is shown
// without saying "of what". Also returns the mismatches between saved totals and records.
// Added for the dashboards' charts (docs/UI_VISUALIZATION_PLAN.md, read-only, no stored data):
//   budget   = the approved Annual Budget's funds available (beginning balance + 10% share + other
//              receipts + applied supplements); unallocated = that − allocated. Null while not approved.
//   monthly  = per month of the year (Manila time): obligated by approval date, disbursed by payment
//              date (an expense approved before payments were tracked: its approval date)
//   progress = per program, the verified milestones' weight (physical, never from money); null when
//              the program has no milestones
const Program = require('../models/Program')
const Expense = require('../models/Expense')
const money = require('./money')
const AnnualBudget = require('../models/AnnualBudget')
const { appropriationOf, normalizeStage } = require('../config/budget')
const { availableOf } = require('./budgetLedger')

// year and month (1–12) of a date in the Philippines
const ymOf = (d) => { const s = new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }); return [Number(s.slice(0, 4)), Number(s.slice(5, 7))] }

const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null)
// a percentage that always carries its base
const share = (part, whole, of) => ({ value: pct(part, whole), of, base: money.round(whole) })

const moneyFlow = async (fiscalYear) => {
  const programs = await Program.find({ fiscalYear, status: { $ne: 'cancelled' } }).select('title status budget milestones endDate').lean()
  const ids = programs.map((p) => p._id)
  const expenses = ids.length
    ? await Expense.find({ program: { $in: ids }, status: 'approved', isVoided: false }).select('program amount paymentTracked payments approvedAt dateSpent').lean()
    : []
  const rows = Object.fromEntries(programs.map((p) => [String(p._id), {
    _id: p._id, title: p.title, stage: normalizeStage(p.status), allocated: appropriationOf(p).total, obligated: 0, disbursed: 0,
    progress: (p.milestones || []).length ? (p.milestones || []).reduce((s, m) => s + (m.verifiedAt ? m.weight : 0), 0) : null,
    endDate: p.endDate || null,
  }]))
  const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, obligated: 0, disbursed: 0 }))
  let outsideYear = 0 // amounts dated in another year (e.g. paid in January for last year's programs)
  const put = (d, field, amount) => {
    if (!d || !amount) return
    const [y, m] = ymOf(d)
    if (y !== fiscalYear) { outsideYear = money.add(outsideYear, amount); return }
    months[m - 1][field] = money.add(months[m - 1][field], amount)
  }
  for (const e of expenses) {
    const r = rows[String(e.program)]
    if (!r) continue
    r.obligated = money.add(r.obligated, e.amount)
    const paid = e.paymentTracked === true ? money.sum((e.payments || []).filter((p) => !p.voided).map((p) => p.amount)) : e.amount
    r.disbursed = money.add(r.disbursed, paid)
    const approved = e.approvedAt || e.dateSpent
    put(approved, 'obligated', e.amount)
    if (e.paymentTracked === true) (e.payments || []).filter((p) => !p.voided).forEach((p) => put(p.date, 'disbursed', p.amount))
    else put(approved, 'disbursed', e.amount)
  }
  const finish = (r) => ({
    ...r,
    unpaid: money.sub(r.obligated, r.disbursed),
    uncommitted: money.sub(r.allocated, r.obligated),
    obligatedPct: share(r.obligated, r.allocated, 'allocated'),
    disbursedPct: share(r.disbursed, r.obligated, 'obligated'),
    over: r.obligated > r.allocated,
  })
  const list = Object.values(rows).map(finish).sort((a, b) => b.allocated - a.allocated)
  const total = finish({
    allocated: money.sum(list.map((r) => r.allocated)), obligated: money.sum(list.map((r) => r.obligated)), disbursed: money.sum(list.map((r) => r.disbursed)),
  })
  let mismatches = 0
  try { mismatches = (await require('./reconcile').findDrift()).length } catch { mismatches = null }
  const ab = await AnnualBudget.findOne({ fiscalYear }).select('status beginningBalance tenPercentShare otherReceipts supplements').lean()
  const approvedBudget = ab?.status === 'approved' ? availableOf(ab) : null
  const budget = {
    status: ab?.status || 'none',
    approved: approvedBudget,
    unallocated: approvedBudget == null ? null : money.sub(approvedBudget, total.allocated),
    obligatedOfBudget: share(total.obligated, approvedBudget || 0, 'approved budget'),
    disbursedOfBudget: share(total.disbursed, approvedBudget || 0, 'approved budget'),
  }
  return { fiscalYear, total, programs: list, mismatches, budget, monthly: months, outsideYear }
}

module.exports = { moneyFlow, share }
