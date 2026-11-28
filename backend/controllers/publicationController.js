// controllers/publicationController.js — quarterly statements for KK members (audit F-11, F-27)
// See models/Publication.js. Rules from JMC No. 1 s. 2025 (verified in the text): §4.3.6.1 the SK
// Chairperson, with the SK Treasurer and SK Secretary, prepares the accountability reports;
// §4.3.6.2 certified, detailed statements of actual income/receipts and expenditures at the end of every
// quarter, posted on the SK's public disclosure board and in at least three conspicuous places, and a
// written report made available to KK members at the regular KK assembly.
const mongoose = require('mongoose')
const Publication = require('../models/Publication')
const AuditLog = require('../models/AuditLog')
const serverError = require('../utils/serverError')
const { buildStatement } = require('../utils/statement')

const HEAD = ['admin', 'sk_chairperson']
const isHead = (u) => HEAD.includes(u?.role)
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
const fail = (status, message) => ({ fail: [status, message] })
const who = (u) => `${u.firstName} ${u.lastName}`
const label = (p) => `Q${p.quarter} ${p.fiscalYear} statement`
const people = 'prepared.by reviewed.by certified.by published.by history.by'

// GET /api/publications?year= — officials: all; KK members: published only, without who-did-what IDs
const listPublications = async (req, res) => {
  try {
    const year = Number(req.query.year)
    const q = Number.isInteger(year) ? { fiscalYear: year } : {}
    if (req.user.role === 'kabataan') {
      const list = await Publication.find({ ...q, status: 'published' }).sort({ fiscalYear: -1, quarter: -1 }).populate('prepared.by reviewed.by certified.by published.by', 'firstName lastName role').lean()
      return res.json({
        publications: list.map((p) => ({
          _id: p._id, fiscalYear: p.fiscalYear, quarter: p.quarter, statement: p.statement, correctionReason: p.correctionReason,
          prepared: { name: p.prepared.by && who(p.prepared.by), at: p.prepared.at },
          reviewed: { name: p.reviewed.by && who(p.reviewed.by), at: p.reviewed.at },
          certified: { name: p.certified.by && who(p.certified.by), at: p.certified.at },
          published: { at: p.published.at, places: p.published.places },
        })),
      })
    }
    const list = await Publication.find(q).sort({ fiscalYear: -1, quarter: -1, createdAt: -1 }).populate(people, 'firstName lastName role').lean()
    res.json({ publications: list })
  } catch (error) { serverError(res, error) }
}

// POST /api/publications { fiscalYear, quarter, correctionReason? } — prepare from the records
const preparePublication = async (req, res) => {
  try {
    const fiscalYear = Number(req.body?.fiscalYear)
    const quarter = Number(req.body?.quarter)
    if (!Number.isInteger(fiscalYear) || ![1, 2, 3, 4].includes(quarter)) return res.status(400).json({ message: 'Choose the year and the quarter.' })
    const phToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
    const firstDay = `${fiscalYear}-${String((quarter - 1) * 3 + 1).padStart(2, '0')}-01`
    if (firstDay > phToday) return res.status(400).json({ message: 'That quarter has not started yet.' })
    const open = await Publication.findOne({ fiscalYear, quarter, status: { $in: ['draft', 'under_review', 'certified'] } }).lean()
    if (open) return res.status(400).json({ message: `The Q${quarter} ${fiscalYear} statement is already being prepared. Continue that one.` })
    const live = await Publication.findOne({ fiscalYear, quarter, status: 'published' }).lean()
    const correctionReason = str(req.body?.correctionReason, 500)
    if (live && correctionReason.length < 10) return res.status(400).json({ message: 'This quarter is already published. A corrected statement needs the reason for the correction (it is shown to members).' })
    const p = await Publication.create({
      fiscalYear, quarter, statement: await buildStatement(fiscalYear, quarter),
      prepared: { by: req.user._id, at: new Date() }, replaces: live?._id || null, correctionReason: live ? correctionReason : '',
      history: [{ action: 'prepared', by: req.user._id, at: new Date(), detail: live ? `correction: ${correctionReason}` : '' }],
    })
    await AuditLog.create({ user: req.user._id, action: 'PREPARE_STATEMENT', details: `${who(req.user)} prepared the ${label(p)}${live ? ` (correction: ${correctionReason})` : ''}` })
    res.status(201).json({ message: 'Prepared from the records. Next: another official reviews it.', publication: p })
  } catch (error) { serverError(res, error) }
}

