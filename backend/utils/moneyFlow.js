// utils/moneyFlow.js
// Where the year's money stands, for the year and for each program:
//   allocated   = the program's budget (PS + MOOE + CO)
//   obligated   = spent: approved expenses charged to it. An approved expense is spent and paid; there
//                 is no separate payment step (the team, 2026-11-29)
//   uncommitted = left: allocated − spent
// The year's expenses are the same set every page counts (budgetLedger.yearExpenseMatch): those
// charged to the year's programs, cancelled ones included (a program cancelled after approval keeps
// its whole budget for the year; one cancelled while Proposed keeps only what was spent), and those
// not charged to a program that were approved in the year. The last are in the totals and in
// total.notCharged, never in a program row.
// Every percentage is given with what it is a percentage of (its denominator). Also returns the
// mismatches between saved totals and records.
//   budget   = the approved Annual Budget's funds available; unallocated = that − allocated. Null while
//              not approved.
//   monthly  = spending per month of the year (Manila time), by approval date
//   progress = per program, its physical progress (utils/progress.js): completed activities, its
//              projects weighted by their budget; verified milestones only when it has no projects;
//              null when there is nothing to measure. Never from money.
const Program = require('../models/Program')
const Expense = require('../models/Expense')
const money = require('./money')
const AnnualBudget = require('../models/AnnualBudget')
const { normalizeStage } = require('../config/budget')
const { availableOf, yearExpenseMatch, keptOf } = require('./budgetLedger')
const { progressOfPrograms } = require('./progress')

// year and month (1–12) of a date in the Philippines
const ymOf = (d) => { const s = new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }); return [Number(s.slice(0, 4)), Number(s.slice(5, 7))] }

const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null)
// a percentage that always carries its base
const share = (part, whole, of) => ({ value: pct(part, whole), of, base: money.round(whole) })

const moneyFlow = async (fiscalYear) => {
  // every program of the year; a cancelled one stays listed while it still holds money (see keptOf)
  const programs = await Program.find({ fiscalYear }).select('title status statusHistory budget milestones endDate').lean()
  const expenses = await Expense.find(await yearExpenseMatch(fiscalYear)).select('program amount budgetClass approvedAt dateSpent').lean()
  const cancelledSpent = {}
  for (const e of expenses) {
    const p = e.program && programs.find((x) => String(x._id) === String(e.program))
    if (!p || p.status !== 'cancelled') continue
    const r = (cancelledSpent[String(p._id)] ||= { ps: 0, mooe: 0, co: 0, unclassified: 0, total: 0 })
    const k = ['ps', 'mooe', 'co'].includes(e.budgetClass) ? e.budgetClass : 'unclassified'
    r[k] = money.add(r[k], e.amount); r.total = money.add(r.total, e.amount)
  }
  const kept = (p) => keptOf(p, cancelledSpent[String(p._id)]).total
  const prog = await progressOfPrograms(programs)
  const rows = Object.fromEntries(programs.filter((p) => p.status !== 'cancelled' || kept(p) > 0).map((p) => [String(p._id), {
    _id: p._id, title: p.title, stage: normalizeStage(p.status),
    allocated: kept(p), obligated: 0,
    progress: prog[String(p._id)].pct,
    progressBasis: prog[String(p._id)].basis,
    endDate: p.endDate || null,
  }]))
  const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, obligated: 0 }))
  let outsideYear = 0 // amounts dated in another year (e.g. approved in January for last year's programs)
  const put = (d, field, amount) => {
    if (!d || !amount) return
    const [y, m] = ymOf(d)
    if (y !== fiscalYear) { outsideYear = money.add(outsideYear, amount); return }
    months[m - 1][field] = money.add(months[m - 1][field], amount)
  }
  // approved expenses not charged to any program: part of the year's spending, shown on their own
  const notCharged = { obligated: 0 }
  for (const e of expenses) {
    const r = e.program ? rows[String(e.program)] : notCharged
    if (!r) continue
    r.obligated = money.add(r.obligated, e.amount)
    put(e.approvedAt || e.dateSpent, 'obligated', e.amount)
  }
  const finish = (r) => ({
    ...r,
    uncommitted: money.sub(r.allocated, r.obligated),
    obligatedPct: share(r.obligated, r.allocated, 'allocated'),
    over: r.obligated > r.allocated,
  })
  const list = Object.values(rows).map(finish).sort((a, b) => b.allocated - a.allocated)
  const progTotal = finish({
    allocated: money.sum(list.map((r) => r.allocated)), obligated: money.sum(list.map((r) => r.obligated)),
  })
  // the year's totals include the spending not charged to a program; what is left of the programs'
  // allocations (uncommitted) is about the programs only
  const total = {
    ...finish({ allocated: progTotal.allocated, obligated: money.add(progTotal.obligated, notCharged.obligated) }),
    uncommitted: progTotal.uncommitted,
    notCharged,
  }
  let mismatches = 0
  try { mismatches = (await require('./reconcile').findDrift()).length } catch { mismatches = null }
  const ab = await AnnualBudget.findOne({ fiscalYear }).select('status beginningBalance tenPercentShare otherReceipts supplements').lean()
  const approvedBudget = ab?.status === 'approved' ? availableOf(ab) : null
  const budget = {
    status: ab?.status || 'none',
    approved: approvedBudget,
    unallocated: approvedBudget == null ? null : money.sub(approvedBudget, total.allocated),
    obligatedOfBudget: share(total.obligated, approvedBudget || 0, 'approved budget'),
  }
  return { fiscalYear, total, programs: list, mismatches, budget, monthly: months, outsideYear }
}

module.exports = { moneyFlow, share }
