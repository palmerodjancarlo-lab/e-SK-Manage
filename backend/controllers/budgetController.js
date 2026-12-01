// controllers/budgetController.js
// The SK's budget: the Annual Budget (funds available for a fiscal year), each PPA's
// appropriation by class (PS / MOOE / CO), and what has been spent from it.
// "Spent" always comes from APPROVED, non-voided expenses, so the numbers are auditable.

const money = require('../utils/money') // sums in whole centavos (audit F-20)
const Fund = require('../models/Fund')
const Program  = require('../models/Program')
const Project  = require('../models/Project')
const Activity = require('../models/Activity')
const Expense  = require('../models/Expense')
const AnnualBudget = require('../models/AnnualBudget')
const AuditLog = require('../models/AuditLog')
const Setting = require('../models/Setting')
const { moneyTodoFor } = require('../utils/moneyTodo')
const serverError = require('../utils/serverError')
const {
  CLASSES, CLASS_KEYS, ACCOUNTS, AREAS, STAGES, BENEFICIARY_GROUPS, OFFICER_RESPONSIBLE, PS_CAP,
  appropriationOf, normalizeStage, num, accountOf, PUBLIC_STAGES,
} = require('../config/budget')
const { spendingByProgram, annualSummary, checkAnnualBudget, round, peso, availableOf: availableOfBudget, notChargedIn, keptOf } = require('../utils/budgetLedger')

const currentYear = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', year: 'numeric' }).format(new Date()))
const parseYear = (v) => { const y = Number(v); return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : currentYear() }
const blank = { ps: 0, mooe: 0, co: 0, unclassified: 0, total: 0 }

// GET /api/budget/reference — the lists behind the dropdowns, and the budget rules
const getReference = (req, res) => {
  res.json({
    classes: CLASSES, accounts: ACCOUNTS, areas: AREAS, stages: STAGES,
    beneficiaryGroups: require('../utils/lists').names('beneficiaryGroups'), officerResponsible: OFFICER_RESPONSIBLE,
    psCap: PS_CAP, year: currentYear(),
  })
}

// GET /api/budget/annual?year= — the Annual Budget and the year's appropriations and spending
const getAnnual = async (req, res) => {
  try {
    res.json(await annualSummary(parseYear(req.query.year)))
  } catch (error) { serverError(res, error) }
}

const { allows } = require('../config/permissions')
// { number, date } of the approving SK Resolution; keeps the saved one when not sent
const readResolution = (r, saved) => {
  if (r === undefined || r === null) return { number: saved?.number || '', date: saved?.date || null }
  if (typeof r !== 'object') return { error: 'Enter the SK Resolution number and date.' }
  const number = typeof r.number === 'string' ? r.number.trim().slice(0, 60) : ''
  let date = null
  if (r.date) { date = new Date(r.date); if (Number.isNaN(date.getTime())) return { error: 'Enter a valid resolution date.' } }
  return { number, date }
}

// POST /api/budget/annual/:year/reopen { reason } — Chairperson: unlock an approved budget that was
// approved by mistake. The approval stays in the history with the reason.
const reopenAnnual = async (req, res) => {
  try {
    const fiscalYear = Number(req.params.year)
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) : ''
    if (reason.length < 10) return res.status(400).json({ message: 'Write why the approved budget must be reopened (at least 10 characters).' })
    const ab = await AnnualBudget.findOne({ fiscalYear })
    if (!ab) return res.status(404).json({ message: 'No Annual Budget for that year.' })
    if (ab.status !== 'approved') return res.status(400).json({ message: 'This Annual Budget is not approved; it can be edited.' })
    ab.status = 'draft'
    ab.approvedAt = null
    ab.history.push({ at: new Date(), by: req.user._id, action: 'reopened', reason,
      figures: { beginningBalance: ab.beginningBalance, tenPercentShare: ab.tenPercentShare, otherReceipts: ab.otherReceipts } })
    ab.updatedBy = req.user._id
    await ab.save()
    await AuditLog.create({ user: req.user._id, action: 'REOPEN_ANNUAL_BUDGET', details: `${req.user.firstName} ${req.user.lastName} reopened the approved FY ${fiscalYear} Annual Budget. Reason: ${reason}` })
    res.json({ message: `FY ${fiscalYear} Annual Budget reopened as a draft.`, ...(await annualSummary(fiscalYear)) })
  } catch (error) { serverError(res, error) }
}

