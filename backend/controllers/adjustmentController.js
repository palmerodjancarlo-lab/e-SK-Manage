// controllers/adjustmentController.js — Budget adjustment requests (audit F-13): realignments between
// PPAs / expense classes and supplemental budgets, inside Annual Budget. See models/BudgetAdjustment.js
// for the rules used (JMC No. 1 s. 2025, verified) and what is still to confirm. A request moves no
// money and authorizes no spending; only "apply", by the Chairperson after every step, changes the
// program budgets — and it checks everything again first.
const mongoose = require('mongoose')
const BudgetAdjustment = require('../models/BudgetAdjustment')
const AnnualBudget = require('../models/AnnualBudget')
const Program = require('../models/Program')
const AuditLog = require('../models/AuditLog')
const serverError = require('../utils/serverError')
const money = require('../utils/money')
const { checkAdjustment, snapshotOriginal, peso } = require('../utils/budgetLedger')
const { appropriationOf, coBudgetError } = require('../config/budget')

const HEAD = ['admin', 'sk_chairperson']
const isHead = (u) => HEAD.includes(u?.role)
const FIELD = { ps: 'personnelServices', mooe: 'mooe', co: 'capitalOutlay' }
const CLS = Object.keys(FIELD)
const OPEN = ['requested', 'sk_approved', 'for_review', 'ready']
const OK_REVIEW = ['operative', 'operative_conditions', 'deemed_approved']
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
const date = (v) => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d : null }
const isUrl = (v) => typeof v === 'string' && /^https:\/\//.test(v.trim())
const total = (a) => money.sum(a.lines.map((l) => l.amount))
const phToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
const log = (req, action, details) => AuditLog.create({ user: req.user._id, action, details: `${req.user.firstName} ${req.user.lastName}: ${details}` })
const step = (a, req, action, detail = '') => a.history.push({ action, by: req.user._id, at: new Date(), detail })

// Does it go through the Sangguniang Bayan review? A supplemental budget does; a realignment only when
// the SK handles it as a supplemental budget (whether it must is to confirm — see the model).
const needsReview = (a) => a.type === 'supplemental' || a.route === 'supplemental'
// The status that follows from the steps recorded so far
const statusOf = (a) => {
  if (['applied', 'disapproved', 'inoperative', 'withdrawn'].includes(a.status)) return a.status
  if (a.skDecision?.decision !== 'approved') return 'requested'
  if (!needsReview(a)) return a.route === 'resolution_confirmed' ? 'ready' : 'sk_approved'
  if (OK_REVIEW.includes(a.review?.result)) return 'ready'
  if (a.submission?.date && !a.review?.result) return 'for_review'
  return 'sk_approved'
}
const load = (id) => (mongoose.isValidObjectId(String(id)) ? BudgetAdjustment.findById(id) : null)
const populated = (q) => q.populate('lines.fromProgram lines.toProgram', 'title').populate('requestedBy certification.by skDecision.by routeConfirmation.by review.by applied.by history.by', 'firstName lastName role')

// GET /api/budget/adjustments?year=
const listAdjustments = async (req, res) => {
  try {
    const year = Number(req.query.year)
    const adjustments = await populated(BudgetAdjustment.find(Number.isInteger(year) ? { fiscalYear: year } : {}).sort({ createdAt: -1 })).lean()
    res.json({ adjustments })
  } catch (error) { serverError(res, error) }
}

// GET /api/budget/adjustments/check — what a draft would do (nothing is saved)
const readLines = (type, rows) => (Array.isArray(rows) ? rows : []).map((r) => ({
  fromProgram: type === 'realignment' && mongoose.isValidObjectId(String(r?.fromProgram || '')) ? String(r.fromProgram) : null,
  fromClass: type === 'realignment' && CLS.includes(r?.fromClass) ? r.fromClass : '',
  toProgram: mongoose.isValidObjectId(String(r?.toProgram || '')) ? String(r.toProgram) : null,
  toClass: CLS.includes(r?.toClass) ? r.toClass : '',
  amount: money.round(r?.amount),
}))
const lineError = (type, lines) => {
  if (!lines.length) return 'Add at least one line.'
  for (const l of lines) {
    if (!l.toProgram || !l.toClass) return 'Choose the program and the part of its budget (staff pay, supplies & activities, equipment) that receives the money.'
    if (type === 'realignment' && (!l.fromProgram || !l.fromClass)) return 'Choose the program and the part of its budget the money comes from.'
    if (!(l.amount > 0)) return 'Enter the amount of each line.'
  }
  return null
}

