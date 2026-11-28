// utils/statement.js
// The quarterly Statement of Actual Receipts and Expenditures (JMC No. 1 s. 2025 §4.3.6.2–4.3.6.3,
// Annex H "SK Budget Accountability Form No. 1"), worked out from the records (audit F-11, F-27).
//   I.   Beginning balance — the approved Annual Budget's beginning cash balance
//   II.  Receipts — verified funds received, by quarter: the 10% share of the barangay general fund
//        (funds recorded as barangay allocation), and other receipts by type
//   III. Expenditures — amounts actually PAID (Disbursement Vouchers, Phase 5), by expense class and
//        object of expenditure, by quarter. Expenses approved before payments were tracked count as
//        paid on the date they were approved.
// Estimates are the year's figures (the Annual Budget is yearly; quarterly estimates are not kept).
// To confirm with the HFTSK: that "actual" means disbursements, and where donations and grants go.
const Fund = require('../models/Fund')
const Expense = require('../models/Expense')
const AnnualBudget = require('../models/AnnualBudget')
const Program = require('../models/Program')
const money = require('./money')
const { accountOf, appropriationOf } = require('../config/budget')

const QUARTER_END = ['03-31', '06-30', '09-30', '12-31']
// which quarter (1–4) a date falls in, in the Philippines
const quarterOf = (d) => Math.floor((Number(new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }).slice(5, 7)) - 1) / 3) + 1
const yearOf = (d) => Number(new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }).slice(0, 4))
const CLASS_LABEL = { ps: 'Personal Services (PS)', mooe: 'Maintenance and Other Operating Expenses (MOOE)', co: 'Capital Outlay (CO)' }
const SOURCE_LABEL = { barangay_allocation: 'Ten percent (10%) of the General Fund of the Barangay', donation: 'Donations', grant: 'Grants', other: 'Other receipts' }

// a row: actual by quarter (only up to `quarter`), its total, the estimate, the variance
const row = (label, estimate, byQuarter, quarter) => {
  const actual = [1, 2, 3, 4].map((q) => (q <= quarter ? money.round(byQuarter[q] || 0) : null))
  const total = money.sum(actual.filter((x) => x !== null))
  const variance = estimate == null ? null : money.sub(estimate, total)
  return { label, estimate, actual, total, variance, variancePct: estimate ? Math.round((variance / estimate) * 10000) / 100 : null }
}

const buildStatement = async (fiscalYear, quarter) => {
  const start = new Date(`${fiscalYear}-01-01T00:00:00+08:00`)
  const end = new Date(`${fiscalYear}-${QUARTER_END[quarter - 1]}T23:59:59.999+08:00`)
  const [ab, funds, expenses, programs] = await Promise.all([
    AnnualBudget.findOne({ fiscalYear }).lean(),
    Fund.find({ isVoided: false, needsVerification: { $ne: true }, dateReceived: { $gte: start, $lte: end } }).select('sourceType amount dateReceived').lean(),
    Expense.find({ status: 'approved', isVoided: false }).select('amount budgetClass objectCode dateSpent approvedAt paymentTracked payments').lean(),
    Program.find({ fiscalYear, status: { $ne: 'cancelled' } }).select('budget').lean(),
  ])

  // II. receipts by source type and quarter
  const rec = {}
  for (const f of funds) {
    const k = f.sourceType || 'other'
    rec[k] = rec[k] || {}
    const q = quarterOf(f.dateReceived)
    rec[k][q] = money.add(rec[k][q] || 0, f.amount)
  }
  const receiptEstimate = { barangay_allocation: ab ? money.round(ab.tenPercentShare || 0) : null, other: ab ? money.round(ab.otherReceipts || 0) : null }
  const receipts = Object.keys({ barangay_allocation: 1, ...rec })
    .map((k) => row(SOURCE_LABEL[k] || SOURCE_LABEL.other, receiptEstimate[k] ?? null, rec[k] || {}, quarter))

  // III. money paid out, by class and object of expenditure, by quarter
  const paid = {} // cls -> object -> quarter -> amount
  const add = (cls, obj, date, amount) => {
    if (yearOf(date) !== fiscalYear || new Date(date) > end) return
    const c = cls || 'unclassified'
    paid[c] = paid[c] || {}
    paid[c][obj] = paid[c][obj] || {}
    const q = quarterOf(date)
    paid[c][obj][q] = money.add(paid[c][obj][q] || 0, amount)
  }
  for (const e of expenses) {
    const obj = e.objectCode ? (accountOf(e.objectCode)?.title || e.objectCode) : 'Not yet itemised'
    if (e.paymentTracked === true) for (const p of e.payments || []) { if (!p.voided) add(e.budgetClass, obj, p.date, p.amount) }
    else add(e.budgetClass, obj, e.approvedAt || e.dateSpent, e.amount)
  }
  const app = { ps: 0, mooe: 0, co: 0 }
  for (const p of programs) { const a = appropriationOf(p); for (const k of Object.keys(app)) app[k] = money.add(app[k], a[k]) }
  const expenditures = ['ps', 'mooe', 'co', 'unclassified'].filter((c) => c !== 'unclassified' || paid.unclassified).map((cls) => {
    const objects = Object.entries(paid[cls] || {}).map(([label, byQ]) => row(label, null, byQ, quarter)).sort((x, y) => y.total - x.total)
    const byQ = {}
    for (const o of objects) o.actual.forEach((v, i) => { if (v !== null) byQ[i + 1] = money.add(byQ[i + 1] || 0, v) })
    return { cls, ...row(CLASS_LABEL[cls] || 'Not yet classified', cls === 'unclassified' ? null : app[cls], byQ, quarter), objects }
  })

  const beginning = ab ? money.round(ab.beginningBalance || 0) : 0
  const totalReceipts = money.sum(receipts.map((r) => r.total))
  const totalExpenditures = money.sum(expenditures.map((r) => r.total))
  return {
    fiscalYear, quarter, quarterEnding: `${fiscalYear}-${QUARTER_END[quarter - 1]}`,
    annualBudgetApproved: ab?.status === 'approved',
    beginningBalance: beginning,
    receipts, totalReceipts,
    expenditures, totalExpenditures,
    endingBalance: money.sub(money.add(beginning, totalReceipts), totalExpenditures),
    basis: 'Receipts: verified funds received. Expenditures: amounts paid (Disbursement Vouchers); expenses approved before payments were tracked count on their approval date. Estimates: the year’s Annual Budget.',
    computedAt: new Date(),
  }
}

module.exports = { buildStatement, quarterOf }
