// scripts/check-money.js
// READ-ONLY. Lists money amounts saved before amounts were rounded to whole centavos (audit F-20),
// and saved totals that no longer match their records (audit F-21). It changes nothing.
//
//   node scripts/check-money.js
//
// It uses the database in .env (MONGO_URI). What to do with the results:
//   • an amount that is not whole centavos is rounded the next time that record is saved; nothing
//     needs to be done unless the SK wants to correct it (funds and expenses: void and record again)
//   • saved totals that differ: the SK Chairperson presses "Recalculate" on Funds & Expenses
require('dotenv').config()
const mongoose = require('mongoose')
const connectDB = require('../config/db')
const money = require('../utils/money')
const { findDrift } = require('../utils/reconcile')

const CHECKS = [
  ['Fund', ['amount']],
  ['Expense', ['amount']],
  ['AnnualBudget', ['beginningBalance', 'tenPercentShare', 'otherReceipts']],
  ['Program', ['budget.mooe', 'budget.personnelServices', 'budget.capitalOutlay', 'totalBudget', 'totalProjectCost']],
  ['Project', ['allocatedBudget', 'totalActivityCost']],
  ['Activity', ['estimatedCost', 'actualCost']],
]
const get = (doc, path) => path.split('.').reduce((v, k) => (v == null ? v : v[k]), doc)

const main = async () => {
  await connectDB()
  let odd = 0
  for (const [name, fields] of CHECKS) {
    const Model = require(`../models/${name}`)
    // archived records too: they are still records
    const docs = await Model.find({}).setOptions({ withArchived: true }).select(['title', ...fields].join(' ')).lean()
    for (const d of docs) {
      for (const f of fields) {
        const v = get(d, f)
        if (typeof v === 'number' && money.round(v) !== v) {
          odd++
          console.log(`NOT WHOLE CENTAVOS  ${name} ${d._id}${d.title ? ` “${d.title}”` : ''} · ${f} = ${v} (would be ${money.round(v)})`)
        }
      }
    }
  }
  const drift = await findDrift()
  for (const x of drift) console.log(`SAVED TOTAL DIFFERS  ${x.type} “${x.title}” · ${x.label}: saved ₱${x.saved}, records say ₱${x.expected}`)
  console.log(`\nChecked. ${odd} amount(s) not in whole centavos; ${drift.length} saved total(s) differ. Nothing was changed.`)
}

main()
  .catch((err) => { console.error('Failed:', err.message); process.exitCode = 1 })
  .finally(() => mongoose.connection.close())