// POST /api/budget/adjustments { fiscalYear, type, lines, reason, sourceOfFunds?, documents }
const createAdjustment = async (req, res) => {
  try {
    const b = req.body || {}
    const fiscalYear = Number(b.fiscalYear)
    const type = ['realignment', 'supplemental'].includes(b.type) ? b.type : null
    if (!type) return res.status(400).json({ message: 'Choose a realignment or a supplemental budget.' })
    const ab = await AnnualBudget.findOne({ fiscalYear }).lean()
    if (!ab) return res.status(400).json({ message: `FY ${fiscalYear} has no Annual Budget.` })
    if (ab.status !== 'approved') return res.status(400).json({ message: `The FY ${fiscalYear} Annual Budget is still a draft: its program budgets can still be edited directly. Adjustments are for an approved budget.` })
    const lines = readLines(type, b.lines)
    const lErr = lineError(type, lines)
    if (lErr) return res.status(400).json({ message: lErr })
    const reason = str(b.reason, 1000)
    if (reason.length < 15) return res.status(400).json({ message: 'Explain why the change is needed (at least 15 characters).' })
    const sourceOfFunds = { basis: ['certified_available', 'new_revenue'].includes(b.sourceOfFunds?.basis) ? b.sourceOfFunds.basis : '', description: str(b.sourceOfFunds?.description, 300) }
    if (type === 'supplemental' && (!sourceOfFunds.basis || sourceOfFunds.description.length < 5)) {
      return res.status(400).json({ message: 'Say where the money comes from: funds actually available (to be certified by the SK Treasurer), or a new revenue source (JMC No. 1 s. 2025 §4.3.3.2).' })
    }
    const documents = (Array.isArray(b.documents) ? b.documents : []).filter((d) => isUrl(d?.url)).map((d) => ({ name: str(d.name, 120) || 'Supporting document', url: d.url.trim(), by: req.user._id }))
    if (!documents.length) return res.status(400).json({ message: 'Attach at least one supporting document (e.g. the request letter, justification or the draft resolution).' })
    const check = await checkAdjustment({ fiscalYear, type, lines, extra: type === 'supplemental' ? money.sum(lines.map((l) => l.amount)) : 0 })
    if (check.errors.length) return res.status(400).json({ message: check.errors.join(' '), ...check })
    const a = await BudgetAdjustment.create({
      fiscalYear, type, lines, reason, sourceOfFunds, documents, requestedBy: req.user._id,
      history: [{ action: 'requested', by: req.user._id, at: new Date(), detail: `${lines.length} line(s), ${peso(money.sum(lines.map((l) => l.amount)))}` }],
    })
    await log(req, 'REQUEST_BUDGET_ADJUSTMENT', `requested a FY ${fiscalYear} ${type} of ${peso(total(a))}. Reason: ${reason}`)
    res.status(201).json({ message: 'Request saved. Nothing changes in the budget until it is approved and applied.', adjustment: a, warnings: check.warnings })
  } catch (error) { serverError(res, error) }
}

// POST /api/budget/adjustments/check — the same checks, without saving
const previewAdjustment = async (req, res) => {
  try {
    const b = req.body || {}
    const type = ['realignment', 'supplemental'].includes(b.type) ? b.type : null
    const lines = readLines(type, b.lines)
    const lErr = lineError(type, lines)
    if (!type || lErr) return res.json({ errors: [lErr || 'Choose the type.'], warnings: [], sources: [] })
    res.json(await checkAdjustment({ fiscalYear: Number(b.fiscalYear), type, lines, extra: type === 'supplemental' ? money.sum(lines.map((l) => l.amount)) : 0 }))
  } catch (error) { serverError(res, error) }
}

// A step that is refused returns fail(status, message); nothing is saved then
const fail = (status, message) => ({ fail: [status, message] })
// Run a step on an open request: find it, refuse closed ones, save, log
const onOpen = (handler) => async (req, res) => {
  try {
    const a = await load(req.params.id)
    if (!a) return res.status(404).json({ message: 'Request not found.' })
    if (!OPEN.includes(a.status)) return res.status(400).json({ message: `This request is already ${a.status.replace('_', ' ')}.` })
    const out = await handler(a, req, res)
    if (out.fail) return res.status(out.fail[0]).json({ message: out.fail[1] }) // nothing was saved
    a.status = statusOf(a)
    await a.save()
    await log(req, out.action, `FY ${a.fiscalYear} ${a.type} of ${peso(total(a))} — ${out.detail}`)
    res.json({ message: out.message, adjustment: a })
  } catch (error) { serverError(res, error) }
}

