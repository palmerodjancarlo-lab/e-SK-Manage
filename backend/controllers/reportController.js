// controllers/reportController.js
// Builds the SK plans (ABYIP, CBYDP, Annual Budget) from live Program, Annual Budget and Fund data,
// and stores editable report snapshots in the Report collection.
const Program = require('../models/Program')
const { archiveDoc } = require('../utils/archivable')
const serverError = require('../utils/serverError')
const Fund = require('../models/Fund')
const Report = require('../models/Report')
const User = require('../models/User')
const AuditLog = require('../models/AuditLog')
const AnnualBudget = require('../models/AnnualBudget')
const { ACCOUNTS, AREAS, CLASS_KEYS, classOf, appropriationOf } = require('../config/budget')

const num = (v) => Number(v) || 0
const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100
const fmtMonthYear = (d) => new Date(d).toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })

// GET /api/finance/reports/abyip/prefill?year=2026
// Assembles the ABYIP from live data — the frontend then lets the SK edit it.
const getAbyipPrefill = async (req, res) => {
  try {
    const year = Number(req.query.year) || new Date().getFullYear()
    const start = new Date(`${year}-01-01T00:00:00+08:00`) // Philippine time
    const end = new Date(`${year}-12-31T23:59:59.999+08:00`)

    // ── Funding header: from the year's Annual Budget when it is set (the SK's own figures);
    //    otherwise from the funds recorded for the year.
    // Without an Annual Budget the beginning balance is left blank for the SK to fill in: the
    // system has no complete record of earlier years, so a computed carry-over can be wrong.
    const ab = await AnnualBudget.findOne({ fiscalYear: year }).lean()
    let beginningBalance = ''
    let tenPercentGF
    let fundRaising
    if (ab) {
      beginningBalance = num(ab.beginningBalance) || ''
      tenPercentGF = num(ab.tenPercentShare)
      fundRaising = num(ab.otherReceipts)
    } else {
      const yearFunds = await Fund.find({ isVoided: false, needsVerification: { $ne: true }, dateReceived: { $gte: start, $lte: end } })
      tenPercentGF = yearFunds.filter(f => f.sourceType === 'barangay_allocation').reduce((s, f) => s + num(f.amount), 0)
      fundRaising = yearFunds.filter(f => f.sourceType !== 'barangay_allocation').reduce((s, f) => s + num(f.amount), 0)
    }
    const totalAvailable = num(beginningBalance) + tenPercentGF + fundRaising

    // ── PPA rows (Programs for this year), grouped by area ──
    const programs = await Program.find({
      status: { $ne: 'cancelled' }, // a cancelled PPA is no longer part of the plan
      $or: [
        { fiscalYear: year },
        { startDate: { $lte: end }, endDate: { $gte: start } },
        { startDate: { $gte: start, $lte: end } },
      ],
    }).populate('organizer', 'firstName lastName role').sort({ referenceCode: 1, createdAt: 1 })

    const groups = {}
    for (const p of programs) {
      const area = p.area || 'General Program'
      if (!groups[area]) groups[area] = []
      const mooe = num(p.budget?.mooe)
      const ps = num(p.budget?.personnelServices)
      const co = num(p.budget?.capitalOutlay)
      const total = (mooe + ps + co) || num(p.totalBudget)
      groups[area].push({
        program: p._id,
        referenceCode: p.referenceCode || '',
        ppa: p.title,
        description: p.description || '',
        expectedResults: p.expectedResults || '',
        performanceIndicator: p.performanceIndicator || '',
        dateOfImplementation: p.dateOfImplementation
          || (p.startDate && p.endDate ? `${fmtMonthYear(p.startDate)} - ${fmtMonthYear(p.endDate)}` : `January - December ${year}`),
        mooe, ps, co, total,
        personResponsible: p.personResponsible || (p.organizer ? `${p.organizer.firstName} ${p.organizer.lastName}` : ''),
      })
    }
    // In the order of the SK's Annual Budget (General Administration first), then any other group
    const rank = (a) => { const i = AREAS.findIndex((x) => x.toLowerCase() === String(a).toLowerCase()); return i === -1 ? AREAS.length : i }
    const areas = Object.entries(groups).map(([area, rows]) => ({ area, rows })).sort((x, y) => rank(x.area) - rank(y.area))
    const grandTotal = areas.reduce((s, a) => s + a.rows.reduce((t, r) => t + r.total, 0), 0)

    // ── Signatories (from Users): Prepared by the Secretary, Certified by the Treasurer,
    //    Approved by the Chairperson — the ABYIP format the SK uses
    const [sec, treas, chair] = await Promise.all([
      User.findOne({ role: 'sk_secretary', isActive: true }).select('firstName lastName'),
      User.findOne({ role: 'sk_treasurer', isActive: true }).select('firstName lastName'),
      User.findOne({ role: { $in: ['sk_chairperson', 'admin'] }, isActive: true }).select('firstName lastName'),
    ])
    const nameOf = (u) => (u ? `${u.firstName} ${u.lastName}` : '')

    res.json({
      fiscalYear: year,
      fromAnnualBudget: !!ab,
      fundingHeader: { beginningBalance, tenPercentGF, fundRaising, totalAvailable },
      areas,
      grandTotal,
      signatories: {
        preparedBy: nameOf(sec),    preparedByTitle: 'SK Secretary',
        certifiedBy: nameOf(treas), certifiedByTitle: 'SK Treasurer',
        approvedBy: nameOf(chair),  approvedByTitle: 'SK Chairperson',
      },
    })
  } catch (e) {
    serverError(res, e)
  }
}