// PUT /api/budget/annual/:year — set the Annual Budget figures (Chairperson / Treasurer)
// Body: { beginningBalance, tenPercentShare, otherReceipts, status?, notes?, document? }
const saveAnnual = async (req, res) => {
  try {
    const fiscalYear = Number(req.params.year)
    if (!Number.isInteger(fiscalYear) || fiscalYear < 2000 || fiscalYear > 2100) return res.status(400).json({ message: 'Choose a valid fiscal year.' })
    const fields = ['beginningBalance', 'tenPercentShare', 'otherReceipts']
    const figures = {}
    for (const f of fields) {
      const v = req.body[f]
      if (v === undefined) continue
      const n = Number(v)
      if (!Number.isFinite(n) || n < 0 || n > 1e9) return res.status(400).json({ message: 'Amounts must be zero or more.' })
      figures[f] = round(n)
    }
    const existing = await AnnualBudget.findOne({ fiscalYear })
    const merged = { beginningBalance: existing?.beginningBalance || 0, tenPercentShare: existing?.tenPercentShare || 0, otherReceipts: existing?.otherReceipts || 0, ...figures }
    if (!merged.tenPercentShare && !merged.beginningBalance && !merged.otherReceipts) {
      return res.status(400).json({ message: 'Enter the 10% share of the barangay general fund (and any beginning balance).' })
    }
    // Only the Chairperson approves, and an approved budget is locked (audit F-05)
    const head = allows(req.user, 'budget.approve')
    const wasApproved = existing?.status === 'approved'
    const wantStatus = req.body.status === 'approved' || req.body.status === 'draft' ? req.body.status : undefined
    if (wantStatus && wantStatus !== (existing?.status || 'draft') && !head) {
      return res.status(403).json({ message: 'Only the SK Chairperson approves the Annual Budget.' })
    }
    if (wasApproved) {
      const changed = Object.keys(figures).some((f) => figures[f] !== round(existing[f] || 0))
      if (changed || wantStatus === 'draft' || req.body.document) {
        return res.status(409).json({ message: `The FY ${fiscalYear} Annual Budget is approved, so its figures and signed copy are locked. Changes after approval go through a supplemental budget. If it was approved by mistake, the SK Chairperson can reopen it with a reason.` })
      }
    }
    const resolution = readResolution(req.body.resolution, existing?.resolution)
    if (resolution.error) return res.status(400).json({ message: resolution.error })
    const approving = wantStatus === 'approved' && !wasApproved
    if (approving) {
      const hasDoc = (req.body.document && req.body.document.url) || existing?.document?.url
      if (!resolution.number || !resolution.date) return res.status(400).json({ message: 'Enter the number and date of the SK Resolution that approved the Annual Budget.' })
      if (!hasDoc) return res.status(400).json({ message: 'Attach the signed Annual Budget before marking it approved.' })
    }

    const err = await checkAnnualBudget(fiscalYear, merged)
    if (err) return res.status(400).json({ message: err })

    const set = { ...merged, updatedBy: req.user._id, resolution: { number: resolution.number, date: resolution.date } }
    if (typeof req.body.notes === 'string') set.notes = req.body.notes.trim().slice(0, 500)
    if (approving) { set.status = 'approved'; set.approvedAt = new Date() }
    const d = req.body.document
    const shown = typeof req.body.documentShown === 'boolean' ? req.body.documentShown : (existing?.document?.showToKabataan ?? true)
    if (d === null) set.document = { name: '', url: '', uploadedAt: null, showToKabataan: shown }
    else if (d && typeof d === 'object') {
      const url = typeof d.url === 'string' ? d.url.trim() : ''
      if (!/^https:\/\//.test(url)) return res.status(400).json({ message: 'Upload the signed Annual Budget again.' })
      set.document = { name: (typeof d.name === 'string' && d.name.trim().slice(0, 120)) || `Annual Budget FY ${fiscalYear}`, url, uploadedAt: new Date(), showToKabataan: shown }
    } else if (typeof req.body.documentShown === 'boolean') set['document.showToKabataan'] = req.body.documentShown

    const step = { at: new Date(), by: req.user._id, action: approving ? 'approved' : 'saved', reason: approving ? `SK Resolution No. ${resolution.number}` : '',
      figures: { beginningBalance: merged.beginningBalance, tenPercentShare: merged.tenPercentShare, otherReceipts: merged.otherReceipts } }
    await AnnualBudget.findOneAndUpdate({ fiscalYear }, { $set: set, $push: { history: step }, $setOnInsert: { createdBy: req.user._id } }, { upsert: true, setDefaultsOnInsert: true })
    // the PPAs' appropriations as approved are kept (audit F-13)
    if (approving) await require('../utils/budgetLedger').snapshotOriginal(fiscalYear)
    const available = round(merged.beginningBalance + merged.tenPercentShare + merged.otherReceipts)
    await AuditLog.create({
      user: req.user._id, action: existing ? 'UPDATE_ANNUAL_BUDGET' : 'CREATE_ANNUAL_BUDGET',
      details: `${req.user.firstName} ${req.user.lastName} set the FY ${fiscalYear} Annual Budget: ${peso(available)} available (beginning ${peso(merged.beginningBalance)}, 10% share ${peso(merged.tenPercentShare)}, other ${peso(merged.otherReceipts)})${set.status ? ` — ${set.status}` : ''}${set.document?.url ? ' — signed copy attached' : ''}`,
    }).catch(() => {})
    res.json({ message: `FY ${fiscalYear} Annual Budget saved.`, ...(await annualSummary(fiscalYear)) })
  } catch (error) { serverError(res, error) }
}

// One program's row: appropriation, spent and pending by class
const programRow = (p, spent, pending) => {
  const a = appropriationOf(p)
  const s = spent[String(p._id)] || blank
  const q = pending[String(p._id)] || blank
  const total = a.total || num(p.totalBudget)
  return {
    _id: p._id, title: p.title, category: p.category, status: normalizeStage(p.status),
    fiscalYear: p.fiscalYear || null, area: p.area || '', referenceCode: p.referenceCode || '',
    appropriation: a, totalBudget: total,
    spent: s.total, spentByClass: { ps: s.ps, mooe: s.mooe, co: s.co, unclassified: s.unclassified },
    pending: q.total,
    // the part of its budget that counts for the year (a cancelled program: see budgetLedger.keptOf)
    kept: keptOf(p, s).total,
    remaining: round(total - s.total),
    utilization: total > 0 ? Math.round((s.total / total) * 100) : 0,
    overBy: CLASS_KEYS.reduce((acc, k) => (s[k] > a[k] ? { ...acc, [k]: round(s[k] - a[k]) } : acc), {}),
  }
}

// GET /api/budget/overview?year= — every program with appropriation vs spent (all years when no year)
const getBudgetOverview = async (req, res) => {
  try {
    const q = req.query.year ? { fiscalYear: parseYear(req.query.year) } : {}
    const programs = await Program.find(q).sort({ area: 1, referenceCode: 1, createdAt: 1 }).lean()
    const ids = programs.map((p) => String(p._id))
    const [spent, pending] = ids.length
      ? await Promise.all([spendingByProgram({ programIds: ids }), spendingByProgram({ status: 'pending', programIds: ids })])
      : [{}, {}]
    res.json({ programs: programs.map((p) => programRow(p, spent, pending)) })
  } catch (error) {
    serverError(res, error)
  }
}

// GET /api/budget/program/:id — one program: appropriation by class, projects and activities
const getProgramBreakdown = async (req, res) => {
  try {
    const id = req.params.id
    const program = await Program.findById(id).lean()
    if (!program) return res.status(404).json({ message: 'Program not found' })

    const [projects, activities, byProject, byActivity, spent, pending] = await Promise.all([
      Project.find({ program: id }).lean(),
      Activity.find({ program: id }).lean(),
      Expense.aggregate(money.cents([{ $match: { program: program._id, status: 'approved', isVoided: false } }, { $group: { _id: '$project', total: { $sum: '$amount' } } }])),
      Expense.aggregate(money.cents([{ $match: { program: program._id, status: 'approved', isVoided: false } }, { $group: { _id: '$activity', total: { $sum: '$amount' } } }])),
      spendingByProgram({ programIds: [id] }),
      spendingByProgram({ status: 'pending', programIds: [id] }),
    ])
    const map = (rows) => Object.fromEntries(rows.filter((r) => r._id).map((r) => [String(r._id), r.total]))
    const spentProject = map(byProject)
    const spentActivity = map(byActivity)
    const row = programRow(program, spent, pending)
    const allocated = round(projects.reduce((s, p) => s + (p.allocatedBudget || 0), 0))

    // Money received for this PPA (donations, grants, sponsors …), so it can be traced to it
    const funding = await Fund.find({ program: program._id, isVoided: false, needsVerification: { $ne: true } })
      .select('source sourceType amount dateReceived purpose referenceNumber receiptPhoto').sort({ dateReceived: 1 }).lean()
    res.json({
      funding,
      program: { ...row, allocated, unallocated: round(row.totalBudget - allocated) },
      projects: projects.map((p) => {
        const acts = activities.filter((a) => String(a.project) === String(p._id))
        const estimated = round(acts.reduce((s, a) => s + (a.estimatedCost || 0), 0))
        const s = spentProject[String(p._id)] || 0
        const alloc = p.allocatedBudget || 0
        return {
          _id: p._id, title: p.title, status: p.status,
          allocatedBudget: alloc, estimated, spent: s, remaining: round(alloc - s),
          activities: acts.map((a) => ({ _id: a._id, title: a.title, status: a.status, estimatedCost: a.estimatedCost || 0, spent: spentActivity[String(a._id)] || 0 })),
        }
      }),
    })
  } catch (error) {
    serverError(res, error)
  }
}

// @GET /api/v1/budget/kabataan?year=  (any signed-in member)
// What the SK Chairperson asked kabataan to see: the signed Annual Budget copy (when uploaded and
// shown), and each public program's approved spending broken down by object of expenditure —
// e.g. a basketball league's Honoraria (referee), Other Supplies (balls) and Prizes. Never the
// recorded fund totals: members see the approved budget figure on /finance/summary instead.
// What members see of the year's plan and progress (docs/UI_VISUALIZATION_PLAN.md §3.5, approved):
// approved records only. The approved budget and where it comes from; for each program members can
// see: the year's budget figure and its sources (always, once the Annual Budget is approved); each program's budget and its projects' budgets (always, for transparency),
// what was spent, and physical progress (completed activities, utils/progress.js). No names, contacts, reasons or
// anything pending. A program members can't see is named "another program".
async function memberOverview(year, ab, programs) {
  const approved = ab?.status === 'approved'
  // members always see each program's budget (the SK decided on full transparency, 2026-11-28)
  const showBudgets = true
  const flow = approved ? await require('../utils/moneyFlow').moneyFlow(year) : null
  const visible = new Set(programs.map((p) => String(p._id)))
  const flowRows = (flow?.programs || []).filter((p) => visible.has(String(p._id)))
  const projects = approved && showBudgets && flowRows.length
    ? await Project.find({ program: { $in: flowRows.map((p) => p._id) }, status: { $ne: 'cancelled' } }).select('program title allocatedBudget status').lean()
    : []
  const names = Object.fromEntries(programs.map((p) => [String(p._id), p.title]))
  const supplements = money.sum((ab?.supplements || []).map((x) => x.amount || 0))
  return {
    approved,
    showBudgets,
    budget: approved ? {
      total: availableOfBudget(ab),
      beginningBalance: round(ab.beginningBalance || 0), tenPercentShare: round(ab.tenPercentShare || 0), otherReceipts: round(ab.otherReceipts || 0), supplements,
      allocated: showBudgets ? money.sum(flowRows.map((p) => p.allocated)) : null,
    } : null,
    programs: flowRows.map((p) => ({
      _id: p._id, title: p.title, stage: p.stage, allocated: showBudgets ? p.allocated : null, obligated: p.obligated, progress: p.progress,
      projects: projects.filter((x) => String(x.program) === String(p._id)).map((x) => ({ _id: x._id, title: x.title, allocated: round(x.allocatedBudget || 0), status: x.status })),
    })),
  }
}

const getKabataanBudget = async (req, res) => {
  try {
    const year = parseYear(req.query.year)
    const start = new Date(`${year}-01-01T00:00:00+08:00`)
    const end = new Date(`${year + 1}-01-01T00:00:00+08:00`)
    const [ab, programs] = await Promise.all([
      AnnualBudget.findOne({ fiscalYear: year }).select('document status beginningBalance tenPercentShare otherReceipts supplements').lean(),
      // public programs, plus cancelled ones: money already spent on them is shown too (dropped below if none)
      Program.find({ status: { $in: [...PUBLIC_STAGES, 'cancelled'] }, showToKabataan: { $ne: false }, $or: [{ fiscalYear: year }, { fiscalYear: null }, { fiscalYear: { $exists: false } }] })
        .select('title area category status fiscalYear').lean(),
    ])
    const ids = programs.map((p) => p._id)
    const rows = await Expense.aggregate(money.cents([
      { $match: { status: 'approved', isVoided: false, $or: [{ program: { $in: ids } }, notChargedIn(year)] } },
      { $group: { _id: { program: '$program', object: '$objectCode' }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]))
    const byProgram = {}
    let notCharged = 0
    for (const r of rows) {
      if (!r._id.program) { notCharged += r.total; continue }
      const key = String(r._id.program)
      const label = r._id.object ? (accountOf(r._id.object)?.title || r._id.object) : 'Not yet itemised'
      byProgram[key] = byProgram[key] || {}
      byProgram[key][label] = byProgram[key][label] || { label, amount: 0, count: 0 }
      byProgram[key][label].amount += r.total
      byProgram[key][label].count += r.count
    }
    const list = programs.map((p) => {
      const parts = Object.values(byProgram[String(p._id)] || {})
        .map((x) => ({ ...x, amount: round(x.amount) }))
        .sort((a, b) => (a.label === 'Not yet itemised') - (b.label === 'Not yet itemised') || b.amount - a.amount)
      return { _id: p._id, title: p.title, area: p.area || p.category || '', status: normalizeStage(p.status), spent: round(parts.reduce((s, x) => s + x.amount, 0)), breakdown: parts }
    }).filter((p) => p.spent > 0).sort((a, b) => b.spent - a.spent)
    // Approved expenses with their receipts and every fund received: always shown to members (the SK
    // decided on full transparency of the budget and PPAs, 2026-11-28; there is no switch any more)
    const showReceipts = true
    const showFundsReceived = true
    const titles = Object.fromEntries(programs.map((p) => [String(p._id), p.title]))
    const expenses = showReceipts
      ? (await Expense.find({ status: 'approved', isVoided: false, dateSpent: { $gte: start, $lt: end } })
        .select('title amount dateSpent program receiptPhoto receiptNumber vendor').sort({ dateSpent: -1 }).limit(200).lean())
        .map((e) => ({ _id: e._id, title: e.title, amount: round(e.amount), date: e.dateSpent, vendor: e.vendor || '', receiptNumber: e.receiptNumber || '',
          program: e.program ? titles[String(e.program)] || 'SK program' : '', receipt: e.receiptPhoto || '' }))
      : []
    // Every fund received this year (the ISO evaluators: transparency of all funds)
    const received = showFundsReceived
      ? (await Fund.find({ isVoided: false, needsVerification: { $ne: true }, dateReceived: { $gte: start, $lt: end } }).select('source sourceType amount dateReceived purpose program').sort({ dateReceived: -1 }).limit(200).lean())
        .map((f) => ({ _id: f._id, source: f.source, sourceType: f.sourceType, amount: round(f.amount), date: f.dateReceived, purpose: f.purpose || '', program: f.program ? titles[String(f.program)] || 'SK program' : '' }))
      : []
    const doc = ab?.document?.url && ab.document.showToKabataan !== false
      ? { name: ab.document.name || `Annual Budget FY ${year}`, url: ab.document.url, uploadedAt: ab.document.uploadedAt, approved: ab.status === 'approved' }
      : null
    const overview = await memberOverview(year, ab, programs)
    res.json({ year, document: doc, programs: list, notCharged: round(notCharged), showReceipts, expenses, showFundsReceived, received, overview })
  } catch (error) { serverError(res, error) }
}


// PUT /api/budget/cap-base { capBase: 'available'|'share', reason } — what the 25% PS and 15% training
// caps are taken from (audit F-36). The Chairperson changes it once the budget officer confirms.
const setCapBase = async (req, res) => {
  try {
    const capBase = req.body?.capBase
    if (!['available', 'share'].includes(capBase)) return res.status(400).json({ message: 'Choose what the caps are taken from.' })
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 300) : ''
    if (reason.length < 10) return res.status(400).json({ message: 'Write who confirmed it (e.g. the municipal budget officer, with the date).' })
    const Setting = require('../models/Setting')
    const s = (await Setting.findOne({ key: 'site' })) || new Setting({ key: 'site' })
    const was = s.capBase || 'available'
    if (was === capBase) return res.json({ message: 'No change.', capBase })
    s.capBase = capBase
    s.updatedBy = req.user._id
    await s.save()
    const words = { available: 'all funds available', share: 'the year’s 10% SK share' }
    await AuditLog.create({ user: req.user._id, action: 'SET_CAP_BASE', details: `Budget caps now taken from ${words[capBase]} (was ${words[was]}). ${reason}` })
    // Years whose PPAs are now over a cap: saved anyway (it is what was confirmed), but said plainly
    const AnnualBudget = require('../models/AnnualBudget')
    const years = await AnnualBudget.find().select('fiscalYear beginningBalance tenPercentShare otherReceipts').lean()
    const over = []
    for (const y of years) {
      const err = await checkAnnualBudget(y.fiscalYear, y)
      if (err) over.push(err)
    }
    res.json({ message: `The 25% and 15% caps are now taken from ${words[capBase]}.${over.length ? ` Check: ${over.join(' ')}` : ''}`, capBase, over })
  } catch (error) { serverError(res, error) }
}

// GET /api/budget/flow?year= — given to programs, spent and left, per program; mismatches
const getMoneyFlow = async (req, res) => {
  try {
    const year = parseYear(req.query.year)
    res.json(await require('../utils/moneyFlow').moneyFlow(year))
  } catch (error) { serverError(res, error) }
}

// GET /api/budget/todo — what is waiting for the signed-in official, from the money steps (Phase 8)
const getMoneyTodo = async (req, res) => {
  try {
    res.json(await moneyTodoFor(req.user))
  } catch (error) { serverError(res, error) }
}

module.exports = {
  getMoneyFlow, getMoneyTodo,
  setCapBase,
  getReference, getAnnual, saveAnnual, getProgramBreakdown, getBudgetOverview, getKabataanBudget, reopenAnnual }