// PUT /:id/certify { amount, note } — the SK Treasurer certifies the funds actually available
const certify = onOpen(async (a, req, res) => {
  const amount = money.round(req.body?.amount)
  if (!(amount > 0)) return fail(400, 'Enter the amount of funds actually available that you certify.')
  if (a.skDecision.decision === 'approved') return fail(400, 'The SK already decided on it; the certification comes before.')
  a.certification = { by: req.user._id, at: new Date(), amount, note: str(req.body?.note, 300) }
  step(a, req, 'certified', `${peso(amount)} certified available`)
  return { action: 'CERTIFY_FUNDS', detail: `the SK Treasurer certified ${peso(amount)} available`, message: 'Certification recorded.' }
})

// PUT /:id/decision { decision, resolutionNumber, resolutionDate, documentUrl, majority, reason } — the SK's action, recorded by the Chairperson
const decide = onOpen(async (a, req, res) => {
  if (a.skDecision.decision) return fail(400, 'The SK’s decision is already recorded.')
  const b = req.body || {}
  if (b.decision === 'disapproved') {
    const reason = str(b.reason, 500)
    if (reason.length < 5) return fail(400, 'Write what the SK decided and why.')
    a.skDecision = { decision: 'disapproved', reason, by: req.user._id, at: new Date() }
    a.status = 'disapproved'
    step(a, req, 'disapproved', reason)
    return { action: 'DISAPPROVE_BUDGET_ADJUSTMENT', detail: `not approved by the SK: ${reason}`, message: 'Recorded: the SK did not approve it. Nothing changes.' }
  }
  if (b.decision !== 'approved') return fail(400, 'Choose approved or not approved.')
  const resolutionNumber = str(b.resolutionNumber, 60)
  const resolutionDate = date(b.resolutionDate)
  if (!resolutionNumber || !resolutionDate) return fail(400, 'Enter the SK Resolution number and date (JMC No. 1 s. 2025 §4.3.3.1).')
  if (!isUrl(b.documentUrl)) return fail(400, 'Attach the signed SK Resolution.')
  if (b.majority !== true) return fail(400, 'Confirm the resolution was approved by a majority of all SK members (§4.3.3.1).')
  if (a.type === 'supplemental' && a.sourceOfFunds.basis === 'certified_available') {
    if (!a.certification?.at) return fail(400, 'The SK Treasurer must first certify the funds actually available (§4.3.3.2.1).')
    if (a.certification.amount < total(a)) return fail(400, `The SK Treasurer certified ${peso(a.certification.amount)}; this supplemental budget is ${peso(total(a))}.`)
  }
  const check = await checkAdjustment({ fiscalYear: a.fiscalYear, type: a.type, lines: a.lines, extra: a.type === 'supplemental' ? total(a) : 0, excludeId: a._id })
  if (check.errors.length) return fail(400, check.errors.join(' '))
  a.skDecision = { decision: 'approved', resolutionNumber, resolutionDate, documentUrl: b.documentUrl.trim(), majority: true, by: req.user._id, at: new Date() }
  step(a, req, 'sk_approved', `SK Resolution No. ${resolutionNumber}`)
  return { action: 'APPROVE_BUDGET_ADJUSTMENT', detail: `approved by SK Resolution No. ${resolutionNumber}`, message: needsReview(a) ? 'Recorded. Next: post the resolution and submit it for review by the Sangguniang Bayan.' : 'Recorded. Next: record how it was confirmed whether a supplemental budget is needed.' }
})

