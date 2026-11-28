// utils/dates.js — calendar-day rules in Philippine time (the SK schedules by PH date)
const TZ = 'Asia/Manila'
const phDay = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ }) // YYYY-MM-DD

// True when the date falls on a day before today (PH). Today itself is fine.
const isBeforeToday = (d) => {
  if (!d || Number.isNaN(new Date(d).getTime())) return false
  return phDay(d) < phDay(Date.now())
}

// "January - December 2026", "March 2026", "November 2026 - February 2027" — the ABYIP's
// "Date of implementation", written from a PPA's start and end dates
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const implementationText = (start, end) => {
  const s = start ? new Date(start) : null
  const e = end ? new Date(end) : null
  if (!s && !e) return ''
  const parts = (d) => { const [y, m] = phDay(d).split('-').map(Number); return { y, m: MONTHS[m - 1] } }
  if (s && !e) { const a = parts(s); return `${a.m} ${a.y}` }
  if (!s && e) { const b = parts(e); return `${b.m} ${b.y}` }
  const a = parts(s), b = parts(e)
  if (a.y === b.y) return a.m === b.m ? `${a.m} ${a.y}` : `${a.m} - ${b.m} ${a.y}`
  return `${a.m} ${a.y} - ${b.m} ${b.y}`
}

module.exports = { isBeforeToday, implementationText, phDay }
