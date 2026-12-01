// controllers/maintenanceController.js
// Administration → Maintenance (the pre-defense panel: lists kept in a maintenance by the admin, not
// hard-coded). What the SK can keep and fix itself after the system is handed over:
//   • the lists (sitios, categories, beneficiary groups, types) — add, rename, hide, order, remove
//   • the committees a PPA's Person responsible is chosen from (with how many PPAs use each)
//   • a system check that finds data and set-up problems, with where each is fixed
//   • a repair: recalculate the saved totals from the records
const mongoose = require('mongoose')
const AuditLog = require('../models/AuditLog')
const ListItem = require('../models/ListItem')
const serverError = require('../utils/serverError')
const lists = require('../utils/lists')
const { LISTS, SYSTEM_ANNOUNCEMENT_CATEGORIES } = require('../config/lists')
const { OFFICER_RESPONSIBLE } = require('../config/budget')
const { phDay } = require('../utils/dates')

const model = (name) => require(`../models/${name}`)
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const readName = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '')
const who = (u) => `${u.firstName} ${u.lastName}`
const log = (req, action, details) => AuditLog.create({ user: req.user._id, action, details: details.slice(0, 1000) }).catch(() => {})

// How many records use each name of a list (archived records too)
const usage = async (key) => {
  const counts = {}
  for (const [m, field, isArray] of LISTS[key].uses) {
    const rows = await model(m).aggregate([
      ...(isArray ? [{ $unwind: `$${field}` }] : []),
      { $group: { _id: `$${field}`, n: { $sum: 1 } } },
    ])
    for (const r of rows) if (typeof r._id === 'string') counts[r._id] = (counts[r._id] || 0) + r.n
  }
  return counts
}

// GET /public/lists — the shown items of every list (no sign-in: registration needs the sitios)
const getPublicLists = async (req, res) => {
  try {
    await lists.ensureLoaded()
    const out = Object.fromEntries(Object.keys(LISTS).map((k) => [k, lists.names(k)]))
    out.postableAnnouncementCategories = out.announcementCategories.filter((c) => !SYSTEM_ANNOUNCEMENT_CATEGORIES.includes(c))
    res.json({ lists: out })
  } catch (e) { serverError(res, e) }
}

// GET /maintenance/lists — every list with its items, whether each is shown, locked, and used
const getLists = async (req, res) => {
  try {
    await lists.load()
    const out = []
    for (const [key, def] of Object.entries(LISTS)) {
      const used = await usage(key)
      out.push({
        key, label: def.label, help: def.help,
        items: lists.items(key).map((i) => ({ _id: i._id, name: i.name, active: i.active, locked: i.locked, used: used[i.name] || 0 })),
      })
    }
    res.json({ lists: out })
  } catch (e) { serverError(res, e) }
}

const readKey = (req, res) => {
  const key = req.params.key
  if (!LISTS[key]) { res.status(404).json({ message: 'There is no such list.' }); return null }
  return key
}
const findItem = async (key, id) => (mongoose.isValidObjectId(id) ? ListItem.findOne({ _id: id, list: key }) : null)
const clash = (key, name, exceptId) => ListItem.findOne({ list: key, name: new RegExp(`^${esc(name)}$`, 'i'), ...(exceptId ? { _id: { $ne: exceptId } } : {}) })

// POST /maintenance/lists/:key — { name }
const addItem = async (req, res) => {
  try {
    const key = readKey(req, res); if (!key) return
    await lists.load()
    const name = readName(req.body.name)
    if (name.length < 2 || name.length > 80) return res.status(400).json({ message: 'Write the name (2 to 80 characters).' })
    const twin = await clash(key, name)
    if (twin) return res.status(400).json({ message: twin.active ? `“${twin.name}” is already on the list.` : `“${twin.name}” is on the list but hidden. Show it again instead of adding it.` })
    const last = await ListItem.findOne({ list: key }).sort({ order: -1 }).select('order').lean()
    const item = await ListItem.create({ list: key, name, order: (last?.order ?? -1) + 1, createdBy: req.user._id })
    await lists.load()
    await log(req, 'ADD_LIST_ITEM', `${who(req.user)} added “${name}” to ${LISTS[key].label}`)
    res.status(201).json({ message: `“${name}” was added to ${LISTS[key].label}.`, item })
  } catch (e) { serverError(res, e) }
}

