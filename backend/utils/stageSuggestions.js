// utils/stageSuggestions.js — the system keeps track of each PPA's stage from what it already
// knows (its dates, its supporting document, its expenses) and tells the SK Chairperson when a
// stage is due. Nothing moves by itself: the Chairperson confirms with one click, and the move
// goes through the normal stage change (same rules, history and audit log).
const { normalizeStage, stageLabel } = require('../config/budget')
const { isBeforeToday } = require('./dates')

const fmt = (d) => new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' })

// program: { status, startDate, endDate, documents }; pending: its expenses waiting for approval.
// Returns { to, reason, note } — `to` is '' when it needs attention but there is no stage to move to
// yet — or null when nothing is due.
// openProjects: how many of its projects are still Proposed or Ongoing
const suggestStage = (program, pending = 0, openProjects = 0) => {
  const stage = normalizeStage(program.status)
  if (stage === 'proposed') {
    if ((program.documents || []).length) {
      return { to: 'ongoing', reason: 'Its supporting document is attached. Approve it to start; money can then be spent from it.', note: 'Approved: the supporting document is attached.' }
    }
    if (program.startDate && isBeforeToday(program.startDate)) {
      return { to: '', reason: `Its start date (${fmt(program.startDate)}) has passed, but it is still Proposed. Attach the supporting document to approve it, or change its dates.`, note: '' }
    }
    return null
  }
  if (stage === 'ongoing' && program.endDate && isBeforeToday(program.endDate)) {
    if (openProjects) return { to: '', reason: `Its end date (${fmt(program.endDate)}) has passed, but ${openProjects === 1 ? 'one of its projects is' : `${openProjects} of its projects are`} not Completed yet. Complete or cancel ${openProjects === 1 ? 'it' : 'them'} first.`, note: '' }
    return { to: 'implemented', reason: `Its end date (${fmt(program.endDate)}) has passed.`, note: `Marked ${stageLabel('implemented')}: its end date (${fmt(program.endDate)}) has passed.` }
  }
  if (stage === 'implemented' && !pending) {
    return { to: 'liquidated', reason: 'No expense is waiting for approval. If every receipt is in, mark it Liquidated.', note: 'Marked Liquidated: every expense is accounted for.' }
  }
  return null
}

// Every PPA whose next stage is due, things to move first (GET /programs/stage-suggestions, and the
// reminders that put them in the Chairperson's notification bell)
const listStageSuggestions = async () => {
  const Program = require('../models/Program')
  const Expense = require('../models/Expense')
  const programs = await Program.find({ status: { $in: ['proposed', 'planned', 'ongoing', 'implemented', 'completed'] } })
    .select('title status startDate endDate documents fiscalYear').lean()
  const pendingRows = programs.length
    ? await Expense.aggregate([{ $match: { program: { $in: programs.map((p) => p._id) }, status: 'pending', isVoided: false } }, { $group: { _id: '$program', n: { $sum: 1 } } }])
    : []
  const pending = Object.fromEntries(pendingRows.map((r) => [String(r._id), r.n]))
  const Project = require('../models/Project')
  const openRows = programs.length
    ? await Project.aggregate([{ $match: { program: { $in: programs.map((p) => p._id) }, status: { $in: ['planned', 'ongoing'] } } }, { $group: { _id: '$program', n: { $sum: 1 } } }])
    : []
  const openProjects = Object.fromEntries(openRows.map((r) => [String(r._id), r.n]))
  const suggestions = programs.map((p) => {
    const s = suggestStage(p, pending[String(p._id)] || 0, openProjects[String(p._id)] || 0)
    return s && { _id: p._id, title: p.title, from: normalizeStage(p.status), ...s, toLabel: s.to ? stageLabel(s.to) : '' }
  }).filter(Boolean)
  suggestions.sort((a, b) => Number(!a.to) - Number(!b.to) || a.title.localeCompare(b.title))
  return suggestions
}

module.exports = { suggestStage, listStageSuggestions }
