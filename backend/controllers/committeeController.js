// controllers/committeeController.js — SK committees (kept by the SK Chairperson)
const mongoose = require('mongoose')
const Committee = require('../models/Committee')
const Program = require('../models/Program')
const User = require('../models/User')
const AuditLog = require('../models/AuditLog')
const serverError = require('../utils/serverError')
const { DEFAULT_COMMITTEES } = require('../config/budget')

const OFFICER_ROLES = ['sk_chairperson', 'sk_secretary', 'sk_treasurer', 'sk_kagawad']

// Start the list with the committees the SK named, the first time anyone asks for it
const ensureDefaults = async () => {
  if (await Committee.estimatedDocumentCount()) return
  await Committee.insertMany(DEFAULT_COMMITTEES.map((name) => ({ name })), { ordered: false }).catch(() => {})
}

const readName = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '')
const readHead = async (v) => {
  if (v === null || v === '' || v === undefined) return { head: null }
  if (!mongoose.isValidObjectId(v)) return { error: 'Choose an SK official as the head.' }
  const u = await User.findById(v).select('role isActive')
  if (!u || !OFFICER_ROLES.includes(u.role) || u.isActive === false) return { error: 'The head must be an active SK official.' }
  return { head: u._id }
}

// GET /api/committees
const listCommittees = async (req, res) => {
  try {
    await ensureDefaults()
    const committees = await Committee.find({ isActive: true }).populate('head', 'firstName lastName role').sort({ name: 1 })
    res.json({ committees })
  } catch (e) { serverError(res, e) }
}

// POST /api/committees  { name, head? }
const createCommittee = async (req, res) => {
  try {
    const name = readName(req.body.name)
    if (name.length < 3 || name.length > 80) return res.status(400).json({ message: 'Write the committee name (3–80 characters), e.g. Committee on Education.' })
    const h = await readHead(req.body.head)
    if (h.error) return res.status(400).json({ message: h.error })
    const existing = await Committee.findOne({ name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') })
    if (existing && existing.isActive) return res.status(400).json({ message: 'That committee is already on the list.' })
    const c = existing
      ? Object.assign(existing, { isActive: true, head: h.head, updatedBy: req.user._id })
      : new Committee({ name, head: h.head, createdBy: req.user._id, updatedBy: req.user._id })
    await c.save()
    await AuditLog.create({ user: req.user._id, action: 'CREATE_COMMITTEE', details: `${req.user.firstName} ${req.user.lastName} added ${c.name}` }).catch(() => {})
    await c.populate('head', 'firstName lastName role')
    res.status(201).json({ message: 'Committee added.', committee: c })
  } catch (e) { serverError(res, e) }
}

// PUT /api/committees/:id  { name?, head? }
const updateCommittee = async (req, res) => {
  try {
    const c = mongoose.isValidObjectId(req.params.id) ? await Committee.findById(req.params.id) : null
    if (!c || !c.isActive) return res.status(404).json({ message: 'Committee not found.' })
    const before = c.name
    if (req.body.name !== undefined) {
      const name = readName(req.body.name)
      if (name.length < 3 || name.length > 80) return res.status(400).json({ message: 'Write the committee name (3–80 characters).' })
      const clash = await Committee.findOne({ _id: { $ne: c._id }, isActive: true, name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') })
      if (clash) return res.status(400).json({ message: 'Another committee already has that name.' })
      c.name = name
    }
    if (req.body.head !== undefined) {
      const h = await readHead(req.body.head)
      if (h.error) return res.status(400).json({ message: h.error })
      c.head = h.head
    }
    c.updatedBy = req.user._id
    await c.save()
    // PPAs name their committee; keep them pointing at it after a rename
    if (before !== c.name) await Program.updateMany({ personResponsible: before }, { personResponsible: c.name })
    await AuditLog.create({ user: req.user._id, action: 'UPDATE_COMMITTEE', details: `${req.user.firstName} ${req.user.lastName} updated ${before}${before !== c.name ? ` → ${c.name}` : ''}` }).catch(() => {})
    await c.populate('head', 'firstName lastName role')
    res.json({ message: 'Committee updated.', committee: c })
  } catch (e) { serverError(res, e) }
}

// DELETE /api/committees/:id — kept for the record, hidden from the lists
const removeCommittee = async (req, res) => {
  try {
    const c = mongoose.isValidObjectId(req.params.id) ? await Committee.findById(req.params.id) : null
    if (!c || !c.isActive) return res.status(404).json({ message: 'Committee not found.' })
    c.isActive = false
    c.updatedBy = req.user._id
    await c.save()
    await AuditLog.create({ user: req.user._id, action: 'REMOVE_COMMITTEE', details: `${req.user.firstName} ${req.user.lastName} removed ${c.name}` }).catch(() => {})
    res.json({ message: 'Committee moved to the Archive. PPAs already assigned to it keep the name.' })
  } catch (e) { serverError(res, e) }
}

module.exports = { listCommittees, createCommittee, updateCommittee, removeCommittee }
