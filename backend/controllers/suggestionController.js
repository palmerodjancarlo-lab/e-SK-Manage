// controllers/suggestionController.js — suggestions from KK members and SK officials
// (project ideas, or where the money should go), reviewed by the SK Chairperson.
const mongoose = require('mongoose')
const Suggestion = require('../models/Suggestion')
const Program = require('../models/Program')
const Notification = require('../models/Notification')
const User = require('../models/User')
const AuditLog = require('../models/AuditLog')
const serverError = require('../utils/serverError')

const HEAD = ['admin', 'sk_chairperson']
const OFFICIALS = ['admin', 'sk_chairperson', 'sk_secretary', 'sk_treasurer', 'sk_kagawad']
const MAX_PENDING = 5 // per person, so the list stays readable
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const isId = (v) => typeof v === 'string' && mongoose.Types.ObjectId.isValid(v)
const WHO = 'firstName lastName role purok'

// POST /api/suggestions — any active member or official
const createSuggestion = async (req, res) => {
  try {
    // Only project ideas are suggested now; older budget suggestions stay on record
    const kind = req.body.kind === undefined || req.body.kind === 'project' ? 'project' : null
    const title = str(req.body.title, 120)
    const details = str(req.body.details, 2000)
    if (!kind) return res.status(400).json({ message: 'Only project ideas can be suggested.' })
    if (title.length < 4) return res.status(400).json({ message: 'Give your suggestion a short title.' })
    if (details.length < 10) return res.status(400).json({ message: 'Tell the SK a little more about your suggestion.' })
    if (req.user.role === 'kabataan' && !req.user.idVerified) {
      return res.status(403).json({ message: 'Verify your residency first. Suggestions come from verified KK members of Tawiran.' })
    }
    const pending = await Suggestion.countDocuments({ suggestedBy: req.user._id, status: 'pending' })
    if (pending >= MAX_PENDING) return res.status(400).json({ message: `You have ${pending} suggestions waiting for the SK. Wait for a reply before sending more.` })

    let cost = null
    if (req.body.estimatedCost !== undefined && req.body.estimatedCost !== '' && req.body.estimatedCost !== null) {
      const n = Number(req.body.estimatedCost)
      if (!Number.isFinite(n) || n < 0 || n > 1e8) return res.status(400).json({ message: 'Enter the estimated cost in pesos, or leave it blank.' })
      cost = Math.round(n * 100) / 100
    }
    let program = null
    if (kind === 'budget' && isId(req.body.program)) {
      const p = await Program.findById(req.body.program).select('_id').lean()
      if (p) program = p._id
    }
    const s = await Suggestion.create({
      kind, title, details, category: str(req.body.category, 60), estimatedCost: cost, program, suggestedBy: req.user._id,
    })
    await AuditLog.create({ user: req.user._id, action: 'CREATE_SUGGESTION', details: `${req.user.firstName} ${req.user.lastName} suggested ${kind === 'project' ? 'a project' : 'where to use the budget'}: “${title}”` })
    res.status(201).json({ message: 'Thank you! Your suggestion was sent to the SK.', suggestion: s })
  } catch (error) {
    serverError(res, error)
  }
}

// GET /api/suggestions/mine — what I suggested and the SK's replies
const mySuggestions = async (req, res) => {
  try {
    const list = await Suggestion.find({ suggestedBy: req.user._id, kind: { $ne: 'question' } }).sort({ createdAt: -1 }).limit(50)
      .populate('reviewedBy', 'firstName lastName role').populate('program', 'title').lean()
    res.json({ suggestions: list })
  } catch (error) {
    serverError(res, error)
  }
}

