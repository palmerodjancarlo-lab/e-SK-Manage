// utils/reminders.js — puts what is waiting on each official into their notification bell, and
// reminds members of the events they said they're going to. Runs every few minutes on the server.
//
// Officials: what used to be their dashboard's To Do ("things need you", removed 2026-11-28 now
// that it comes here), with the same words and links. An item is told once,
// then again only when it grows or when it comes back after it was done (models/NotifyState.js).
// Left out because they already notify the moment they happen: funds to verify and expenses to
// approve (financeController), members' budget questions (suggestionController), stage change
// requests and milestones (programController), report tasks (reportTaskController).
//
// Members: a reminder the day before (or the same day) for an event they answered "I'm going" or
// "Maybe" to.
const Notification = require('../models/Notification')
const NotifyState = require('../models/NotifyState')
const User = require('../models/User')
const AnnualBudget = require('../models/AnnualBudget')
const Fund = require('../models/Fund')
const Program = require('../models/Program')
const Meeting = require('../models/Meeting')
const Redemption = require('../models/Redemption')
const Suggestion = require('../models/Suggestion')
const Expense = require('../models/Expense')
const Project = require('../models/Project')
const Activity = require('../models/Activity')
const { moneyTodoFor } = require('./moneyTodo')
const { listStageSuggestions } = require('./stageSuggestions')
const { OFFICER_ROLES, HEAD_ROLES, consoleOf } = require('./notify')

const HOUR = 3600e3
const DAY = 24 * HOUR
const GRACE = 3 * HOUR // an event counts as under way for a few hours after it starts (lib/events.js)
const n = (k, one, many = `${one}s`) => `${k} ${k === 1 ? one : many}`
const phParts = (t) => {
  const d = new Date(new Date(t).toLocaleString('en-US', { timeZone: 'Asia/Manila' }))
  return { y: d.getFullYear(), m: d.getMonth(), day: d.getDate() }
}
const sameDay = (a, b) => { const x = phParts(a), y = phParts(b); return x.y === y.y && x.m === y.m && x.day === y.day }
// "Today, 2:00 PM" / "Tomorrow, 9:00 AM"
const whenWord = (m, now) => {
  const word = sameDay(m.date, now) ? 'Today' : sameDay(m.date, now + DAY) ? 'Tomorrow' : new Date(m.date).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric' })
  const time = m.time || new Date(m.date).toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' })
  return `${word}, ${time}`
}
const placeOf = (m) => [m.venue, m.municipality].filter(Boolean).join(', ')

// ── What is waiting, worked out once per run ──────────────────────────────
const buildContext = async (now) => {
  const { y } = phParts(now)
  const start = new Date(`${y}-01-01T00:00:00+08:00`)
  const end = new Date(`${y + 1}-01-01T00:00:00+08:00`)
  const [budget, funds, programs, ids, pickups, ideas, stages, meetings, noReceipt] = await Promise.all([
    AnnualBudget.exists({ fiscalYear: y }),
    Fund.countDocuments({ isVoided: false, dateReceived: { $gte: start, $lt: end } }),
    Program.countDocuments({ fiscalYear: y, status: { $ne: 'cancelled' } }),
    User.countDocuments({ role: 'kabataan', archivedAt: null, idVerified: false, idSubmittedAt: { $ne: null } }),
    Redemption.countDocuments({ status: 'pending' }),
    Suggestion.countDocuments({ kind: { $ne: 'question' }, status: 'pending' }),
    listStageSuggestions(),
    // events from a month ago (minutes still to write) to a day and a half ahead (reminders)
    Meeting.find({ date: { $gte: new Date(now - 30 * DAY), $lte: new Date(now + 36 * HOUR) } }).select('title type date time venue municipality minutes rsvp pointsReward').lean(),
    // an expense still without its receipt a day after it was recorded
    Expense.countDocuments({ status: 'pending', isVoided: false, receiptPhoto: { $in: [null, ''] }, createdAt: { $lt: new Date(now - DAY) } }),
  ])
  const late = await lateWork(now)
  const soon = meetings.filter((m) => { const t = new Date(m.date).getTime(); return t >= now - GRACE && t <= now + DAY })
  const needMinutes = meetings.filter((m) => new Date(m.date).getTime() < now - GRACE && !m.minutes?.text)
  return { now, year: y, budget: !!budget, funds, programs, ids, pickups, ideas, stages, soon, needMinutes, noReceipt, late }
}

