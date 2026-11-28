// controllers/councilController.js — SK officials' terms and the record of past councils
// (the ISO evaluators: the year of each official's term, their status after it, and a record
// of previous officials). The SK Chairperson keeps it; everyone signed in can read it.
const mongoose = require('mongoose')
const CouncilTerm = require('../models/CouncilTerm')
const User = require('../models/User')
const AuditLog = require('../models/AuditLog')
const serverError = require('../utils/serverError')

const OFFICIAL_ROLES = ['admin', 'sk_chairperson', 'sk_secretary', 'sk_treasurer', 'sk_kagawad']
const POSITION = { admin: 'SK Chairperson', sk_chairperson: 'SK Chairperson', sk_secretary: 'SK Secretary', sk_treasurer: 'SK Treasurer', sk_kagawad: 'SK Member' }
const ORDER = ['sk_chairperson', 'admin', 'sk_secretary', 'sk_treasurer', 'sk_kagawad']
const isId = (v) => typeof v === 'string' && mongoose.Types.ObjectId.isValid(v)
const year = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 1990 && n <= 2100 ? n : null }

// Check { startYear, endYear, officials } from a form. Returns { error } or the clean values.
const readTerm = (b = {}) => {
  const startYear = year(b.startYear), endYear = year(b.endYear)
  if (!startYear || !endYear) return { error: 'Enter the first and last year of the term.' }
  if (endYear < startYear) return { error: 'The term ends before it starts.' }
  const officials = (Array.isArray(b.officials) ? b.officials : [])
    .map((o) => ({ name: String(o?.name || '').trim().slice(0, 120), position: String(o?.position || '').trim().slice(0, 80) }))
    .filter((o) => o.name && o.position)
  if (!officials.length) return { error: 'List at least one official with their position.' }
  return { startYear, endYear, officials, notes: String(b.notes || '').trim().slice(0, 500) }
}

// GET /api/council/terms — past councils, newest first
const listTerms = async (req, res) => {
  try {
    const terms = await CouncilTerm.find().sort({ startYear: -1, endYear: -1 }).lean()
    res.json({ terms })
  } catch (error) { serverError(res, error) }
}

// POST /api/council/terms — Chairperson records a past council
const createTerm = async (req, res) => {
  try {
    const v = readTerm(req.body)
    if (v.error) return res.status(400).json({ message: v.error })
    if (await CouncilTerm.exists({ startYear: v.startYear, endYear: v.endYear })) return res.status(400).json({ message: `The ${v.startYear}–${v.endYear} council is already recorded. Edit it instead.` })
    const term = await CouncilTerm.create({ ...v, createdBy: req.user._id })
    await AuditLog.create({ user: req.user._id, action: 'CREATE_COUNCIL_TERM', details: `Recorded the ${v.startYear}–${v.endYear} SK council (${v.officials.length} officials)` })
    res.status(201).json({ message: 'Council recorded.', term })
  } catch (error) { serverError(res, error) }
}

// POST /api/council/terms/current — save today's officials as a council of the given term
const saveCurrentCouncil = async (req, res) => {
  try {
    const startYear = year(req.body.startYear), endYear = year(req.body.endYear)
    if (!startYear || !endYear || endYear < startYear) return res.status(400).json({ message: 'Enter the first and last year of the term.' })
    const people = await User.find({ role: { $in: OFFICIAL_ROLES }, isActive: true }).select('firstName lastName role position').lean()
    if (!people.length) return res.status(400).json({ message: 'There are no active SK officials to save.' })
    people.sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role) || a.lastName.localeCompare(b.lastName))
    const officials = people.map((p) => ({ name: `${p.firstName} ${p.lastName}`, position: POSITION[p.role] }))
    const existing = await CouncilTerm.findOne({ startYear, endYear })
    const term = existing
      ? Object.assign(existing, { officials, updatedBy: req.user._id })
      : new CouncilTerm({ startYear, endYear, officials, createdBy: req.user._id })
    await term.save()
    await AuditLog.create({ user: req.user._id, action: 'SAVE_COUNCIL_TERM', details: `Saved the current SK council as the ${startYear}–${endYear} term (${officials.length} officials)` })
    res.status(existing ? 200 : 201).json({ message: `The ${startYear}–${endYear} council was saved to the record.`, term })
  } catch (error) { serverError(res, error) }
}

