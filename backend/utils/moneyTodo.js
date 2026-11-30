// utils/moneyTodo.js — what is waiting for an official in the money steps (Phase 8): counts only
// what is this person's to do (two-person control included). Used by GET /budget/todo (the
// dashboard's To Do) and by the reminders that put the same items in the notification bell.
const Fund = require('../models/Fund')
const Expense = require('../models/Expense')
const Suggestion = require('../models/Suggestion')
const Donation = require('../models/Donation')
const User = require('../models/User')

// u: { _id, role }. (No payment step, budget adjustments or quarterly statements any more: removed at
// the team's request, 2026-11-29.)
const moneyTodoFor = async (u) => {
  const head = ['admin', 'sk_chairperson'].includes(u.role)
  const treas = u.role === 'sk_treasurer'
  const heads = (await User.find({ role: { $in: ['admin', 'sk_chairperson'] } }).select('_id').lean()).map((x) => x._id)
  // two-person control: the Chairperson checks others' entries; the Treasurer checks the Chairperson's
  const theirs = head ? { recordedBy: { $nin: [...heads, u._id] } } : treas ? { recordedBy: { $in: heads } } : null
  const out = {}
  if (theirs) {
    out.fundsToVerify = await Fund.countDocuments({ isVoided: false, needsVerification: true, ...theirs })
    out.expensesToApprove = await Expense.countDocuments({ status: 'pending', isVoided: false, ...theirs })
  }
  if (head || treas) out.questionsOpen = await Suggestion.countDocuments({ kind: 'question', status: { $in: ['submitted', 'under_review'] } })
  if (head) out.donationsToAccept = await Donation.countDocuments({ status: 'offered' })
  return out
}

module.exports = { moneyTodoFor }