// Projects whose work is behind (one item each): past their end date and not Completed, or with
// activities that ended but are not marked Completed or cancelled. Only reminds; changes nothing.
const lateWork = async (now) => {
  const today = new Date(`${new Date(now).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })}T00:00:00+08:00`)
  const OPEN = { $in: ['planned', 'ongoing'] }
  const acts = await Activity.find({ status: OPEN, endDate: { $lt: today } }).select('project').lean()
  const lateActs = {}
  for (const a of acts) lateActs[String(a.project)] = (lateActs[String(a.project)] || 0) + 1
  const projects = await Project.find({ $or: [
    { status: OPEN, $or: [{ adjustedEndDate: { $lt: today } }, { adjustedEndDate: null, endDate: { $lt: today } }] },
    { _id: { $in: Object.keys(lateActs) } },
  ] }).select('title status program endDate adjustedEndDate').populate('program', 'title status').lean()
  return projects.filter((p) => p.program && p.program.status !== 'cancelled' && p.status !== 'cancelled').map((p) => {
    const end = p.adjustedEndDate || p.endDate
    const pastEnd = ['planned', 'ongoing'].includes(p.status) && end && new Date(end) < today
    return { _id: p._id, title: p.title, program: p.program._id, programTitle: p.program.title, pastEnd, end, lateActivities: lateActs[String(p._id)] || 0 }
  })
}

// Money steps (the counts come from utils/moneyTodo.js, the same ones the dashboard figures use)
const moneyItems = (t = {}, base) => [
  t.donationsToAccept > 0 && { key: 'money:donations', value: t.donationsToAccept, title: `Accept or decline ${n(t.donationsToAccept, 'donation')}`, message: 'Offered to the SK.', link: `${base}/donations` },
].filter(Boolean)

// Everything waiting on one official: [{ key, value, title, message, link }]
const itemsFor = (user, ctx, money = {}) => {
  const role = user.role
  const base = consoleOf(role)
  const head = HEAD_ROLES.includes(role)
  const sec = role === 'sk_secretary'
  const treas = role === 'sk_treasurer'
  const events = head || sec || role === 'sk_kagawad' // the officials who run events and rewards
  const items = []
  if (head) {
    // setting up the year: each step only while it is missing
    if (!ctx.budget) items.push({ key: `setup:budget:${ctx.year}`, value: 1, title: `Enter the ${ctx.year} Annual Budget`, message: 'Copy the figures from the SK’s approved Annual Budget.', link: '/admin/budget' })
    else if (!ctx.funds) items.push({ key: `setup:fund:${ctx.year}`, value: 1, title: `Record the ${ctx.year} SK Fund`, message: 'Record it when the barangay releases it, all at once or in parts.', link: '/admin/finance?record=fund' })
    if (!ctx.programs) items.push({ key: `setup:programs:${ctx.year}`, value: 1, title: `Add the ${ctx.year} programs`, message: 'Each program gets its budget from the Annual Budget.', link: '/admin/programs' })
  }
  if (head || sec || treas) items.push(...moneyItems(money, base))
  if (head) {
    if (ctx.ids > 0) items.push({ key: 'ids', value: ctx.ids, title: `Verify ${n(ctx.ids, 'residency ID')}`, message: 'Their points are held until you verify them.', link: '/admin/users?tab=pending' })
    if (ctx.ideas > 0) items.push({ key: 'ideas', value: ctx.ideas, title: `Review ${n(ctx.ideas, 'suggestion')}`, message: 'Ideas from KK members and officials.', link: '/admin/suggestions' })
    for (const p of ctx.late || []) {
      const acts = p.lateActivities ? `${n(p.lateActivities, 'activity', 'activities')} ended but ${p.lateActivities === 1 ? 'is' : 'are'} not marked Completed or cancelled.` : ''
      items.push({
        key: `late:${p._id}`, value: p.lateActivities + (p.pastEnd ? 1 : 0),
        title: p.pastEnd ? `Past its end date: ${p.title}` : `Update the activities of ${p.title}`,
        message: [p.pastEnd && `It was due ${new Date(p.end).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' })} (${p.programTitle}) and is not Completed.`, acts].filter(Boolean).join(' '),
        link: `/admin/programs/${p.program}/projects/${p._id}`,
      })
    }
    for (const s of ctx.stages) {
      items.push({ key: `stage:${s._id}:${s.to || 'check'}`, value: 1, title: s.to ? `Ready for ${s.toLabel}: ${s.title}` : `Needs attention: ${s.title}`, message: s.reason, link: `/admin/programs/${s._id}` })
    }
  }
  if (sec) {
    for (const m of ctx.needMinutes) items.push({ key: `minutes:${m._id}`, value: 1, title: `Write the minutes of ${m.title}`, message: `Held ${new Date(m.date).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' })}.`, link: `/sk/meetings?minutes=${m._id}` })
  }
  if (treas && ctx.noReceipt > 0) items.push({ key: 'receipts', value: ctx.noReceipt, title: `Attach the receipt to ${n(ctx.noReceipt, 'expense')}`, message: 'The Chairperson can’t approve an expense without its receipt.', link: '/sk/finance?tab=expenses' })
  if (events) {
    if (ctx.pickups > 0) items.push({ key: 'pickups', value: ctx.pickups, title: `Hand over ${n(ctx.pickups, 'reward')}`, message: 'Members waiting to pick up a reward.', link: `${base}/rewards?tab=pickups` })
    for (const m of ctx.soon) items.push({ key: `soon:${m._id}`, value: 1, title: `${whenWord(m, ctx.now)}: ${m.title}`, message: `${placeOf(m) ? `${placeOf(m)}. ` : ''}Turn on the QR check-in on the day.`, link: `${base}/meetings` })
  }
  return items
}

