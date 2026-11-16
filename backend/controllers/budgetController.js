// controllers/budgetController.js
// The SK's budget: the Annual Budget (funds available for a fiscal year), each PPA's
// appropriation by class (PS / MOOE / CO), and what has been spent from it.
// "Spent" always comes from APPROVED, non-voided expenses, so the numbers are auditable.

const Program  = require('../models/Program')
const Project  = require('../models/Project')
const Activity = require('../models/Activity')
const Expense  = require('../models/Expense')
const AnnualBudget = require('../models/AnnualBudget')
const AuditLog = require('../models/AuditLog')
const Setting = require('../models/Setting')
const serverError = require('../utils/serverError')
const {
  CLASSES, CLASS_KEYS, ACCOUNTS, AREAS, STAGES, BENEFICIARY_GROUPS, OFFICER_RESPONSIBLE, PS_CAP,
  appropriationOf, normalizeStage, num, accountOf, PUBLIC_STAGES,
} = require('../config/budget')
const { spendingByProgram, annualSummary, checkAnnualBudget, round, peso } = require('../utils/budgetLedger')

const currentYear = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', year: 'numeric' }).format(new Date()))
const parseYear = (v) => { const y = Number(v); return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : currentYear() }
const blank = { ps: 0, mooe: 0, co: 0, unclassified: 0, total: 0 }

// GET /api/budget/reference — the lists behind the dropdowns, and the budget rules
const getReference = (req, res) => {
  res.json({
    classes: CLASSES, accounts: ACCOUNTS, areas: AREAS, stages: STAGES,
    beneficiaryGroups: BENEFICIARY_GROUPS, officerResponsible: OFFICER_RESPONSIBLE,
    psCap: PS_CAP, year: currentYear(),
  })
}

// GET /api/budget/annual?year= — the Annual Budget and the year's appropriations and spending
const getAnnual = async (req, res) => {
  try {
    res.json(await annualSummary(parseYear(req.query.year)))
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
    const err = await checkAnnualBudget(fiscalYear, merged)
    if (err) return res.status(400).json({ message: err })

    const set = { ...merged, updatedBy: req.user._id }
    if (typeof req.body.notes === 'string') set.notes = req.body.notes.trim().slice(0, 500)
    if (req.body.status === 'approved' || req.body.status === 'draft') {
      set.status = req.body.status
      set.approvedAt = req.body.status === 'approved' ? (existing?.approvedAt || new Date()) : null
    }
    const d = req.body.document
    const shown = typeof req.body.documentShown === 'boolean' ? req.body.documentShown : (existing?.document?.showToKabataan ?? true)
    if (d === null) set.document = { name: '', url: '', uploadedAt: null, showToKabataan: shown }
    else if (d && typeof d === 'object') {
      const url = typeof d.url === 'string' ? d.url.trim() : ''
      if (!/^https:\/\//.test(url)) return res.status(400).json({ message: 'Upload the signed Annual Budget again.' })
      set.document = { name: (typeof d.name === 'string' && d.name.trim().slice(0, 120)) || `Annual Budget FY ${fiscalYear}`, url, uploadedAt: new Date(), showToKabataan: shown }
    } else if (typeof req.body.documentShown === 'boolean') set['document.showToKabataan'] = req.body.documentShown

    await AnnualBudget.findOneAndUpdate({ fiscalYear }, { $set: set, $setOnInsert: { createdBy: req.user._id } }, { upsert: true, setDefaultsOnInsert: true })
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
      Expense.aggregate([{ $match: { program: program._id, status: 'approved', isVoided: false } }, { $group: { _id: '$project', total: { $sum: '$amount' } } }]),
      Expense.aggregate([{ $match: { program: program._id, status: 'approved', isVoided: false } }, { $group: { _id: '$activity', total: { $sum: '$amount' } } }]),
      spendingByProgram({ programIds: [id] }),
      spendingByProgram({ status: 'pending', programIds: [id] }),
    ])
    const map = (rows) => Object.fromEntries(rows.filter((r) => r._id).map((r) => [String(r._id), r.total]))
    const spentProject = map(byProject)
    const spentActivity = map(byActivity)
    const row = programRow(program, spent, pending)
    const allocated = round(projects.reduce((s, p) => s + (p.allocatedBudget || 0), 0))

    res.json({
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
// recorded fund totals: those stay with the published budget figure on /finance/summary.
const getKabataanBudget = async (req, res) => {
  try {
    const year = parseYear(req.query.year)
    const start = new Date(`${year}-01-01T00:00:00+08:00`)
    const end = new Date(`${year + 1}-01-01T00:00:00+08:00`)
    const [ab, programs] = await Promise.all([
      AnnualBudget.findOne({ fiscalYear: year }).select('document status').lean(),
      Program.find({ status: { $in: PUBLIC_STAGES }, showToKabataan: { $ne: false }, $or: [{ fiscalYear: year }, { fiscalYear: null }, { fiscalYear: { $exists: false } }] })
        .select('title area category status fiscalYear').lean(),
    ])
    const ids = programs.map((p) => p._id)
    const rows = await Expense.aggregate([
      { $match: { status: 'approved', isVoided: false, $or: [{ program: { $in: ids } }, { program: null, dateSpent: { $gte: start, $lt: end } }] } },
      { $group: { _id: { program: '$program', object: '$objectCode' }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ])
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
    const doc = ab?.document?.url && ab.document.showToKabataan !== false
      ? { name: ab.document.name || `Annual Budget FY ${year}`, url: ab.document.url, uploadedAt: ab.document.uploadedAt, approved: ab.status === 'approved' }
      : null
    res.json({ year, document: doc, programs: list, notCharged: round(notCharged) })
  } catch (error) { serverError(res, error) }
}

// GET /api/budget/kabataan-view — do kabataan see each program's budget?
const getKabataanView = async (req, res) => {
  try {
    const s = await Setting.findOne({ key: 'site' }).select('showProgramBudgets').lean()
    res.json({ showProgramBudgets: s?.showProgramBudgets !== false })
  } catch (e) { serverError(res, e) }
}

// PUT /api/budget/kabataan-view { showProgramBudgets } — SK Chairperson only, audit-logged
const setKabataanView = async (req, res) => {
  try {
    if (typeof req.body?.showProgramBudgets !== 'boolean') return res.status(400).json({ message: 'Choose to show or hide program budgets.' })
    const show = req.body.showProgramBudgets
    await Setting.findOneAndUpdate({ key: 'site' }, { $set: { showProgramBudgets: show, updatedBy: req.user._id } }, { upsert: true, setDefaultsOnInsert: true })
    await AuditLog.create({ user: req.user._id, action: 'KABATAAN_PROGRAM_BUDGETS', details: `${req.user.firstName} ${req.user.lastName} ${show ? 'showed' : 'hid'} each program's budget on the kabataan Programs page` })
    res.json({ message: show ? 'Kabataan now see each program’s budget and what is left.' : 'Kabataan now see only what each program used.', showProgramBudgets: show })
  } catch (e) { serverError(res, e) }
}

module.exports = {
  getKabataanView, setKabataanView, getReference, getAnnual, saveAnnual, getProgramBreakdown, getBudgetOverview, getKabataanBudget }
