// controllers/archiveController.js — the Archive: everything removed in the system, by type.
//
// "Remove" (or "Void" for money) never erases a record; it lands here, where whoever could remove it
// can look at it and restore it. Deleting for good is the SK Chairperson's call only, and the audit
// log keeps a full copy of what was deleted (for money it also needs a reason).
//
// Funds and expenses use their existing void fields; rewards and committees their isActive flag;
// the rest use archivedAt (utils/archivable.js). Each type below says how to list, restore and purge.

const { addHistory } = require('../utils/moneyHistory')
const Fund         = require('../models/Fund')
const Expense      = require('../models/Expense')
const Program      = require('../models/Program')
const Project      = require('../models/Project')
const Activity     = require('../models/Activity')
const Meeting      = require('../models/Meeting')
const Announcement = require('../models/Announcement')
const Reward       = require('../models/Reward')
const Report       = require('../models/Report')
const Committee    = require('../models/Committee')
const User         = require('../models/User')
const AuditLog     = require('../models/AuditLog')
const mongoose     = require('mongoose')
const serverError  = require('../utils/serverError')
const { restoreDoc } = require('../utils/archivable')

const CHAIR   = ['admin', 'sk_chairperson']
const SK_ALL  = ['admin', 'sk_chairperson', 'sk_secretary', 'sk_treasurer', 'sk_kagawad']
const CHAIR_SEC = ['admin', 'sk_chairperson', 'sk_secretary']

const name = (u) => (u && u.firstName ? `${u.firstName} ${u.lastName}`.trim() : '')
const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const ARCHIVED = { archivedAt: { $ne: null } } // naming archivedAt lets the query past the hide-archived filter

// Archived announcements that were made automatically for a program or event come back with it
const restoreLinkedAnnouncements = (sourceType, id) =>
  Announcement.updateMany({ sourceType, sourceId: String(id), archivedAt: { $ne: null } }, { $set: { archivedAt: null, archivedBy: null, archiveReason: '' } })