// PUT /api/council/terms/:id
const updateTerm = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Council not found.' })
    const v = readTerm(req.body)
    if (v.error) return res.status(400).json({ message: v.error })
    const term = await CouncilTerm.findById(req.params.id)
    if (!term) return res.status(404).json({ message: 'Council not found.' })
    if (term.status !== 'past' || term.turnover?.at) return res.status(409).json({ message: 'This term was recorded through the handover. Its officials are kept as they were; only typed records of older councils can be edited.' })
    Object.assign(term, v, { updatedBy: req.user._id })
    await term.save()
    await AuditLog.create({ user: req.user._id, action: 'UPDATE_COUNCIL_TERM', details: `Edited the ${v.startYear}–${v.endYear} SK council record` })
    res.json({ message: 'Council updated.', term })
  } catch (error) { serverError(res, error) }
}

// DELETE /api/council/terms/:id — remove a wrong entry (it is a record typed by the SK)
const deleteTerm = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Council not found.' })
    const found = await CouncilTerm.findById(req.params.id)
    if (!found) return res.status(404).json({ message: 'Council not found.' })
    if (found.status === 'active' || found.turnover?.at || (found.status === 'past' && found.officials.some((o) => o.user))) {
      return res.status(409).json({ message: 'This term is part of the SK’s history and is kept. Only typed records of older councils, or an incoming council before its turnover, can be removed.' })
    }
    const term = await CouncilTerm.findByIdAndDelete(req.params.id)
    await AuditLog.create({ user: req.user._id, action: 'DELETE_COUNCIL_TERM', details: `Removed the ${term.startYear}–${term.endYear} SK council record: ${term.officials.map((o) => `${o.name} (${o.position})`).join(', ')}` })
    res.json({ message: 'Council record removed.' })
  } catch (error) { serverError(res, error) }
}

// PUT /api/council/officials/:id/term — an official's term years { termStart, termEnd }
const setOfficialTerm = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Official not found.' })
    const termStart = year(req.body.termStart), termEnd = year(req.body.termEnd)
    if (!termStart || !termEnd) return res.status(400).json({ message: 'Enter the first and last year of the term.' })
    if (termEnd < termStart) return res.status(400).json({ message: 'The term ends before it starts.' })
    const user = await User.findOne({ _id: req.params.id, role: { $in: OFFICIAL_ROLES } })
    if (!user) return res.status(404).json({ message: 'Official not found.' })
    user.termStart = termStart
    user.termEnd = termEnd
    await user.save()
    await AuditLog.create({ user: req.user._id, action: 'SET_OFFICIAL_TERM', details: `Set ${user.firstName} ${user.lastName}'s term: ${termStart}–${termEnd}` })
    res.json({ message: 'Term saved.', user: { _id: user._id, termStart, termEnd } })
  } catch (error) { serverError(res, error) }
}

// ── Handover (audit F-01) ────────────────────────────────────────────────────────────────
// 1. Record the incoming council: elected Chairperson and SK Members, appointed Secretary and
//    Treasurer, each an existing account. 2. Turnover: the council in office becomes past, outgoing
//    officials become KK members (every record they made stays theirs), the incoming officials get
//    their positions, and the new term becomes active. Logged in the Audit Logs.
const SK_ROLE = { sk_chairperson: 'SK Chairperson', sk_secretary: 'SK Secretary', sk_treasurer: 'SK Treasurer', sk_kagawad: 'SK Member' }
const MAX_MEMBERS = 7 // elected SK Members besides the Chairperson
const KIND = { sk_chairperson: 'elected', sk_kagawad: 'elected', sk_secretary: 'appointed', sk_treasurer: 'appointed' }