// GET /api/finance/reports/cbydp/prefill?from=2026&to=2028
// Assembles the 3-year CBYDP from live Programs, grouped by Center of Participation.
const getCbydpPrefill = async (req, res) => {
  try {
    const from = Number(req.query.from) || new Date().getFullYear()
    const to = Number(req.query.to) || (from + 2)

    const programs = await Program.find({})
      .populate('organizer', 'firstName lastName')
      .sort({ centerOfParticipation: 1, referenceCode: 1, createdAt: 1 })

    const inCycle = programs.filter((p) => {
      if (p.centerOfParticipation) return true
      const y = p.fiscalYear || (p.startDate ? new Date(p.startDate).getFullYear() : null)
      return y ? (y >= from && y <= to) : false
    })

    const groups = {}
    for (const p of inCycle) {
      const center = p.centerOfParticipation || 'Other'
      if (!groups[center]) groups[center] = []
      const b = p.budget || {}
      const budget = ((b.mooe || 0) + (b.personnelServices || 0) + (b.capitalOutlay || 0)) || (p.totalBudget || 0)
      groups[center].push({
        program: p._id,
        concern: '',
        objective: p.objective || '',
        performanceIndicator: p.performanceIndicator || '',
        fy1: p.targets?.fy1 || '',
        fy2: p.targets?.fy2 || '',
        fy3: p.targets?.fy3 || '',
        ppa: p.title,
        budget,
        personResponsible: p.personResponsible || (p.organizer ? `${p.organizer.firstName} ${p.organizer.lastName}` : ''),
      })
    }
    const centers = Object.entries(groups).map(([center, rows]) => ({ center, rows }))

    const [sec, chair] = await Promise.all([
      User.findOne({ role: 'sk_secretary', isActive: true }).select('firstName lastName'),
      User.findOne({ role: { $in: ['sk_chairperson', 'admin'] }, isActive: true }).select('firstName lastName'),
    ])

    res.json({
      cycleFrom: from, cycleTo: to,
      years: [from, from + 1, from + 2],
      centers,
      signatories: {
        preparedBy: sec ? `${sec.firstName} ${sec.lastName}` : '', preparedByTitle: 'SK Secretary',
        recommendingApproval: chair ? `${chair.firstName} ${chair.lastName}` : '', recommendingApprovalTitle: 'SK Chairperson',
        notedApproved: '', notedApprovedTitle: 'Punong Barangay',
      },
    })
  } catch (e) { serverError(res, e) }
}