const TYPES = {
  funds: {
    label: 'Fund', roles: CHAIR, money: true, model: Fund,
    filter: { isVoided: true }, sort: { voidedAt: -1 }, by: 'voidedBy',
    row: (d) => ({ title: d.source, detail: `Received ${d.dateReceived ? new Date(d.dateReceived).toLocaleDateString('en-PH') : '—'}${d.referenceNumber ? ` · Ref ${d.referenceNumber}` : ''}`, amount: d.amount, removedAt: d.voidedAt, removedBy: name(d.voidedBy), reason: d.voidReason }),
    title: (d) => `${d.source} (${peso(d.amount)})`,
    restore: async (d, req) => {
      d.isVoided = false; d.voidReason = ''; d.voidedBy = null; d.voidedAt = null
      addHistory(d, 'restored', req?.user, { reason: 'Restored from the Archive' })
      await d.save()
      return 'Fund restored. It counts toward the balance again.'
    },
  },
  expenses: {
    label: 'Expense', roles: CHAIR, money: true, model: Expense,
    filter: { isVoided: true }, sort: { voidedAt: -1 }, by: 'voidedBy',
    row: (d) => ({ title: d.title, detail: `Spent ${d.dateSpent ? new Date(d.dateSpent).toLocaleDateString('en-PH') : '—'}${d.vendor ? ` · ${d.vendor}` : ''}${d.rejectedBy ? ' · was rejected' : ''}`, amount: d.amount, removedAt: d.voidedAt, removedBy: name(d.voidedBy), reason: d.voidReason }),
    title: (d) => `${d.title} (${peso(d.amount)})`,
    // A restored expense goes back to Pending (a rejected one stays rejected), so it is approved again
    // through the usual checks against the balance and its PPA's remaining appropriation.
    restore: async (d, req) => {
      const wasRejected = !!d.rejectedBy
      d.isVoided = false; d.voidReason = ''; d.voidedBy = null; d.voidedAt = null
      d.status = wasRejected ? 'rejected' : 'pending'
      if (!wasRejected) { d.approvedBy = null; d.approvedAt = null }
      addHistory(d, 'restored', req?.user, { reason: wasRejected ? 'Restored as Rejected' : 'Restored as Pending; it must be approved again' })
      await d.save()
      return wasRejected
        ? 'Expense restored as Rejected.'
        : 'Expense restored as Pending. Approve it again; the balance and budget checks apply.'
    },
  },
  projects: {
    label: 'Project', roles: CHAIR, model: Project, archivable: true,
    row: (d) => ({ title: d.title, detail: [d.status, d.allocatedBudget ? `Budget ${peso(d.allocatedBudget)}` : ''].filter(Boolean).join(' · ') }),
    title: (d) => d.title,
    restore: async (d) => {
      if (d.program && await Program.exists({ _id: d.program, archivedAt: { $ne: null } })) return { error: 'Its program is in the Archive. Restore the program first.' }
      await restoreDoc(d)
      await Activity.updateMany({ project: d._id, archivedAt: { $ne: null } }, { $set: { archivedAt: null, archivedBy: null, archiveReason: '' } })
      return 'Project restored with its activities.'
    },
    purge: async (d) => { await Activity.deleteMany({ project: d._id }).setOptions({ withArchived: true }); await d.deleteOne(); return null },
  },
  activities: {
    label: 'Activity', roles: CHAIR, model: Activity, archivable: true,
    row: (d) => ({ title: d.title, detail: [d.type, d.status].filter(Boolean).join(' · ') }),
    title: (d) => d.title,
    restore: async (d) => {
      if (d.project && await Project.exists({ _id: d.project, archivedAt: { $ne: null } })) return { error: 'Its project is in the Archive. Restore the project first.' }
      await restoreDoc(d)
      return 'Activity restored.'
    },
  },
  programs: {
    label: 'Program', roles: CHAIR, model: Program, archivable: true,
    row: (d) => ({ title: d.title, detail: [d.category, d.status].filter(Boolean).join(' · ') }),
    title: (d) => d.title,
    restore: async (d) => { await restoreDoc(d); await restoreLinkedAnnouncements('program', d._id); return 'Program restored with its projects and activities.' },
    purge: async (d) => {
      await Promise.all([
        Project.deleteMany({ program: d._id }),
        Activity.deleteMany({ program: d._id }),
        Announcement.deleteMany({ sourceType: 'program', sourceId: String(d._id), archivedAt: { $ne: null } }),
      ])
      await d.deleteOne() // its expenses stay: they are the money trail
    },
  },
  meetings: {
    label: 'Event', roles: SK_ALL, model: Meeting, archivable: true,
    row: (d) => ({ title: d.title, detail: `${d.type || 'event'}${d.date ? ` · ${new Date(d.date).toLocaleDateString('en-PH')}` : ''}${d.venue ? ` · ${d.venue}` : ''}` }),
    title: (d) => d.title,
    restore: async (d) => { await restoreDoc(d); await restoreLinkedAnnouncements('meeting', d._id); return 'Event restored. Turn its QR check-in back on if you need it.' },
    purge: async (d) => {
      await Announcement.deleteMany({ sourceType: 'meeting', sourceId: String(d._id), archivedAt: { $ne: null } })
      await d.deleteOne() // points already earned from it stay with the members
    },
  },
  announcements: {
    label: 'Announcement', roles: CHAIR_SEC, model: Announcement, archivable: true,
    row: (d) => ({ title: d.title, detail: d.sourceType && d.sourceType !== 'manual' ? `Made for a ${d.sourceType}` : (d.category || '') }),
    title: (d) => d.title,
  },
  rewards: {
    label: 'Reward', roles: CHAIR_SEC, model: Reward,
    filter: { isActive: false }, sort: { updatedAt: -1 },
    row: (d) => ({ title: d.title, detail: `${d.pointsRequired} points${d.stock >= 0 ? ` · ${d.stock} in stock` : ''}`, removedAt: d.updatedAt }),
    title: (d) => d.title,
    restore: async (d) => { d.isActive = true; await d.save(); return 'Reward is back in the catalog.' },
    purge: async (d) => {
      const Redemption = require('../models/Redemption')
      if (await Redemption.exists({ reward: d._id })) {
        return 'Members have redeemed this reward, so it stays in the Archive to keep their redemption history.'
      }
      await d.deleteOne()
    },
  },
  reports: {
    label: 'Report', roles: CHAIR, model: Report, archivable: true,
    row: (d) => ({ title: d.title, detail: `${String(d.type || '').toUpperCase()}${d.fiscalYear ? ` · FY ${d.fiscalYear}` : ''}${d.status ? ` · ${d.status}` : ''}` }),
    title: (d) => d.title,
  },
  committees: {
    label: 'Committee', roles: CHAIR, model: Committee,
    filter: { isActive: false }, sort: { updatedAt: -1 }, by: 'updatedBy',
    row: (d) => ({ title: d.name, detail: '', removedAt: d.updatedAt, removedBy: name(d.updatedBy) }),
    title: (d) => d.name,
    restore: async (d, req) => {
      if (await Committee.exists({ _id: { $ne: d._id }, isActive: true, name: d.name })) return { error: 'A committee with that name is already on the list.' }
      d.isActive = true; d.updatedBy = req.user._id; await d.save()
      return 'Committee restored.'
    },
  },
  users: {
    label: 'Account', roles: CHAIR, model: User, archivable: true,
    row: (d) => ({ title: `${d.firstName} ${d.lastName}`.trim(), detail: `${String(d.role || '').replace('sk_', 'SK ').replace('_', ' ')}${d.purok ? ` · ${d.purok}` : ''}` }),
    title: (d) => `${d.firstName} ${d.lastName} (${d.role})`,
    restore: async (d) => {
      d.isActive = d.archivedWasActive !== false
      d.archivedAt = null; d.archivedBy = null; d.archiveReason = ''
      await d.save({ validateBeforeSave: false })
      return 'Account restored. The person can sign in again.'
    },
    // Same clean-up as a real account deletion: pending reward requests, RSVPs, points, notifications
    purge: async (d) => {
      await require('../utils/cleanupUser')(d._id)
      await d.deleteOne()
    },
  },
}