// GET /api/suggestions?status= — officials see everyone's
const listSuggestions = async (req, res) => {
  try {
    const q = { kind: { $ne: 'question' }, ...(Suggestion.STATUSES.includes(req.query.status) ? { status: req.query.status } : {}) }
    const [list, counts] = await Promise.all([
      Suggestion.find(q).sort({ status: -1, createdAt: -1 }).limit(300)
        .populate('suggestedBy', WHO).populate('reviewedBy', 'firstName lastName role')
        .populate('program', 'title').populate('createdProgram', 'title').lean(),
      Suggestion.aggregate([{ $match: { kind: { $ne: 'question' } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    ])
    res.json({ suggestions: list, counts: Object.fromEntries(counts.map((c) => [c._id, c.n])) })
  } catch (error) {
    serverError(res, error)
  }
}

// PUT /api/suggestions/:id/review — Chairperson: { decision: 'approve'|'decline', response, createPpa }
const reviewSuggestion = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Suggestion not found.' })
    const decision = req.body.decision === 'approve' ? 'approved' : req.body.decision === 'decline' ? 'declined' : null
    if (!decision) return res.status(400).json({ message: 'Choose approve or decline.' })
    const response = str(req.body.response, 1000)
    if (decision === 'declined' && response.length < 5) return res.status(400).json({ message: 'Tell them why, so they understand the decision.' })
    const s = await Suggestion.findById(req.params.id)
    if (!s) return res.status(404).json({ message: 'Suggestion not found.' })
    if (s.kind === 'question') return res.status(400).json({ message: 'Questions are answered from Annual Budget → Members’ questions.' })
    if (s.status !== 'pending') return res.status(400).json({ message: 'This suggestion was already answered.' })

    // An approved project idea can start as a Proposed PPA (no budget yet: the SK sets it)
    let program = null
    if (decision === 'approved' && s.kind === 'project' && req.body.createPpa) {
      program = await Program.create({
        title: s.title, description: s.details, category: 'Other', categoryOther: s.category || 'Suggested by the KK',
        status: 'proposed', fiscalYear: new Date().getFullYear(), organizer: req.user._id, updatedBy: req.user._id,
        notes: 'Started from a suggestion sent through e-SK Manage.',
      })
      s.createdProgram = program._id
    }
    s.status = decision
    s.response = response
    s.reviewedBy = req.user._id
    s.reviewedAt = new Date()
    await s.save()

    const who = await User.findById(s.suggestedBy).select('role').lean()
    const link = who?.role === 'kabataan' ? '/kabataan/suggestions' : HEAD.includes(who?.role) ? '/admin/suggestions' : '/sk/suggestions'
    await Notification.create({
      user: s.suggestedBy, type: decision === 'approved' ? 'SUGGESTION_APPROVED' : 'SUGGESTION_DECLINED',
      title: decision === 'approved' ? `The SK approved your suggestion: ${s.title}` : `The SK replied to your suggestion: ${s.title}`,
      message: response || (program ? 'It is now a proposed program of the SK.' : ''),
      link,
    }).catch(() => {})
    await AuditLog.create({ user: req.user._id, action: decision === 'approved' ? 'APPROVE_SUGGESTION' : 'DECLINE_SUGGESTION', details: `${req.user.firstName} ${req.user.lastName} ${decision} the suggestion “${s.title}”${program ? ' and made it a Proposed PPA' : ''}${response ? ` — ${response}` : ''}` })
    res.json({ message: decision === 'approved' ? (program ? 'Approved. It is now a Proposed PPA.' : 'Suggestion approved.') : 'Suggestion declined.', suggestion: s, program })
  } catch (error) {
    serverError(res, error)
  }
}

// ── Members' questions about the budget (audit F-29) ────────────────────────────────────────
const ANSWERERS = ['admin', 'sk_chairperson', 'sk_treasurer']
const QWHO = 'firstName lastName role'
const notifyAnswerers = async (title, message) => {
  try {
    const people = await User.find({ role: { $in: ANSWERERS }, isActive: true, archivedAt: null }).select('_id role').lean()
    await Notification.insertMany(people.map((p) => ({ user: p._id, type: 'BUDGET_QUESTION', title, message, link: HEAD.includes(p.role) ? '/admin/budget' : '/sk/budget' })))
  } catch { /* the question is saved and listed either way */ }
}

// POST /api/suggestions/questions { title, details, publication? } — a verified KK member
const askQuestion = async (req, res) => {
  try {
    const title = str(req.body.title, 120)
    const details = str(req.body.details, 1500)
    if (title.length < 4) return res.status(400).json({ message: 'Give your question a short title.' })
    if (details.length < 10) return res.status(400).json({ message: 'Write your question (at least 10 characters).' })
    if (!req.user.idVerified) return res.status(403).json({ message: 'Verify your residency first. Questions come from verified KK members of Tawiran.' })
    const open = await Suggestion.countDocuments({ suggestedBy: req.user._id, kind: 'question', status: { $in: ['submitted', 'under_review'] } })
    if (open >= MAX_PENDING) return res.status(400).json({ message: `You have ${open} questions waiting for the SK. Wait for a reply before asking more.` })
    let publication = null
    if (isId(req.body.publication)) {
      const p = await require('../models/Publication').findOne({ _id: req.body.publication, status: 'published' }).select('_id').lean()
      if (p) publication = p._id
    }
    const q = await Suggestion.create({ kind: 'question', title, details, publication, suggestedBy: req.user._id, status: 'submitted', thread: [{ by: req.user._id, from: 'member', text: details, at: new Date() }] })
    await notifyAnswerers(`Budget question: ${title}`, `${req.user.firstName} ${req.user.lastName}: ${details.slice(0, 160)}`)
    await AuditLog.create({ user: req.user._id, action: 'ASK_BUDGET_QUESTION', details: `${req.user.firstName} ${req.user.lastName} asked about the budget: “${title}”` })
    res.status(201).json({ message: 'Your question was sent to the SK. You will be notified of the reply.', question: q })
  } catch (error) { serverError(res, error) }
}

// GET /api/suggestions/questions — officials: all; a member: their own
const listQuestions = async (req, res) => {
  try {
    const mine = req.user.role === 'kabataan'
    const list = await Suggestion.find({ kind: 'question', ...(mine ? { suggestedBy: req.user._id } : {}) }).sort({ updatedAt: -1 }).limit(300)
      .populate('suggestedBy', mine ? 'firstName' : 'firstName lastName purok').populate('thread.by', QWHO).populate('publication', 'fiscalYear quarter').lean()
    res.json({ questions: list })
  } catch (error) { serverError(res, error) }
}

// PUT /api/suggestions/questions/:id { action: 'review'|'respond'|'resolve', text? } — the Chairperson or Treasurer
const answerQuestion = async (req, res) => {
  try {
    const q = isId(req.params.id) ? await Suggestion.findOne({ _id: req.params.id, kind: 'question' }) : null
    if (!q) return res.status(404).json({ message: 'Question not found.' })
    const action = req.body.action
    const text = str(req.body.text, 1500)
    if (action === 'review') {
      if (q.status !== 'submitted') return res.status(400).json({ message: 'Only a new question is marked under review.' })
      q.status = 'under_review'
    } else if (action === 'respond') {
      if (q.status === 'resolved') return res.status(400).json({ message: 'This question is resolved.' })
      if (text.length < 10) return res.status(400).json({ message: 'Write the answer (at least 10 characters).' })
      q.thread.push({ by: req.user._id, from: 'sk', text, at: new Date() })
      q.status = 'responded'
      q.response = text
      q.reviewedBy = req.user._id
      q.reviewedAt = new Date()
      await Notification.create({ user: q.suggestedBy, type: 'BUDGET_ANSWER', title: `The SK answered: ${q.title}`, message: text.slice(0, 200), link: '/kabataan/budget' }).catch(() => {})
    } else if (action === 'resolve') {
      if (q.status !== 'responded') return res.status(400).json({ message: 'A question is resolved after it is answered.' })
      q.status = 'resolved'
      q.resolvedAt = new Date()
    } else return res.status(400).json({ message: 'Choose what to do.' })
    await q.save()
    await AuditLog.create({ user: req.user._id, action: `QUESTION_${action.toUpperCase()}`, details: `${req.user.firstName} ${req.user.lastName}: budget question “${q.title}” — ${action}${text ? `: ${text.slice(0, 200)}` : ''}` })
    res.json({ message: { review: 'Marked under review.', respond: 'Answer sent. The member is notified.', resolve: 'Marked resolved.' }[action], question: q })
  } catch (error) { serverError(res, error) }
}

// PUT /api/suggestions/questions/:id/followup { resolved: true } | { text } — the member who asked
const followUp = async (req, res) => {
  try {
    const q = isId(req.params.id) ? await Suggestion.findOne({ _id: req.params.id, kind: 'question' }) : null
    if (!q || String(q.suggestedBy) !== String(req.user._id)) return res.status(404).json({ message: 'Question not found.' })
    if (q.status !== 'responded') return res.status(400).json({ message: 'You can reply once the SK has answered.' })
    if (req.body.resolved === true) {
      q.status = 'resolved'
      q.resolvedAt = new Date()
    } else {
      const text = str(req.body.text, 1500)
      if (text.length < 5) return res.status(400).json({ message: 'Write what is still unclear.' })
      q.thread.push({ by: req.user._id, from: 'member', text, at: new Date() })
      q.status = 'under_review'
      await notifyAnswerers(`Follow-up: ${q.title}`, `${req.user.firstName}: ${text.slice(0, 160)}`)
    }
    await q.save()
    await AuditLog.create({ user: req.user._id, action: req.body.resolved === true ? 'QUESTION_RESOLVED_BY_MEMBER' : 'QUESTION_FOLLOWUP', details: `${req.user.firstName} ${req.user.lastName}: budget question “${q.title}”` })
    res.json({ message: req.body.resolved === true ? 'Thank you. Marked as answered.' : 'Sent. The SK will look at it again.', question: q })
  } catch (error) { serverError(res, error) }
}

module.exports = { askQuestion, listQuestions, answerQuestion, followUp, createSuggestion, mySuggestions, listSuggestions, reviewSuggestion, HEAD, OFFICIALS }