const step = (handler) => async (req, res) => {
  try {
    const p = mongoose.isValidObjectId(String(req.params.id)) ? await Publication.findById(req.params.id) : null
    if (!p) return res.status(404).json({ message: 'Statement not found.' })
    const out = await handler(p, req)
    if (out.fail) return res.status(out.fail[0]).json({ message: out.fail[1] })
    p.history.push({ action: out.action, by: req.user._id, at: new Date(), detail: out.detail || '' })
    await p.save()
    await AuditLog.create({ user: req.user._id, action: out.log, details: `${who(req.user)}: ${label(p)} — ${out.action}${out.detail ? `: ${out.detail}` : ''}` })
    res.json({ message: out.message, publication: p })
  } catch (error) { serverError(res, error) }
}

// PUT /:id/refresh — a draft or one under review is worked out again from the records
const refreshPublication = step(async (p) => {
  if (!['draft', 'under_review'].includes(p.status)) return fail(400, 'A certified statement is frozen. Prepare a corrected one instead.')
  p.statement = await buildStatement(p.fiscalYear, p.quarter)
  p.markModified('statement')
  if (p.status === 'under_review') { p.status = 'draft'; p.reviewed = { by: null, at: null, note: '' } }
  return { action: 'refreshed', log: 'PREPARE_STATEMENT', message: 'Worked out again from the records. It needs a new review.' }
})

// PUT /:id/review { note? } — an official other than whoever prepared it
const reviewPublication = step(async (p, req) => {
  if (p.status !== 'draft') return fail(400, 'Only a prepared statement is reviewed.')
  if (String(p.prepared.by) === String(req.user._id)) return fail(403, 'You prepared it, so another official reviews it.')
  p.status = 'under_review'
  p.reviewed = { by: req.user._id, at: new Date(), note: str(req.body?.note, 500) }
  return { action: 'reviewed', detail: p.reviewed.note, log: 'REVIEW_STATEMENT', message: 'Reviewed. Next: the SK Chairperson certifies it.' }
})

// PUT /:id/certify — the SK Chairperson certifies it; the figures are frozen from now on
const certifyPublication = step(async (p, req) => {
  if (p.status !== 'under_review') return fail(400, 'It must be reviewed first.')
  if (!isHead(req.user)) return fail(403, 'The SK Chairperson certifies the statement.')
  p.status = 'certified'
  p.certified = { by: req.user._id, at: new Date(), note: str(req.body?.note, 500) }
  return { action: 'certified', log: 'CERTIFY_STATEMENT', message: 'Certified. The figures are now frozen. Publish it once it is posted.' }
})

// PUT /:id/publish { places } — members see it; where it was posted is recorded
const publishPublication = step(async (p, req) => {
  if (p.status !== 'certified') return fail(400, 'Only a certified statement is published.')
  const places = str(req.body?.places, 300)
  if (places.length < 10) return fail(400, 'Write where it was posted: the SK public disclosure board and at least three conspicuous places (§4.3.6.2).')
  p.status = 'published'
  p.published = { by: req.user._id, at: new Date(), places, note: '' }
  if (p.replaces) await Publication.updateOne({ _id: p.replaces }, { $set: { status: 'replaced' }, $push: { history: { action: 'replaced', by: req.user._id, at: new Date(), detail: `by a corrected statement: ${p.correctionReason}` } } })
  return { action: 'published', detail: places, log: 'PUBLISH_STATEMENT', message: 'Published. KK members can now see it.' }
})

// PUT /:id/withdraw { reason } — a statement not yet published is set aside (kept)
const withdrawPublication = step(async (p, req) => {
  if (!['draft', 'under_review', 'certified'].includes(p.status)) return fail(400, 'A published statement is not withdrawn; prepare a corrected one instead.')
  const reason = str(req.body?.reason, 300)
  if (reason.length < 5) return fail(400, 'Write why it is set aside.')
  p.status = 'withdrawn'
  return { action: 'withdrawn', detail: reason, log: 'WITHDRAW_STATEMENT', message: 'Set aside. The record is kept.' }
})

module.exports = { listPublications, preparePublication, refreshPublication, reviewPublication, certifyPublication, publishPublication, withdrawPublication }