// PUT /:id/route { route, authority?, reference?, date? } — realignment: supplemental budget, or confirmed that the resolution suffices
const setRoute = onOpen(async (a, req, res) => {
  if (a.type !== 'realignment') return fail(400, 'Only a realignment needs this.')
  const route = req.body?.route
  if (route === 'supplemental') {
    a.route = 'supplemental'
    step(a, req, 'route', 'Handled as a supplemental budget (goes through the review)')
    return { action: 'SET_ADJUSTMENT_ROUTE', detail: 'handled as a supplemental budget', message: 'It will go through posting and review as a supplemental budget.' }
  }
  if (route !== 'resolution_confirmed') return fail(400, 'Choose how it is handled.')
  const authority = str(req.body?.authority, 120)
  const reference = str(req.body?.reference, 120)
  const when = date(req.body?.date)
  if (authority.length < 3 || reference.length < 3 || !when) return fail(400, 'Record who confirmed that the SK Resolution is enough (e.g. Municipal Budget Office), their reference (letter No., or name and position), and the date.')
  a.route = 'resolution_confirmed'
  a.routeConfirmation = { authority, reference, date: when, by: req.user._id, at: new Date() }
  step(a, req, 'route', `Confirmed by ${authority} (${reference}) that the SK Resolution is enough`)
  return { action: 'SET_ADJUSTMENT_ROUTE', detail: `${authority} (${reference}) confirmed the SK Resolution is enough`, message: 'Recorded.' }
})

// PUT /:id/submission { postingDate, submissionDate, reference } — posted, and submitted to the Sangguniang Bayan through the budget officer
const recordSubmission = onOpen(async (a, req, res) => {
  if (!needsReview(a)) return fail(400, 'This request does not go through the review.')
  if (a.skDecision.decision !== 'approved') return fail(400, 'The SK must approve it first.')
  const postingDate = date(req.body?.postingDate)
  const submissionDate = date(req.body?.submissionDate)
  if (!postingDate || !submissionDate) return fail(400, 'Enter the date the resolution was posted and the date it was submitted for review.')
  if (String(req.body.submissionDate).slice(0, 10) > phToday()) return fail(400, 'The submission date can’t be in the future.')
  const resubmission = a.review?.result === 'returned'
  a.posting = { date: postingDate }
  a.submission = { date: submissionDate, reference: str(req.body?.reference, 120) }
  if (resubmission) a.review = { result: '', date: null, reference: '', conditions: '', by: null, at: null }
  step(a, req, resubmission ? 'resubmitted' : 'submitted', `posted ${req.body.postingDate}; submitted ${req.body.submissionDate}`)
  return { action: 'SUBMIT_BUDGET_ADJUSTMENT', detail: `${resubmission ? 'resubmitted' : 'submitted'} for review on ${req.body.submissionDate}`, message: 'Recorded. The Sangguniang Bayan has 60 days to review it.' }
})

// PUT /:id/review { result, date, reference, conditions } — the Sangguniang Bayan's action, recorded by the Chairperson
const recordReview = onOpen(async (a, req, res) => {
  if (!a.submission?.date || a.review?.result) return fail(400, 'Record the submission for review first.')
  const result = req.body?.result
  if (!['operative', 'operative_conditions', 'inoperative_part', 'inoperative_entire', 'returned', 'deemed_approved'].includes(result)) return fail(400, 'Choose the review result.')
  const when = date(req.body?.date)
  const conditions = str(req.body?.conditions, 500)
  const reference = str(req.body?.reference, 120)
  if (result === 'deemed_approved') {
    const due = new Date(a.submission.date.getTime() + 60 * 864e5)
    if (new Date() < due) return fail(400, `The 60 days of review end on ${due.toLocaleDateString('en-PH', { dateStyle: 'medium' })}. Until then it is not deemed approved (§4.3.4.4).`)
  } else if (!when || reference.length < 2) return fail(400, 'Enter the date and reference of the Sanggunian’s action.')
  if (['operative_conditions', 'inoperative_part', 'returned'].includes(result) && conditions.length < 5) return fail(400, 'Write the conditions, the items declared inoperative, or what is missing.')
  a.review = { result, date: when, reference, conditions, by: req.user._id, at: new Date() }
  if (['inoperative_part', 'inoperative_entire'].includes(result)) a.status = 'inoperative'
  step(a, req, 'reviewed', `${result.replace(/_/g, ' ')}${conditions ? `: ${conditions}` : ''}`)
  const msg = {
    operative: 'Recorded: operative. The Chairperson can now apply it.',
    operative_conditions: 'Recorded: operative subject to conditions. Apply it once the conditions are met.',
    deemed_approved: 'Recorded: deemed approved (no action within 60 days). The Chairperson can now apply it.',
    returned: 'Recorded: returned. Resubmit it with what is missing within 10 days.',
    inoperative_part: 'Recorded: inoperative in part. It is not applied; make a new request for the operative items.',
    inoperative_entire: 'Recorded: inoperative. It is not applied, and no money may be spent on it.',
  }[result]
  return { action: 'REVIEW_BUDGET_ADJUSTMENT', detail: `review result: ${result}`, message: msg }
})