// GET /api/finance/reports/annual-budget/prefill?year=2026
// The SK Annual Budget in the SK's own four-part form, built from the year's Annual Budget
// (Parts I–II) and the year's PPAs (Part III), so the printout always matches the records:
//   Part I   Beginning cash balance
//   Part II  Receipts program (10% of the barangay general fund, other receipts)
//            → Total estimated funds available for appropriation
//   Part III Expenditure program
//            General Administration Program — every object of expenditure by class (PS, MOOE,
//            CO); a PPA appears on the line of its account code, or as its own line.
//            SK Youth Development and Empowerment Programs — PPAs by program group (a, b, c…),
//            each under the class it is appropriated from.
//   Part IV  Ending balance = funds available − total expenditure program
const GENERAL_ADMIN = AREAS[0]
const sameText = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase()
const getAnnualBudgetPrefill = async (req, res) => {
  try {
    const year = Number(req.query.year) || new Date().getFullYear()
    const [ab, programs] = await Promise.all([
      AnnualBudget.findOne({ fiscalYear: year }).lean(),
      Program.find({ fiscalYear: year, status: { $ne: 'cancelled' } }).sort({ createdAt: 1 }).lean(),
    ])

    const beginningBalance = ab ? num(ab.beginningBalance) : 0
    const tenPercentShare = ab ? num(ab.tenPercentShare) : 0
    const otherReceipts = ab ? num(ab.otherReceipts) : 0
    const totalAvailable = round2(beginningBalance + tenPercentShare + otherReceipts)

    const item = (p, amount) => ({
      program: p._id, ppa: p.title, amount: round2(amount),
      expectedResults: p.expectedResults || '', performanceIndicator: p.performanceIndicator || '',
    })

    // ── General Administration: every account line of each class, PPAs placed on their account
    const ga = programs.filter((p) => sameText(p.area, GENERAL_ADMIN))
    const gaClasses = CLASS_KEYS.map((cls) => {
      const lines = ACCOUNTS.filter((a) => a.cls === cls).map((a) => ({ code: a.code, title: a.title, amount: 0, expectedResults: '', performanceIndicator: '', items: [] }))
      for (const p of ga) {
        const amount = appropriationOf(p)[cls]
        if (!(amount > 0)) continue
        const line = lines.find((l) => l.code ? l.code === p.referenceCode : sameText(l.title, p.referenceCode))
        if (!line) { // not charged to one of the listed accounts — its own line
          lines.push({ code: p.referenceCode || '', title: p.title, amount: round2(amount), expectedResults: p.expectedResults || '', performanceIndicator: p.performanceIndicator || '', items: [] })
          continue
        }
        line.amount = round2(line.amount + amount)
        // A PPA named after its account fills the line itself; any other is listed under it
        if (sameText(p.title, line.title) || sameText(p.title, GENERAL_ADMIN)) {
          line.expectedResults = [line.expectedResults, p.expectedResults].filter(Boolean).join(' ')
          line.performanceIndicator = [line.performanceIndicator, p.performanceIndicator].filter(Boolean).join(' ')
        } else line.items.push(item(p, amount))
      }
      return { cls, label: classOf(cls).label, lines, total: round2(lines.reduce((t, l) => t + l.amount, 0)) }
    })
    const gaTotal = round2(gaClasses.reduce((t, c) => t + c.total, 0))

    // ── Youth development: PPAs by program group, in the SK's order, then any other group
    const youth = programs.filter((p) => !sameText(p.area, GENERAL_ADMIN))
    const order = AREAS.slice(1)
    const names = [...new Set(youth.map((p) => order.find((a) => sameText(a, p.area)) || p.area || 'Other Programs'))]
      .sort((a, b) => (order.indexOf(a) === -1 ? 99 : order.indexOf(a)) - (order.indexOf(b) === -1 ? 99 : order.indexOf(b)))
    const groups = names.map((area, i) => {
      const inArea = youth.filter((p) => (order.find((a) => sameText(a, p.area)) || p.area || 'Other Programs') === area)
      const classes = CLASS_KEYS.map((cls) => ({
        cls, label: cls.toUpperCase(),
        rows: inArea.filter((p) => appropriationOf(p)[cls] > 0).map((p) => item(p, appropriationOf(p)[cls])),
      })).filter((c) => c.rows.length)
      const total = round2(classes.reduce((t, c) => t + c.rows.reduce((s, r) => s + r.amount, 0), 0))
      return { letter: String.fromCharCode(97 + i), area, classes, total }
    }).filter((g) => g.classes.length)
    const youthTotal = round2(groups.reduce((t, g) => t + g.total, 0))

    const totalExpenditure = round2(gaTotal + youthTotal)

    // Signatories as on the SK's signed Annual Budget: Prepared by the Treasurer,
    // Certified by the Secretary, Approved by the Chairperson
    const [treas, sec, chair] = await Promise.all([
      User.findOne({ role: 'sk_treasurer', isActive: true }).select('firstName lastName'),
      User.findOne({ role: 'sk_secretary', isActive: true }).select('firstName lastName'),
      User.findOne({ role: { $in: ['sk_chairperson', 'admin'] }, isActive: true }).select('firstName lastName'),
    ])
    const nameOf = (u) => (u ? `${u.firstName} ${u.lastName}` : '')

    res.json({
      fiscalYear: year,
      annualBudgetSet: !!ab,
      annualBudgetStatus: ab?.status || null,
      receipts: { beginningBalance: ab && num(ab.beginningBalance) ? beginningBalance : '', tenPercentShare, otherReceipts, totalAvailable },
      generalAdmin: { classes: gaClasses, total: gaTotal },
      youth: { groups, total: youthTotal },
      totalExpenditure,
      endingBalance: round2(totalAvailable - totalExpenditure),
      signatories: {
        preparedBy: nameOf(treas), preparedByTitle: 'SK Treasurer',
        certifiedBy: nameOf(sec), certifiedByTitle: 'SK Secretary',
        approvedBy: nameOf(chair), approvedByTitle: 'SK Chairperson',
      },
    })
  } catch (e) { serverError(res, e) }
}