// Check the incoming officials. Returns { error } or { officials, users }
const readIncoming = async (list) => {
  const rows = (Array.isArray(list) ? list : []).filter((o) => o && isId(String(o.user || '')) && SK_ROLE[o.role])
  if (!rows.length) return { error: 'Choose the incoming officials.' }
  const ids = rows.map((o) => String(o.user))
  if (new Set(ids).size !== ids.length) return { error: 'A person can hold only one position.' }
  const count = (r) => rows.filter((o) => o.role === r).length
  if (count('sk_chairperson') !== 1) return { error: 'Choose exactly one SK Chairperson.' }
  if (count('sk_secretary') > 1 || count('sk_treasurer') > 1) return { error: 'There is only one SK Secretary and one SK Treasurer.' }
  if (count('sk_kagawad') > MAX_MEMBERS) return { error: `There are at most ${MAX_MEMBERS} SK Members.` }
  const users = await User.find({ _id: { $in: ids }, archivedAt: null }).select('firstName lastName role isActive idVerified').lean()
  if (users.length !== ids.length) return { error: 'One of the chosen accounts no longer exists.' }
  const bad = users.find((u) => u.isActive === false || u.role === 'system_admin')
  if (bad) return { error: `${bad.firstName} ${bad.lastName} can’t be an SK official (inactive or technical account).` }
  const unverified = users.find((u) => u.role === 'kabataan' && !u.idVerified)
  if (unverified) return { error: `Verify ${unverified.firstName} ${unverified.lastName}’s residency first.` }
  const byId = Object.fromEntries(users.map((u) => [String(u._id), u]))
  const officials = rows.map((o) => {
    const u = byId[String(o.user)]
    return { name: `${u.firstName} ${u.lastName}`, position: SK_ROLE[o.role], user: u._id, role: o.role, kind: KIND[o.role] }
  })
  officials.sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role))
  return { officials, users }
}

// PUT /api/council/terms/incoming { startYear, endYear, officials: [{ user, role }] } — record or update the incoming council
const saveIncoming = async (req, res) => {
  try {
    const startYear = year(req.body.startYear), endYear = year(req.body.endYear)
    if (!startYear || !endYear || endYear < startYear) return res.status(400).json({ message: 'Enter the first and last year of the new term.' })
    const v = await readIncoming(req.body.officials)
    if (v.error) return res.status(400).json({ message: v.error })
    let term = await CouncilTerm.findOne({ status: 'incoming' })
    if (term) Object.assign(term, { startYear, endYear, officials: v.officials, updatedBy: req.user._id })
    else term = new CouncilTerm({ startYear, endYear, officials: v.officials, status: 'incoming', createdBy: req.user._id })
    await term.save()
    await AuditLog.create({ user: req.user._id, action: 'SAVE_INCOMING_COUNCIL', details: `Recorded the incoming ${startYear}–${endYear} SK council: ${v.officials.map((o) => `${o.name} (${o.position}, ${o.kind})`).join(', ')}` })
    res.json({ message: 'Incoming council saved. Do the turnover when the new officials take office.', term })
  } catch (error) { serverError(res, error) }
}