const allowed = (t, user) => t.roles.includes(user.role)
const SENSITIVE = /password|token|code|otp|secret|idPhoto|idDocument/i
// The audit log keeps a copy of what was deleted, without secrets
const snapshot = (doc) => {
  const o = doc.toObject({ depopulate: true })
  for (const k of Object.keys(o)) if (SENSITIVE.test(k)) delete o[k]
  return JSON.stringify(o).slice(0, 8000)
}

const findArchived = (t, id) => {
  if (!mongoose.isValidObjectId(id)) return null
  return t.archivable ? t.model.findOne({ _id: id, ...ARCHIVED }) : t.model.findOne({ _id: id, ...t.filter })
}

// GET /api/archive/summary — how many removed records of each type this person can see
const getSummary = async (req, res) => {
  try {
    const counts = {}
    await Promise.all(Object.entries(TYPES).map(async ([key, t]) => {
      if (!allowed(t, req.user)) return
      counts[key] = await t.model.countDocuments(t.archivable ? ARCHIVED : t.filter)
    }))
    res.json({ counts, canPurge: CHAIR.includes(req.user.role) })
  } catch (e) { serverError(res, e) }
}

// GET /api/archive/:type
const listArchived = async (req, res) => {
  try {
    const t = TYPES[req.params.type]
    if (!t) return res.status(404).json({ message: 'Unknown archive.' })
    if (!allowed(t, req.user)) return res.status(403).json({ message: 'You can’t open this archive.' })
    const by = t.by || (t.archivable ? 'archivedBy' : null)
    let q = t.model.find(t.archivable ? ARCHIVED : t.filter).sort(t.sort || { archivedAt: -1 }).limit(500)
    if (by) q = q.populate(by, 'firstName lastName')
    const docs = await q
    const items = docs.map((d) => ({
      _id: d._id,
      ...(t.archivable ? { removedAt: d.archivedAt, removedBy: name(d.archivedBy), reason: d.archiveReason } : {}),
      ...t.row(d),
    }))
    res.json({ items, money: !!t.money, label: t.label, canPurge: CHAIR.includes(req.user.role) && !t.money })
  } catch (e) { serverError(res, e) }
}

