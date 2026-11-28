// utils/reconcile.js
// Saved totals checked against the records they come from (audit F-21, master prompt 8.2).
// These totals are copies kept for speed; the records (approved expenses, activities, projects,
// a program's budget by class) are the truth. `findDrift()` lists every saved total that differs;
// `fixDrift()` sets those saved totals to the computed figure. Money records themselves (funds,
// expenses) are never changed here.
const mongoose = require('mongoose')
const Program = require('../models/Program')
const Project = require('../models/Project')
const Activity = require('../models/Activity')
const Expense = require('../models/Expense')
const money = require('./money')
const { appropriationOf } = require('../config/budget')

const key = (v) => String(v)

const findDrift = async () => {
  const [programs, projects, activities, spentRows] = await Promise.all([
    Program.find().select('title budget totalBudget totalProjectCost').lean(),
    Project.find().select('title program totalActivityCost').lean(),
    Activity.find().select('title project actualCost estimatedCost').lean(),
    Expense.aggregate(money.cents([
      { $match: { status: 'approved', isVoided: false, activity: { $ne: null } } },
      { $group: { _id: '$activity', total: { $sum: '$amount' } } },
    ])),
  ])
  const out = []
  const differs = (a, b) => money.toCents(a) !== money.toCents(b)

  // an activity's actual cost = its approved expenses (when it has any; otherwise it may be typed)
  const spent = Object.fromEntries(spentRows.map((r) => [key(r._id), money.round(r.total)]))
  const actCost = {}
  for (const a of activities) {
    let cost = a.actualCost || 0
    if (spent[key(a._id)] !== undefined && differs(a.actualCost || 0, spent[key(a._id)])) {
      out.push({ type: 'activity', id: a._id, title: a.title, field: 'actualCost', label: 'Actual cost', saved: money.round(a.actualCost || 0), expected: spent[key(a._id)] })
      cost = spent[key(a._id)]
    }
    actCost[key(a._id)] = cost || a.estimatedCost || 0
  }
  // a project's cost = its activities' actual (or estimated) costs
  const projCost = {}
  for (const p of projects) {
    const expected = money.sum(activities.filter((a) => key(a.project) === key(p._id)).map((a) => actCost[key(a._id)]))
    projCost[key(p._id)] = expected
    if (differs(p.totalActivityCost || 0, expected)) out.push({ type: 'project', id: p._id, title: p.title, field: 'totalActivityCost', label: 'Cost of its activities', saved: money.round(p.totalActivityCost || 0), expected })
  }
  // a program's cost = its projects; its total budget = PS + MOOE + CO
  for (const g of programs) {
    const expected = money.sum(projects.filter((p) => key(p.program) === key(g._id)).map((p) => projCost[key(p._id)]))
    if (differs(g.totalProjectCost || 0, expected)) out.push({ type: 'program', id: g._id, title: g.title, field: 'totalProjectCost', label: 'Cost of its projects', saved: money.round(g.totalProjectCost || 0), expected })
    const app = appropriationOf(g).total
    if (app > 0 && differs(g.totalBudget || 0, app)) out.push({ type: 'program', id: g._id, title: g.title, field: 'totalBudget', label: 'Total budget', saved: money.round(g.totalBudget || 0), expected: app })
  }
  return out
}

const MODEL = { program: Program, project: Project, activity: Activity }
// Sets each drifted saved total to the computed figure; returns what changed
const fixDrift = async () => {
  const drift = await findDrift()
  for (const d of drift) {
    await MODEL[d.type].updateOne({ _id: new mongoose.Types.ObjectId(String(d.id)) }, { $set: { [d.field]: d.expected } })
  }
  return drift
}

module.exports = { findDrift, fixDrift }
