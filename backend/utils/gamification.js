// utils/gamification.js — a member's stats and achievements, worked out from their records
const mongoose = require('mongoose')
const Points = require('../models/Points')
const Meeting = require('../models/Meeting')
const Suggestion = require('../models/Suggestion')
const { ACHIEVEMENTS } = require('../config/gamification')
const { audienceFilter } = require('./audience')

const yearStart = () => new Date(`${new Date().getFullYear()}-01-01T00:00:00+08:00`)

// What the member has done, from the points ledger, events, feedback and suggestions
const statsFor = async (user) => {
  const id = new mongoose.Types.ObjectId(String(user._id))
  const [entries, pastEvents, feedback, suggestions] = await Promise.all([
    Points.find({ user: id, type: { $in: ['earned', 'awarded', 'held'] } }).select('criterion meeting type pointsEarned createdAt').lean(),
    // Past events meant for this member (their sitio and sex), oldest first
    Meeting.find({ date: { $lt: new Date() }, ...audienceFilter({ role: 'kabataan', purok: user.purok, sex: user.sex }) })
      .select('_id date').sort({ date: 1 }).lean(),
    Meeting.countDocuments({ 'comments.user': id }),
    Suggestion.countDocuments({ suggestedBy: id }),
  ])
  const attended = new Set(entries.filter((e) => e.meeting).map((e) => String(e.meeting)))
  const count = (crit) => entries.filter((e) => e.criterion === crit).length
  // Longest run of past events attended one after another
  let run = 0, bestStreak = 0
  for (const m of pastEvents) {
    if (attended.has(String(m._id))) { run += 1; bestStreak = Math.max(bestStreak, run) } else run = 0
  }
  const since = yearStart()
  const yearTotal = entries.filter((e) => e.type !== 'held' && new Date(e.createdAt) >= since).reduce((s, e) => s + (e.pointsEarned || 0), 0)
  return {
    events: attended.size, assemblies: count('kk_assembly'), consultations: count('consultation'),
    volunteer: count('volunteerism'), leadership: count('leadership'),
    bestStreak, feedback, suggestions, yearTotal,
  }
}

const achievementsFrom = (stats) => ACHIEVEMENTS.map((a) => {
  const have = a.have(stats) || 0
  return { key: a.key, title: a.title, description: a.description, icon: a.icon, earned: have >= a.need, have: Math.min(have, a.need), need: a.need }
})

module.exports = { statsFor, achievementsFrom }