// POST /api/archive/:type/:id/restore
const restoreArchived = async (req, res) => {
  try {
    const t = TYPES[req.params.type]
    if (!t) return res.status(404).json({ message: 'Unknown archive.' })
    if (!allowed(t, req.user)) return res.status(403).json({ message: 'You can’t restore this.' })
    const doc = await findArchived(t, req.params.id)
    if (!doc) return res.status(404).json({ message: `${t.label} not found in the Archive.` })
    const out = t.restore ? await t.restore(doc, req) : (await restoreDoc(doc), `${t.label} restored.`)
    if (out && out.error) return res.status(400).json({ message: out.error })
    await AuditLog.create({
      user: req.user._id, ipAddress: req.ip, userAgent: req.headers['user-agent'],
      action: `RESTORE_${t.label.toUpperCase()}`,
      details: `${name(req.user)} restored ${t.label.toLowerCase()} from the Archive: ${t.title(doc)}`,
    }).catch(() => {})
    res.json({ message: out })
  } catch (e) { serverError(res, e) }
}

// DELETE /api/archive/:type/:id — gone for good. SK Chairperson only; money needs a reason.
const purgeArchived = async (req, res) => {
  try {
    const t = TYPES[req.params.type]
    if (!t) return res.status(404).json({ message: 'Unknown archive.' })
    if (!CHAIR.includes(req.user.role)) return res.status(403).json({ message: 'Only the SK Chairperson can delete permanently.' })
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : ''
    // Money records are part of the books: a voided fund or expense stays voided, never deleted (audit F-02)
    if (t.money) return res.status(400).json({ message: `${/^[aeiou]/i.test(t.label) ? 'An' : 'A'} ${t.label.toLowerCase()} is part of the financial records and is never deleted. It stays voided in the Archive, with its history.` })
    const doc = await findArchived(t, req.params.id)
    if (!doc) return res.status(404).json({ message: `${t.label} not found in the Archive. Only archived records can be deleted.` })
    const copy = snapshot(doc)
    const blocked = t.purge ? await t.purge(doc) : (await doc.deleteOne(), null)
    if (typeof blocked === 'string') return res.status(400).json({ message: blocked })
    await AuditLog.create({
      user: req.user._id, ipAddress: req.ip, userAgent: req.headers['user-agent'],
      action: `PURGE_${t.label.toUpperCase()}`,
      details: `${name(req.user)} permanently deleted ${t.label.toLowerCase()}: ${t.title(doc)}${reason ? `. Reason: ${reason}` : ''}. Record: ${copy}`,
    })
    res.json({ message: `${t.label} deleted permanently.` })
  } catch (e) { serverError(res, e) }
}