// PUT /maintenance/lists/:key/:id — { name } renames (the records follow); { active } shows or hides
const updateItem = async (req, res) => {
  try {
    const key = readKey(req, res); if (!key) return
    await lists.load()
    const item = await findItem(key, req.params.id)
    if (!item) return res.status(404).json({ message: 'That item is not on the list.' })
    const locked = LISTS[key].locked.includes(item.name)
    const before = item.name
    let moved = 0
    if (req.body.name !== undefined && readName(req.body.name) !== item.name) {
      if (locked) return res.status(400).json({ message: `“${item.name}” is used by the system itself, so it can’t be renamed.` })
      const name = readName(req.body.name)
      if (name.length < 2 || name.length > 80) return res.status(400).json({ message: 'Write the name (2 to 80 characters).' })
      if (await clash(key, name, item._id)) return res.status(400).json({ message: `“${name}” is already on the list.` })
      // the records that hold the old name take the new one (archived ones too)
      for (const [m, field, isArray] of LISTS[key].uses) {
        const q = isArray
          ? model(m).updateMany({ [field]: before }, { $set: { [`${field}.$[e]`]: name } }, { arrayFilters: [{ e: before }] })
          : model(m).updateMany({ [field]: before }, { $set: { [field]: name } })
        const r = await q.setOptions({ withArchived: true })
        moved += r.modifiedCount || 0
      }
      item.name = name
    }
    if (req.body.active !== undefined && Boolean(req.body.active) !== item.active) {
      if (locked) return res.status(400).json({ message: `“${item.name}” is used by the system itself, so it can’t be hidden.` })
      if (!req.body.active && (await ListItem.countDocuments({ list: key, active: true })) <= 1) return res.status(400).json({ message: 'At least one item must stay shown.' })
      item.active = Boolean(req.body.active)
    }
    item.updatedBy = req.user._id
    await item.save()
    await lists.load()
    const what = before !== item.name ? `renamed “${before}” to “${item.name}”${moved ? ` (${moved} record${moved === 1 ? '' : 's'} updated)` : ''}` : `${item.active ? 'showed' : 'hid'} “${item.name}”`
    await log(req, 'UPDATE_LIST_ITEM', `${who(req.user)} ${what} in ${LISTS[key].label}`)
    res.json({ message: before !== item.name ? `Renamed. ${moved ? `${moved} record${moved === 1 ? '' : 's'} now show${moved === 1 ? 's' : ''} the new name.` : ''}`.trim() : item.active ? `“${item.name}” is shown in the forms again.` : `“${item.name}” is hidden from the forms. Records that already have it keep it.`, item })
  } catch (e) { serverError(res, e) }
}

// PUT /maintenance/lists/:key/order — { ids: [...] } in the new order
const reorderItems = async (req, res) => {
  try {
    const key = readKey(req, res); if (!key) return
    const ids = Array.isArray(req.body.ids) ? req.body.ids.filter((id) => mongoose.isValidObjectId(id)) : []
    if (!ids.length) return res.status(400).json({ message: 'Nothing to put in order.' })
    await Promise.all(ids.map((id, i) => ListItem.updateOne({ _id: id, list: key }, { $set: { order: i, updatedBy: req.user._id } })))
    await lists.load()
    await log(req, 'ORDER_LIST', `${who(req.user)} changed the order of ${LISTS[key].label}`)
    res.json({ message: 'The order was saved.' })
  } catch (e) { serverError(res, e) }
}