// PUT /:id/apply — the program budgets change now, after every check is run again
const applyAdjustment = onOpen(async (a, req, res) => {
  if (statusOf(a) !== 'ready') return fail(400, 'It is not ready: every step must be recorded first.')
  const check = await checkAdjustment({ fiscalYear: a.fiscalYear, type: a.type, lines: a.lines, extra: a.type === 'supplemental' ? total(a) : 0, excludeId: a._id })
  if (check.errors.length) return fail(400, check.errors.join(' '))
  await snapshotOriginal(a.fiscalYear) // the budget as approved is kept before anything changes
  const ids = [...new Set(a.lines.flatMap((l) => [l.fromProgram, l.toProgram]).filter(Boolean).map(String))]
  const programs = Object.fromEntries((await Program.find({ _id: { $in: ids } })).map((p) => [String(p._id), p]))
  const before = Object.fromEntries(Object.entries(programs).map(([id, p]) => [id, appropriationOf(p)]))
  for (const l of a.lines) {
    const to = programs[String(l.toProgram)]
    to.budget[FIELD[l.toClass]] = money.add(to.budget[FIELD[l.toClass]] || 0, l.amount)
    if (l.fromProgram) {
      const from = programs[String(l.fromProgram)]
      from.budget[FIELD[l.fromClass]] = money.sub(from.budget[FIELD[l.fromClass]] || 0, l.amount)
    }
  }
  for (const p of Object.values(programs)) {
    const coErr = coBudgetError(p.budget)
    if (coErr) return fail(400, `“${p.title}”: ${coErr}`)
  }
  const changes = []
  const why = `${a.type === 'supplemental' ? 'Supplemental budget' : 'Realignment'} per SK Resolution No. ${a.skDecision.resolutionNumber}`
  for (const [id, p] of Object.entries(programs)) {
    const now = appropriationOf(p)
    for (const k of CLS) if (before[id][k] !== now[k]) changes.push({ program: p._id, cls: k, from: before[id][k], to: now[k] })
    p.totalBudget = now.total
    p.budgetHistory.push({ by: req.user._id, from: before[id], to: now, reason: why })
    await p.save()
  }
  if (a.type === 'supplemental') {
    await AnnualBudget.updateOne({ fiscalYear: a.fiscalYear }, { $push: { supplements: { adjustment: a._id, amount: total(a), source: a.sourceOfFunds.description, at: new Date() } } })
  }
  a.applied = { by: req.user._id, at: new Date(), changes }
  a.status = 'applied'
  step(a, req, 'applied', changes.map((c) => `${programs[String(c.program)].title} ${c.cls}: ${peso(c.from)} → ${peso(c.to)}`).join('; '))
  return { action: 'APPLY_BUDGET_ADJUSTMENT', detail: `applied: ${changes.length} budget line(s) changed`, message: 'Applied. The program budgets now include this change; the budget as approved is kept.' }
})

// PUT /:id/withdraw { reason } — whoever requested it, or the Chairperson, before it is applied
const withdraw = onOpen(async (a, req, res) => {
  if (!isHead(req.user) && String(a.requestedBy) !== String(req.user._id)) return fail(403, 'Only whoever made the request, or the Chairperson, can withdraw it.')
  const reason = str(req.body?.reason, 300)
  if (reason.length < 5) return fail(400, 'Write why it is withdrawn.')
  a.status = 'withdrawn'
  step(a, req, 'withdrawn', reason)
  return { action: 'WITHDRAW_BUDGET_ADJUSTMENT', detail: `withdrawn: ${reason}`, message: 'Withdrawn. The record is kept.' }
})

// POST /:id/documents { name, url }
const addAdjustmentDocument = onOpen(async (a, req, res) => {
  if (!isUrl(req.body?.url)) return fail(400, 'Upload the document first.')
  const name = str(req.body?.name, 120) || 'Supporting document'
  a.documents.push({ name, url: req.body.url.trim(), by: req.user._id, at: new Date() })
  step(a, req, 'document', name)
  return { action: 'ADJUSTMENT_DOCUMENT', detail: `attached ${name}`, message: 'Document attached.' }
})

module.exports = { listAdjustments, previewAdjustment, createAdjustment, certify, decide, setRoute, recordSubmission, recordReview, applyAdjustment, withdraw, addAdjustmentDocument, statusOf }
