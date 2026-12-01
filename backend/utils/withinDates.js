// utils/withinDates.js
// A project's dates fall within its program's, an activity's within its project's (or the
// program's when the project has none); and an end date never comes before the start.
// Used when saving (programController) and by Maintenance → System check.
const { phDay, shortDay } = require('./dates')

// the dates a record may take inside `parent`: an extended end date counts; a program without
// dates still has its fiscal year (January 1 – December 31)
const boundsOf = (parent) => {
  if (!parent) return { ps: null, pe: null }
  const fy = !parent.startDate && !parent.endDate && Number(parent.fiscalYear) ? Number(parent.fiscalYear) : null
  return {
    ps: parent.startDate || (fy ? `${fy}-01-01T12:00:00+08:00` : null),
    pe: parent.adjustedEndDate || parent.endDate || (fy ? `${fy}-12-31T12:00:00+08:00` : null),
  }
}

const withinError = (start, end, parent, what) => {
  if (start && end && new Date(end) < new Date(start)) return 'The end date is before the start date.'
  if (!parent) return null
  const { ps, pe } = boundsOf(parent)
  const out = (d) => d && ((ps && phDay(d) < phDay(ps)) || (pe && phDay(d) > phDay(pe)))
  if (!out(start) && !out(end)) return null
  const range = ps && pe ? `${shortDay(ps)} – ${shortDay(pe)}` : ps ? `from ${shortDay(ps)}` : `until ${shortDay(pe)}`
  return `The ${what}’s dates must fall within “${parent.title}” (${range}).`
}

module.exports = { withinError, boundsOf }