// DELETE /maintenance/lists/:key/:id — only an item no record uses (a mistake); otherwise hide it
const removeItem = async (req, res) => {
  try {
    const key = readKey(req, res); if (!key) return
    await lists.load()
    const item = await findItem(key, req.params.id)
    if (!item) return res.status(404).json({ message: 'That item is not on the list.' })
    if (LISTS[key].locked.includes(item.name)) return res.status(400).json({ message: `“${item.name}” is used by the system itself, so it can’t be removed.` })
    const used = (await usage(key))[item.name] || 0
    if (used) return res.status(400).json({ message: `“${item.name}” is used by ${used} record${used === 1 ? '' : 's'}, so it can’t be removed. Hide it instead: it disappears from the forms and the records keep it.` })
    if (item.active && (await ListItem.countDocuments({ list: key, active: true })) <= 1) return res.status(400).json({ message: 'At least one item must stay on the list.' })
    await item.deleteOne()
    await lists.load()
    await log(req, 'REMOVE_LIST_ITEM', `${who(req.user)} removed “${item.name}” from ${LISTS[key].label}`)
    res.json({ message: `“${item.name}” was removed.` })
  } catch (e) { serverError(res, e) }
}

// GET /maintenance/committees — every committee (archived too) and how many PPAs name it
const getCommittees = async (req, res) => {
  try {
    const Committee = model('Committee')
    const Program = model('Program')
    const committees = await Committee.find({}).setOptions({ withArchived: true }).populate('head', 'firstName lastName role').sort({ isActive: -1, name: 1 }).lean()
    const rows = await Program.aggregate([{ $group: { _id: '$personResponsible', n: { $sum: 1 } } }])
    const used = Object.fromEntries(rows.map((r) => [r._id, r.n]))
    res.json({
      committees: committees.map((c) => ({ ...c, used: used[c.name] || 0 })),
      positions: OFFICER_RESPONSIBLE.map((p) => ({ name: p, used: used[p] || 0 })),
    })
  } catch (e) { serverError(res, e) }
}

// ── System check ──────────────────────────────────────────────────────────────────────────────
const emailReady = () => !!((process.env.BREVO_API_KEY && process.env.MAIL_FROM_EMAIL)
  || (process.env.GMAIL_CLIENT_ID && process.env.GMAIL_CLIENT_SECRET && process.env.GMAIL_REFRESH_TOKEN && (process.env.GMAIL_SENDER || process.env.EMAIL_USER))
  || (process.env.EMAIL_USER && process.env.EMAIL_PASS))
const uploadsReady = () => !!(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET)
const DAY = 864e5
const short = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' }) : '')

