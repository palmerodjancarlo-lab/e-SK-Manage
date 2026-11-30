// utils/progress.js
// Physical progress, worked out from the records, never typed in (2026-11-29):
//   project = completed activities ÷ its activities that are not cancelled × 100
//             (a project with no activities: 100 when it was marked Completed, else 0)
//   program = the projects' progress weighted by their allocated budget, so a ₱35,000 project counts
//             more than a ₱5,000 one; when no project has a budget yet, each counts the same.
//             Cancelled projects are left out.
// A program with no projects (or only cancelled ones) falls back to its verified milestones, if it
// has them; otherwise its progress is unknown (null).
// Money is never used for progress: spending is shown on its own, as Spent of the budget.
// Drafts the SK Secretary added that the Chairperson hasn't approved yet are not counted (utils/review.js).
const Project = require('../models/Project')
const Activity = require('../models/Activity')
const { APPROVED, isApproved } = require('./review')

const one = (x) => Math.round(x * 10) / 10

// counts of a project's activities, by status, and its progress
const projectProgress = (project, activities = []) => {
  const n = { total: 0, completed: 0, ongoing: 0, upcoming: 0, cancelled: 0, drafts: 0 }
  for (const a of activities) {
    if (!isApproved(a)) { n.drafts += 1; continue } // waiting for the Chairperson: not counted yet
    if (a.status === 'cancelled') { n.cancelled += 1; continue }
    n.total += 1
    if (a.status === 'completed') n.completed += 1
    else if (a.status === 'ongoing') n.ongoing += 1
    else n.upcoming += 1
  }
  const pct = n.total ? one((n.completed / n.total) * 100) : project?.status === 'completed' ? 100 : 0
  return { ...n, pct }
}

const milestonePct = (program) => {
  const ms = program?.milestones || []
  return ms.length ? ms.reduce((s, m) => s + (m.verifiedAt ? m.weight : 0), 0) : null
}

// projects: with their activities' progress (projectProgress) under .progress
const programProgress = (program, projects = []) => {
  const live = projects.filter((p) => p.status !== 'cancelled' && isApproved(p))
  if (!live.length) {
    const m = milestonePct(program)
    return { pct: m, basis: m == null ? 'none' : 'milestones', projects: 0, completedProjects: 0 }
  }
  const budget = live.reduce((s, p) => s + (p.allocatedBudget || 0), 0)
  const weight = (p) => (budget > 0 ? (p.allocatedBudget || 0) / budget : 1 / live.length)
  const pct = one(live.reduce((s, p) => s + weight(p) * (p.progress?.pct || 0), 0))
  return { pct, basis: budget > 0 ? 'budget' : 'equal', projects: live.length, completedProjects: live.filter((p) => p.status === 'completed').length }
}

// projects of these programs, each with .progress, grouped by program id
const projectsWithProgress = async (programIds) => {
  if (!programIds.length) return {}
  const projects = await Project.find({ program: { $in: programIds }, ...APPROVED }).select('program title status allocatedBudget').lean()
  const acts = projects.length ? await Activity.find({ project: { $in: projects.map((p) => p._id) }, ...APPROVED }).select('project status').lean() : []
  const byProject = {}
  for (const a of acts) (byProject[String(a.project)] ||= []).push(a)
  const out = {}
  for (const p of projects) (out[String(p.program)] ||= []).push({ ...p, progress: projectProgress(p, byProject[String(p._id)] || []) })
  return out
}

// { programId: programProgress } for these programs (lean, with milestones)
const progressOfPrograms = async (programs) => {
  const grouped = await projectsWithProgress(programs.map((p) => p._id))
  return Object.fromEntries(programs.map((p) => [String(p._id), programProgress(p, grouped[String(p._id)] || [])]))
}

module.exports = { projectProgress, programProgress, projectsWithProgress, progressOfPrograms, milestonePct }