// GET /api/finance/reports
const listReports = async (req, res) => {
  try {
    const reports = await Report.find().populate('generatedBy', 'firstName lastName role').sort({ createdAt: -1 })
    res.json({ reports })
  } catch (e) { serverError(res, e) }
}

// GET /api/finance/reports/published/utilization — every signed-in member
// The Fund Utilization reports the SK has finalized, newest copy per fiscal year. Only the printed
// figures are sent (funds, per-PPA totals, signatories); drafts and other reports stay private.
const DOC_FIELDS = ['fiscalYear', 'asOf', 'annualBudgetSet', 'funds', 'groups', 'totals', 'signatories']
const listPublishedUtilization = async (req, res) => {
  try {
    const rows = await Report.find({ type: 'utilization', status: { $in: ['finalized', 'submitted'] } })
      .select('fiscalYear data updatedAt').sort({ updatedAt: -1 }).lean()
    const seen = new Set()
    const reports = []
    for (const r of rows) {
      const year = r.fiscalYear || r.data?.fiscalYear
      if (!r.data?.totals || seen.has(year)) continue
      seen.add(year)
      reports.push({ _id: r._id, fiscalYear: year, updatedAt: r.updatedAt, data: Object.fromEntries(DOC_FIELDS.map((k) => [k, r.data[k]])) })
    }
    reports.sort((a, b) => (b.fiscalYear || 0) - (a.fiscalYear || 0))
    res.json({ reports })
  } catch (e) { serverError(res, e) }
}

// GET /api/finance/reports/:id
const getReport = async (req, res) => {
  try {
    const report = await Report.findById(req.params.id).populate('generatedBy', 'firstName lastName role')
    if (!report) return res.status(404).json({ message: 'Report not found.' })
    res.json({ report })
  } catch (e) { serverError(res, e) }
}

// POST /api/finance/reports — save an edited snapshot
const saveReport = async (req, res) => {
  try {
    const { title, type = 'abyip', fiscalYear, periodStart, periodEnd, data, summary, status } = req.body
    if (!title) return res.status(400).json({ message: 'Report title is required.' })
    if (status !== undefined && !STATUSES.includes(status)) return res.status(400).json({ message: 'Choose a valid status.' })

    const report = await Report.create({
      title, type, fiscalYear, periodStart, periodEnd,
      data: data || {}, summary: summary || {},
      status: status || 'draft',
      generatedBy: req.user._id,
    })

    await AuditLog.create({
      user: req.user._id, action: 'GENERATE_REPORT',
      details: `${req.user.firstName} ${req.user.lastName} saved ${type.toUpperCase()} report: "${title}" (${status || 'draft'})`,
    })

    res.status(201).json({ message: 'Report saved.', report })
  } catch (e) { serverError(res, e) }
}