// GET /maintenance/check — every check, passed or not; each problem says where it is fixed
const runCheck = async (req, res) => {
  try {
    await lists.load()
    const [Program, Project, Activity, User, Expense, Fund, AnnualBudget, Committee] =
      ['Program', 'Project', 'Activity', 'User', 'Expense', 'Fund', 'AnnualBudget', 'Committee'].map(model)
    const { withinError } = require('../utils/withinDates')
    const { findDrift } = require('../utils/reconcile')
    const now = Date.now()
    const year = Number(phDay(now).slice(0, 4))
    const checks = []
    const add = (c) => checks.push({ items: [], count: 0, ...c, ok: !c.count })

    // set-up
    add({ key: 'email', group: 'Set-up', level: 'error', title: 'Emails can be sent', count: emailReady() ? 0 : 1,
      detail: 'Without it, sign-up codes and password-reset codes never arrive. The technical administrator sets the email service on the server (BREVO_API_KEY and MAIL_FROM_EMAIL, or the Gmail settings).' })
    add({ key: 'uploads', group: 'Set-up', level: 'error', title: 'Receipts, IDs and photos can be uploaded', count: uploadsReady() ? 0 : 1,
      detail: 'Without it, receipts, residency IDs and photos can’t be saved. The technical administrator sets the Cloudinary keys on the server (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).' })
    const chair = await User.exists({ role: { $in: ['sk_chairperson', 'admin'] }, isActive: true })
    add({ key: 'chair', group: 'Set-up', level: 'error', title: 'There is an active SK Chairperson account', count: chair ? 0 : 1,
      detail: 'Approvals, verification and the budget need the SK Chairperson. The technical administrator adds or reactivates the account.', fix: { label: 'Member Registry', to: '/admin/users' } })
    const ab = await AnnualBudget.findOne({ fiscalYear: year }).select('status').lean()
    add({ key: 'budget', group: 'Set-up', level: 'warn', title: `The FY ${year} Annual Budget is approved`, count: ab?.status === 'approved' ? 0 : 1,
      detail: ab ? 'It is still a draft: approve it with the SK Resolution so programs can be funded.' : 'It hasn’t been entered yet. The SK Treasurer or Chairperson enters it.', fix: { label: 'Annual Budget', to: '/admin/budget' } })

    // the records
    const drift = await findDrift()
    add({ key: 'totals', group: 'Records', level: 'warn', title: 'Saved totals match the records', count: drift.length,
      detail: 'Some saved totals (a project’s cost, a program’s budget or spending) differ from the records they come from. Recalculating fixes them; money records themselves are not changed.',
      items: drift.slice(0, 8).map((d) => ({ label: `${d.title}: ${d.label} saved as ₱${d.saved.toLocaleString('en-PH')} instead of ₱${d.expected.toLocaleString('en-PH')}` })),
      fix: { label: 'Recalculate totals', action: 'recalculate' } })

    const programs = await Program.find({}).select('title status fiscalYear startDate endDate personResponsible').lean()
    const projects = await Project.find({}).select('title program startDate endDate adjustedEndDate').lean()
    const activities = await Activity.find({}).select('title project startDate endDate').lean()
    const progById = Object.fromEntries(programs.map((p) => [String(p._id), p]))
    const projById = Object.fromEntries(projects.map((p) => [String(p._id), p]))
    const outside = []
    for (const p of projects) {
      const g = progById[String(p.program)]
      if (g && withinError(p.startDate, p.endDate, g, 'project')) outside.push({ label: `Project “${p.title}” (${short(p.startDate)} – ${short(p.endDate)}) is outside “${g.title}”`, to: `/admin/programs/${g._id}/projects/${p._id}` })
    }
    for (const a of activities) {
      const p = projById[String(a.project)]
      if (!p) continue
      const parent = p.startDate || p.endDate ? p : progById[String(p.program)]
      if (parent && withinError(a.startDate, a.endDate, parent, 'activity')) outside.push({ label: `Activity “${a.title}” (${short(a.startDate)}) is outside “${parent.title}”`, to: `/admin/programs/${p.program}/projects/${p._id}` })
    }
    add({ key: 'dates', group: 'Records', level: 'warn', title: 'Projects and activities are within their dates', count: outside.length,
      detail: 'These were saved before the date rule existed. Open each one and fix its dates, or extend the project first.', items: outside.slice(0, 8) })

    const valid = new Set([...(await Committee.find({ isActive: true }).select('name').lean()).map((c) => c.name), ...OFFICER_RESPONSIBLE])
    const noOwner = programs.filter((p) => p.personResponsible && !valid.has(p.personResponsible))
    add({ key: 'responsible', group: 'Records', level: 'warn', title: 'Every Person responsible is a current committee or officer', count: noOwner.length,
      detail: 'These programs name a committee that was removed. Choose a current one in the program’s Edit, or restore the committee from the Archive.',
      items: noOwner.slice(0, 8).map((p) => ({ label: `“${p.title}”: ${p.personResponsible}`, to: `/admin/programs/${p._id}` })), fix: { label: 'Committees', tab: 'committees' } })

    const seen = {}
    const twins = []
    for (const p of programs) {
      if (p.status === 'cancelled') continue
      const k = `${p.fiscalYear || ''}|${String(p.title).trim().toLowerCase()}`
      if (seen[k]) twins.push({ label: `“${p.title}” (FY ${p.fiscalYear || '—'}) appears more than once`, to: `/admin/programs/${p._id}` })
      seen[k] = true
    }
    add({ key: 'duplicates', group: 'Records', level: 'warn', title: 'Program titles are not repeated in a year', count: twins.length,
      detail: 'Rename one of them (for example add the month or the batch) so lists and reports can tell them apart.', items: twins.slice(0, 8) })

    const sitios = new Set(lists.names('sitios', { all: true }))
    const noSitio = await User.find({ role: 'kabataan', isActive: true, $or: [{ purok: { $in: ['', null] } }, { purok: { $nin: [...sitios] } }] }).select('firstName lastName purok').limit(50).lean()
    add({ key: 'sitio', group: 'Records', level: 'info', title: 'Every KK member has a sitio from the list', count: noSitio.length,
      detail: 'Members without a sitio don’t see events limited to a sitio. Correct it in Member Registry → Manage → Edit details.',
      items: noSitio.slice(0, 8).map((u) => ({ label: `${u.firstName} ${u.lastName}${u.purok ? ` (“${u.purok}”)` : ' (no sitio)'}`, to: '/admin/users' })) })

    // waiting too long
    const idWait = await User.countDocuments({ role: 'kabataan', idVerified: false, idSubmittedAt: { $lt: new Date(now - 7 * DAY) } })
    add({ key: 'verify', group: 'Waiting', level: 'info', title: 'No residency ID has waited more than 7 days', count: idWait,
      detail: 'Members can’t earn points until their residency is verified.', fix: { label: 'Review them', to: '/admin/users?tab=pending' } })
    const expWait = await Expense.countDocuments({ status: 'pending', isVoided: false, createdAt: { $lt: new Date(now - 7 * DAY) } })
    const fundWait = await Fund.countDocuments({ isVoided: false, needsVerification: true, verifiedAt: null, createdAt: { $lt: new Date(now - 7 * DAY) } })
    add({ key: 'money', group: 'Waiting', level: 'info', title: 'No expense or fund has waited more than 7 days', count: expWait + fundWait,
      detail: `${expWait} expense${expWait === 1 ? '' : 's'} waiting for approval and ${fundWait} fund${fundWait === 1 ? '' : 's'} waiting for verification. Until then they don’t count.`, fix: { label: 'Funds & Expenses', to: '/admin/finance?tab=expenses' } })
    const late = programs.filter((p) => ['ongoing', 'proposed'].includes(p.status) && p.endDate && phDay(p.endDate) < phDay(now))
    add({ key: 'overdue', group: 'Waiting', level: 'info', title: 'No program is past its end date and still open', count: late.length,
      detail: 'Move each to Completed (or cancel it with a reason) so the reports are right.', items: late.slice(0, 8).map((p) => ({ label: `“${p.title}” ended ${short(p.endDate)}`, to: `/admin/programs/${p._id}` })) })

    res.json({ checkedAt: new Date().toISOString(), checks })
  } catch (e) { serverError(res, e) }
}

// POST /maintenance/recalculate — saved totals set again from the records (money records unchanged)
const recalculate = async (req, res) => {
  try {
    const { fixDrift } = require('../utils/reconcile')
    const fixed = await fixDrift()
    await log(req, 'RECALCULATE_TOTALS', `${who(req.user)} recalculated the saved totals: ${fixed.length} corrected${fixed.length ? ` (${fixed.slice(0, 10).map((d) => `${d.title} ${d.label}`).join('; ')})` : ''}`)
    res.json({ message: fixed.length ? `${fixed.length} saved total${fixed.length === 1 ? ' was' : 's were'} corrected.` : 'Every saved total already matched the records.', fixed })
  } catch (e) { serverError(res, e) }
}

module.exports = { getPublicLists, getLists, addItem, updateItem, reorderItems, removeItem, getCommittees, runCheck, recalculate }