// GET /api/archive/:type/:id/history — what happened to a removed record before it was archived
// (the ISO evaluators: the Archive must have history). Built from the record itself — who created,
// approved, changed or voided it — plus the Audit Log entries that name it.
const POPULATE = 'createdBy updatedBy archivedBy recordedBy approvedBy rejectedBy voidedBy budgetHistory.by progressUpdates.postedBy statusHistory.by'
const STEP = { recorded: 'Recorded', approved: 'Approved', rejected: 'Rejected', voided: 'Voided', restored: 'Restored', edited: 'Edited', charged: 'Charged to a program', paid: 'Paid' }
const getHistory = async (req, res) => {
  try {
    const t = TYPES[req.params.type]
    if (!t) return res.status(404).json({ message: 'Unknown archive.' })
    if (!allowed(t, req.user)) return res.status(403).json({ message: 'You can’t open this archive.' })
    let q = findArchived(t, req.params.id)
    if (!q) return res.status(404).json({ message: `${t.label} not found in the Archive.` })
    for (const path of POPULATE.split(' ')) if (t.model.schema.path(path) || t.model.schema.path(path.split('.')[0])) q = q.populate(path, 'firstName lastName role')
    const d = await q.lean()
    if (!d) return res.status(404).json({ message: `${t.label} not found in the Archive.` })
    const ev = []
    const add = (at, what, by, detail = '') => { if (at) ev.push({ at, what, by: by && by.firstName ? `${by.firstName} ${by.lastName}` : '', detail }) }
    // Money records keep every step in statusHistory (never cleared); older records fall back to their fields
    const steps = d.statusHistory || []
    if (steps.length) {
      for (const h of steps) add(h.at, STEP[h.action] || h.action, h.by, [h.reason, h.detail].filter(Boolean).join(' · '))
    } else {
      add(d.createdAt, `${t.label} created`, d.createdBy || d.recordedBy)
      if (d.approvedAt) add(d.approvedAt, 'Approved', d.approvedBy)
      if (d.rejectedAt) add(d.rejectedAt, 'Rejected', d.rejectedBy, d.rejectionReason)
    }
    for (const h of d.budgetHistory || []) add(h.at, 'Budget changed', h.by, `₱${(h.from?.total || 0).toLocaleString('en-PH')} → ₱${(h.to?.total || 0).toLocaleString('en-PH')}${h.reason ? ` — ${h.reason}` : ''}`)
    for (const u of d.progressUpdates || []) add(u.postedAt, u.status ? `Moved to ${u.status}` : 'Progress update', u.postedBy, u.note)
    if (d.updatedAt && d.updatedBy && String(d.updatedAt) !== String(d.createdAt)) add(d.updatedAt, 'Last changed', d.updatedBy)
    if (d.voidedAt && !steps.length) add(d.voidedAt, 'Voided (moved to the Archive)', d.voidedBy, d.voidReason)
    if (d.archivedAt) add(d.archivedAt, 'Moved to the Archive', d.archivedBy, d.archiveReason)
    // Audit Log entries that name this record (restores, edits made before the fields above existed)
    const title = String(t.title(d) || '').replace(/\s*\(₱[^)]*\)\s*$/, '').trim()
    if (title.length >= 3) {
      const esc = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const logs = await AuditLog.find({ details: { $regex: esc, $options: 'i' } }).sort({ createdAt: -1 }).limit(30).populate('user', 'firstName lastName role').lean()
      for (const l of logs) ev.push({ at: l.createdAt, what: l.action.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()), by: l.user ? `${l.user.firstName} ${l.user.lastName}` : '', detail: l.details, log: true })
    }
    ev.sort((a, b) => new Date(b.at) - new Date(a.at))
    res.json({ title: t.title(d), label: t.label, events: ev })
  } catch (e) { serverError(res, e) }
}

// POST /api/archive/year-end { year } — Chairperson: move a finished year's records to the Archive
// (the ISO evaluators: archive projects and events after the year). Events dated in that year or
// earlier, and that fiscal year's PPAs that are done (implemented, liquidated or cancelled). PPAs
// still under way stay. Everything can be restored from the Archive.
const DONE = ['implemented', 'liquidated', 'cancelled', 'completed']
const yearEnd = async (req, res) => {
  try {
    const year = Number(req.body?.year)
    const now = new Date().getFullYear()
    if (!Number.isInteger(year) || year < 2000 || year >= now) return res.status(400).json({ message: `Choose a year that has ended (before ${now}).` })
    const end = new Date(`${year + 1}-01-01T00:00:00+08:00`)
    const stamp = { archivedAt: new Date(), archivedBy: req.user._id, archiveReason: `Year-end archive of ${year}` }
    const [events, ppas] = await Promise.all([
      Meeting.updateMany({ date: { $lt: end } }, { $set: stamp }),
      Program.updateMany({ fiscalYear: { $lte: year }, status: { $in: DONE } }, { $set: stamp }),
    ])
    const nEvents = events.modifiedCount || 0, nPpas = ppas.modifiedCount || 0
    await AuditLog.create({
      user: req.user._id, ipAddress: req.ip, userAgent: req.headers['user-agent'], action: 'YEAR_END_ARCHIVE',
      details: `${req.user.firstName} ${req.user.lastName} archived ${year}: ${nEvents} events and ${nPpas} finished PPAs`,
    })
    res.json({ message: nEvents + nPpas ? `Moved to the Archive: ${nEvents} events and ${nPpas} finished PPAs of ${year} and before.` : `Nothing from ${year} or before was left to archive.`, events: nEvents, ppas: nPpas })
  } catch (e) { serverError(res, e) }
}

module.exports = { getSummary, listArchived, restoreArchived, purgeArchived, yearEnd, getHistory, TYPES }