// Which items to tell now, given what was told before: new ones and ones that grew. Counts that
// went down are remembered (so growing again is told); items no longer waiting are forgotten.
const decide = (items, states) => {
  const told = new Map(states.map((s) => [s.key, s.value]))
  const notify = items.filter((i) => !told.has(i.key) || i.value > told.get(i.key))
  const set = items.filter((i) => told.get(i.key) !== i.value).map((i) => ({ key: i.key, value: i.value }))
  const keys = new Set(items.map((i) => i.key))
  const drop = states.filter((s) => !keys.has(s.key)).map((s) => s.key)
  return { notify, set, drop }
}

const tellOfficial = async (user, ctx) => {
  const money = user.role === 'sk_kagawad' ? {} : await moneyTodoFor(user)
  const items = itemsFor(user, ctx, money)
  const states = await NotifyState.find({ user: user._id, scope: 'todo' }).select('key value').lean()
  const { notify, set, drop } = decide(items, states)
  if (notify.length) await Notification.insertMany(notify.map((i) => ({ user: user._id, type: 'TODO', title: i.title, message: i.message, link: i.link })), { ordered: false })
  for (const s of set) await NotifyState.updateOne({ user: user._id, scope: 'todo', key: s.key }, { $set: { value: s.value } }, { upsert: true })
  if (drop.length) await NotifyState.deleteMany({ user: user._id, scope: 'todo', key: { $in: drop } })
  return notify.length
}

// Members who answered "I'm going" or "Maybe" get one reminder, within a day of the event
const remindMembers = async (ctx) => {
  let sent = 0
  for (const m of ctx.soon) {
    if (new Date(m.date).getTime() < ctx.now) continue // already started
    const ids = [...new Set((m.rsvp || []).filter((r) => r.user && ['going', 'maybe'].includes(r.status)).map((r) => String(r.user)))]
    if (!ids.length) continue
    const key = `remind:${m._id}`
    const done = new Set((await NotifyState.find({ scope: 'remind', key, user: { $in: ids } }).select('user').lean()).map((s) => String(s.user)))
    const active = (await User.find({ _id: { $in: ids.filter((id) => !done.has(id)) }, isActive: true, archivedAt: null }).select('_id').lean()).map((u) => u._id)
    if (!active.length) continue
    await Notification.insertMany(active.map((user) => ({
      user, type: 'EVENT_REMINDER', link: '/kabataan/events',
      title: `${whenWord(m, ctx.now)}: ${m.title}`,
      message: `${placeOf(m) ? `${placeOf(m)}. ` : ''}Scan the QR at the venue to earn ${m.pointsReward ?? 15} points.`,
    })), { ordered: false })
    await NotifyState.insertMany(active.map((user) => ({ user, scope: 'remind', key })), { ordered: false }).catch(() => {}) // a duplicate means another run already did it
    sent += active.length
  }
  return sent
}

let running = false
// One run. Problems are logged, never thrown (nothing depends on a run finishing).
const runReminders = async (now = Date.now()) => {
  if (running) return null
  running = true
  try {
    const ctx = await buildContext(now)
    const officials = await User.find({ role: { $in: OFFICER_ROLES }, isActive: true, archivedAt: null }).select('_id role').lean()
    let todo = 0
    for (const u of officials) todo += await tellOfficial(u, ctx)
    const reminders = await remindMembers(ctx)
    return { todo, reminders }
  } catch (e) {
    console.error('[reminders] run failed:', e.message)
    return null
  } finally {
    running = false
  }
}

// Started once the database is connected (config/db.js); every 5 minutes, the first run shortly after
const startReminders = (every = 5 * 60e3) => {
  setTimeout(runReminders, 20e3).unref?.()
  const t = setInterval(runReminders, every)
  t.unref?.()
  return t
}

module.exports = { runReminders, startReminders, itemsFor, decide, moneyItems, buildContext }