// POST /api/council/terms/:id/turnover { inventoryDone: true, notes? }
const turnover = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Council not found.' })
    const incoming = await CouncilTerm.findById(req.params.id)
    if (!incoming) return res.status(404).json({ message: 'Council not found.' })
    if (incoming.status !== 'incoming') return res.status(400).json({ message: 'Only an incoming council can take office.' })
    if (req.body?.inventoryDone !== true) return res.status(400).json({ message: 'Confirm that the outgoing officials turned over the properties, financial records, documents and money accountabilities (inventory).' })
    // check the chosen accounts again: things may have changed since the council was recorded
    const v = await readIncoming(incoming.officials.map((o) => ({ user: o.user, role: o.role })))
    if (v.error) return res.status(400).json({ message: v.error })
    const now = new Date()
    const incomingIds = new Set(incoming.officials.map((o) => String(o.user)))

    // the council in office: close it, or (first handover) save today's officials as the past term
    const outgoingUsers = await User.find({ role: { $in: OFFICIAL_ROLES }, archivedAt: null }).select('firstName lastName role termStart termEnd idVerified').lean()
    let past = await CouncilTerm.findOne({ status: 'active' })
    if (past) {
      past.status = 'past'; past.endedAt = now; past.updatedBy = req.user._id
    } else if (outgoingUsers.length) {
      const starts = outgoingUsers.map((u) => u.termStart).filter(Boolean)
      past = new CouncilTerm({
        startYear: starts.length ? Math.min(...starts) : incoming.startYear - 3, endYear: incoming.startYear, status: 'past', endedAt: now, createdBy: req.user._id,
        officials: outgoingUsers.sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role))
          .map((u) => ({ name: `${u.firstName} ${u.lastName}`, position: POSITION[u.role], user: u._id, role: u.role === 'admin' ? 'sk_chairperson' : u.role, kind: KIND[u.role === 'admin' ? 'sk_chairperson' : u.role] })),
        notes: starts.length ? 'Saved automatically at the turnover.' : 'Saved automatically at the turnover. The first year was not recorded; it is shown as three years before the new term.',
      })
    }

    // positions change in one database command (outgoing → KK member; incoming → their position)
    const ops = []
    for (const u of outgoingUsers) {
      if (incomingIds.has(String(u._id))) continue
      // An SK official is a resident (elected by, or appointed from, the KK), so their residency carries
      // over as verified; otherwise they would wait in the verification queue like a new sign-up.
      const residency = u.idVerified ? {} : { idVerified: true, idVerifiedAt: now, idVerifiedBy: req.user._id }
      ops.push({ updateOne: { filter: { _id: u._id }, update: { $set: { role: 'kabataan', position: '', termEnd: u.termEnd || incoming.startYear, ...residency } } } })
    }
    for (const o of incoming.officials) {
      ops.push({ updateOne: { filter: { _id: o.user }, update: { $set: { role: o.role, termStart: incoming.startYear, termEnd: incoming.endYear } } } })
    }
    if (past) await past.save()
    await User.bulkWrite(ops, { ordered: true })
    incoming.status = 'active'
    incoming.startedAt = now
    incoming.turnover = { at: now, by: req.user._id, inventoryDone: true, notes: typeof req.body.notes === 'string' ? req.body.notes.trim().slice(0, 500) : '' }
    incoming.updatedBy = req.user._id
    await incoming.save()

    const leaving = outgoingUsers.filter((u) => !incomingIds.has(String(u._id))).map((u) => `${u.firstName} ${u.lastName} (${POSITION[u.role]})`)
    await AuditLog.create({
      user: req.user._id, action: 'SK_TURNOVER',
      details: `${req.user.firstName} ${req.user.lastName} completed the turnover to the ${incoming.startYear}–${incoming.endYear} SK council. In office: ${incoming.officials.map((o) => `${o.name} (${o.position})`).join(', ')}. Former officials, now KK members: ${leaving.join(', ') || 'none'}. Their residency is carried over as verified. Inventory of properties, records and money accountabilities confirmed.`,
    })
    res.json({ message: `The ${incoming.startYear}–${incoming.endYear} council is now in office. Former officials keep everything they recorded; they now sign in as KK members.`, term: incoming })
  } catch (error) { serverError(res, error) }
}

module.exports = { listTerms, createTerm, saveCurrentCouncil, updateTerm, deleteTerm, setOfficialTerm, saveIncoming, turnover, OFFICIAL_ROLES }