// PUT /api/finance/reports/:id
// Only report content can change — never who generated it, its type, or timestamps.
const EDITABLE = ['title', 'fiscalYear', 'periodStart', 'periodEnd', 'data', 'summary', 'status', 'notes']
const STATUSES = ['draft', 'finalized', 'submitted']
const LOCKED = ['finalized', 'submitted']

// POST /api/finance/reports/:id/reopen { reason } — Chairperson: unlock a finalized/submitted report to
// correct it. The locked copy is kept in report.versions and the reopening is logged.
const reopenReport = async (req, res) => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) : ''
    if (reason.length < 10) return res.status(400).json({ message: 'Write why the report must be corrected (at least 10 characters).' })
    const report = await Report.findById(req.params.id)
    if (!report) return res.status(404).json({ message: 'Report not found.' })
    if (!LOCKED.includes(report.status)) return res.status(400).json({ message: 'Only a finalized or submitted report needs reopening; this one can be edited.' })
    const was = report.status
    report.versions.push({ status: was, title: report.title, data: report.data, summary: report.summary, keptAt: new Date(), reopenedBy: req.user._id, reason })
    report.status = 'draft'
    report.markModified('versions')
    await report.save()
    await AuditLog.create({
      user: req.user._id, action: 'REOPEN_REPORT',
      details: `${req.user.firstName} ${req.user.lastName} reopened ${String(report.type).toUpperCase()} report "${report.title}" (was ${was}) for correction. Reason: ${reason}. The ${was} copy is kept as version ${report.versions.length}.`,
    })
    res.json({ message: `Reopened for correction. The ${was} copy is kept.`, report })
  } catch (e) { serverError(res, e) }
}
const updateReport = async (req, res) => {
  try {
    const changes = {}
    for (const k of EDITABLE) if (req.body[k] !== undefined) changes[k] = req.body[k]
    const report = await Report.findById(req.params.id)
    if (!report) return res.status(404).json({ message: 'Report not found.' })
    const wasStatus = report.status
    // Finalized/submitted reports are locked; the only change allowed is marking a finalized one Submitted
    if (LOCKED.includes(wasStatus)) {
      const onlySubmit = wasStatus === 'finalized' && changes.status === 'submitted' && Object.keys(changes).every((k) => k === 'status')
      if (!onlySubmit) return res.status(409).json({ message: `This report is ${wasStatus} and can’t be changed. To correct it, the SK Chairperson reopens it with a reason; the ${wasStatus} copy is kept.` })
    }
    if (changes.status !== undefined && !STATUSES.includes(changes.status)) return res.status(400).json({ message: 'Choose a valid status.' })
    Object.assign(report, changes)
    await report.save()

    await AuditLog.create({
      user: req.user._id, action: 'UPDATE_REPORT',
      details: `${req.user.firstName} ${req.user.lastName} updated report "${report.title}"${changes.status && changes.status !== wasStatus ? ` (${wasStatus} → ${changes.status})` : ''}`,
    }).catch(() => {})

    res.json({ message: 'Report updated.', report })
  } catch (e) { serverError(res, e) }
}

// DELETE /api/finance/reports/:id
const deleteReport = async (req, res) => {
  try {
    const report = await Report.findById(req.params.id)
    if (!report) return res.status(404).json({ message: 'Report not found.' })
    await archiveDoc(report, req.user, typeof req.body?.reason === 'string' ? req.body.reason : '')
    await AuditLog.create({
      user: req.user._id, action: 'ARCHIVE_REPORT',
      details: `${req.user.firstName} ${req.user.lastName} moved ${String(report.type).toUpperCase()} report "${report.title}" (${report.status}) to the Archive`,
    }).catch(() => {})
    res.json({ message: 'Report moved to the Archive. You can restore it from there.' })
  } catch (e) { serverError(res, e) }
}

module.exports = { getAbyipPrefill, getCbydpPrefill, getAnnualBudgetPrefill, listReports, listPublishedUtilization, reopenReport, getReport, saveReport, updateReport, deleteReport }