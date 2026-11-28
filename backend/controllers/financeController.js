// controllers/financeController.js
// Manages all SK financial records
// Fund receipts + Expenses with full audit trail

const money = require('../utils/money') // sums in whole centavos (audit F-20)
const Fund = require('../models/Fund')
const serverError = require('../utils/serverError')
const Expense = require('../models/Expense')
const Activity = require('../models/Activity')
const Project = require('../models/Project')
const Program = require('../models/Program')
const AuditLog = require('../models/AuditLog')
const mongoose = require('mongoose')
const { accountOf, normalizeStage, categoryForAccount, coExpenseError } = require('../config/budget')
const { checkExpenseFits } = require('../utils/budgetLedger')
const { addHistory, firstHistory } = require('../utils/moneyHistory')
const { checkerFor, checkError } = require('../utils/twoPerson')
const User = require('../models/User')
const Notification = require('../models/Notification')

// Tell whoever checks this entry (two-person control, utils/twoPerson.js)
// A notification never blocks recording money: if it fails, the entry is still saved and listed.
const notifyChecker = async (checker, { title, message }) => {
  try {
    const roles = checker === 'treasurer' ? ['sk_treasurer'] : ['admin', 'sk_chairperson']
    const people = await User.find({ role: { $in: roles }, isActive: true, archivedAt: null }).select('_id').lean()
    const link = checker === 'treasurer' ? '/sk/finance' : '/admin/finance'
    await Notification.insertMany(people.map((p) => ({ user: p._id, type: 'MONEY_TO_CHECK', title, message, link })))
  } catch { /* the entry is saved; the checker still sees it in Funds & Expenses */ }
}
const sameText = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase()

// Which PPA an expense belongs to. The most specific pick wins and fills in its parents
// (activity → its project and program, project → its program), so Budget Utilization
// always rolls the expense up to the right program. Returns { program, project, activity }
// (null where not set) or { error }.
const resolvePpa = async ({ program, project, activity } = {}) => {
  const id = (v) => (v && mongoose.Types.ObjectId.isValid(String(v)) ? String(v) : null)
  if (id(activity)) {
    const a = await Activity.findById(activity).select('project program')
    if (!a) return { error: 'That activity no longer exists.' }
    return { activity: a._id, project: a.project || null, program: a.program || null }
  }
  if (id(project)) {
    const p = await Project.findById(project).select('program')
    if (!p) return { error: 'That project no longer exists.' }
    return { activity: null, project: p._id, program: p.program || null }
  }
  if (id(program)) {
    const g = await Program.findById(program).select('_id')
    if (!g) return { error: 'That program no longer exists.' }
    return { activity: null, project: null, program: g._id }
  }
  return { activity: null, project: null, program: null }
}
const pick = require('../utils/pick')
// A recorded fund keeps its amount, date and source (audit F-08): those are corrected by voiding it
// and recording it again, so both records stay in the books. Only describing details can change.
const FUND_EDITABLE = ['referenceNumber', 'receiptPhoto', 'program', 'purpose', 'notes']
const FUND_FIXED = { amount: 'amount', dateReceived: 'date received', source: 'source', sourceType: 'source type' }
const sameValue = (k, a, b) => (k === 'amount' ? Number(a) === Number(b)
  : k === 'dateReceived' ? new Date(a).getTime() === new Date(b).getTime()
    : String(a ?? '') === String(b ?? ''))

// The SK's budget for the year, as members see it: always the approved Annual Budget of the year
// (with applied supplemental budgets), never a typed amount (audit F-11), and never hidden. The SK
// Chairperson asked (2026-11-28) that no one choose whether members see it, so it is not a setting.
const publishedView = async () => {
  const year = Number(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }).slice(0, 4))
  const ab = await require('../models/AnnualBudget').findOne({ fiscalYear: year }).lean()
  if (!ab || ab.status !== 'approved') return { amount: null, label: `FY ${year} Annual Budget not yet approved`, updatedAt: null, fiscalYear: year }
  const { availableOf } = require('../utils/budgetLedger')
  return { amount: availableOf(ab), label: `FY ${year} Annual Budget${(ab.supplements || []).length ? ', with supplemental budgets' : ''}`, updatedAt: ab.approvedAt, fiscalYear: year }
}

// ── BALANCE HELPER ────────────────────────────────────────────────────────────
const getBalance = async () => {
  // Total funds received (not voided)
  const fundsResult = await Fund.aggregate(money.cents([
    { $match: { isVoided: false, needsVerification: { $ne: true } } },
    { $group: { _id: null, total: { $sum: '$amount' } } }
  ]))
  const totalFunds = fundsResult[0]?.total || 0

  // Approved expenses (obligations), split into those whose payments are tracked (Phase 5 on) and
  // older ones, which count as paid
  const [expRows, paidRows] = await Promise.all([
    Expense.aggregate(money.cents([
      { $match: { status: 'approved', isVoided: false } },
      { $group: { _id: { $eq: ['$paymentTracked', true] }, total: { $sum: '$amount' } } },
    ])),
    Expense.aggregate(money.cents([
      { $match: { status: 'approved', isVoided: false, paymentTracked: true } },
      { $unwind: '$payments' },
      { $match: { 'payments.voided': { $ne: true } } },
      { $replaceRoot: { newRoot: '$payments' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ])),
  ])
  const tracked = expRows.find((r) => r._id === true)?.total || 0
  const older = expRows.find((r) => r._id !== true)?.total || 0
  const totalExpenses = money.add(tracked, older)       // approved (obligated)
  const paidTracked = paidRows[0]?.total || 0
  const totalPaid = money.add(older, paidTracked)        // money that has left
  const unpaid = money.sub(tracked, paidTracked)         // approved, not yet paid

  return {
    totalFunds,
    totalExpenses,
    totalPaid,
    unpaid,
    balance: money.sub(totalFunds, totalPaid),           // cash on hand
    free: money.sub(money.sub(totalFunds, totalPaid), unpaid), // cash not yet committed
  }
}

// ── FUNDS (INCOME) ────────────────────────────────────────────────────────────

// GET /api/finance/funds
const getFunds = async (req, res) => {
  try {
    // Voided funds live in the Archive (controllers/archiveController.js)
    const funds = await Fund.find({ isVoided: false })
      .populate('createdBy updatedBy', 'firstName lastName') // who created / last changed it
      .populate('recordedBy', 'firstName lastName role')
      .populate('voidedBy', 'firstName lastName role')
      .populate('statusHistory.by', 'firstName lastName')
      .populate('program', 'title')
      .sort({ dateReceived: -1 })
    const balance = await getBalance()
    res.json({ funds, ...balance })
  } catch (error) {
    serverError(res, error)
  }
}

// POST /api/finance/funds
// Only Chairperson records funds received
const recordFund = async (req, res) => {
  try {
    const {
      source, sourceType, amount, referenceNumber,
      dateReceived, program, purpose, notes, receiptPhoto,
    } = req.body

    if (!source || !amount || !dateReceived) {
      return res.status(400).json({ message: 'Source, amount, and date received are required.' })
    }
    // Every fund is saved with its proof (deposit slip, check, transfer or acknowledgement receipt)
    if (typeof receiptPhoto !== 'string' || !/^https:\/\//.test(receiptPhoto.trim())) {
      return res.status(400).json({ message: 'Attach the proof first: the deposit slip, check, transfer or acknowledgement receipt.' })
    }

    // A second click, or the same deposit typed in twice, would double the balance. If an identical
    // receipt (same amount and type of source, received the same day) was recorded in the last 24
    // hours, ask first; the person confirms with allowDuplicate when it really is a second receipt.
    if (req.body.allowDuplicate !== true) {
      const day = new Date(dateReceived)
      if (!Number.isNaN(day.getTime())) {
        const ymd = day.toISOString().slice(0, 10)
        const twin = await Fund.findOne({
          isVoided: false,
          amount: Number(amount),
          sourceType: typeof sourceType === 'string' ? sourceType : 'barangay_allocation',
          dateReceived: { $gte: new Date(`${ymd}T00:00:00.000Z`), $lt: new Date(new Date(`${ymd}T00:00:00.000Z`).getTime() + 864e5) },
          createdAt: { $gte: new Date(Date.now() - 864e5) },
        }).select('_id source amount createdAt').lean()
        if (twin) {
          return res.status(409).json({
            duplicate: true,
            message: `A fund of ₱${Number(amount).toLocaleString('en-PH', { minimumFractionDigits: 2 })} from “${twin.source}” received on the same day was already recorded. Record it again only if this is a separate receipt.`,
          })
        }
      }
    }

    // Counts once the other person verifies it (the Chairperson verifies the Treasurer's, the
    // Treasurer the Chairperson's). No Treasurer account: the Chairperson's entry counts at once.
    const checker = await checkerFor(req.user.role)
    const fund = await Fund.create({
      source, sourceType, amount, referenceNumber,
      dateReceived, program: mongoose.Types.ObjectId.isValid(String(program || '')) ? program : null,
      purpose, notes,
      receiptPhoto: receiptPhoto || '',
      recordedBy: req.user._id,
      needsVerification: !!checker,
      ...firstHistory(req.user, checker ? [] : [{ action: 'approved', by: req.user._id, at: new Date(), reason: '', detail: 'Counted at once: the SK has no active Treasurer account to verify it' }]),
    })
    if (checker) await notifyChecker(checker, { title: 'Fund to verify', message: `${req.user.firstName} ${req.user.lastName} recorded ₱${Number(fund.amount).toLocaleString('en-PH', { minimumFractionDigits: 2 })} from ${source}. Check the proof and verify it.` })

    await fund.populate('recordedBy', 'firstName lastName role')

    await AuditLog.create({
      user: req.user._id,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      action: 'RECORD_FUND',
      details: `${req.user.firstName} ${req.user.lastName} recorded fund receipt: ₱${amount} from ${source} on ${dateReceived}`,
    })

    const balance = await getBalance()
    res.status(201).json({ message: checker ? `Fund recorded. It counts once the ${checker === 'treasurer' ? 'SK Treasurer' : 'SK Chairperson'} verifies it.` : 'Fund recorded successfully.', fund, ...balance })
  } catch (error) {
    serverError(res, error)
  }
}

// PUT /api/finance/funds/:id/verify — the other person confirms the money was received (audit F-17)
const verifyFund = async (req, res) => {
  try {
    const fund = await Fund.findById(req.params.id).populate('recordedBy', 'role firstName lastName')
    if (!fund) return res.status(404).json({ message: 'Fund not found.' })
    if (fund.isVoided) return res.status(400).json({ message: 'This fund was voided.' })
    if (fund.needsVerification !== true) return res.status(400).json({ message: 'This fund is already verified.' })
    const who = checkError(fund.recordedBy, req.user)
    if (who) return res.status(403).json({ message: who })
    fund.needsVerification = false
    fund.verifiedBy = req.user._id
    fund.verifiedAt = new Date()
    addHistory(fund, 'approved', req.user, { detail: 'Verified: the money was received' })
    await fund.save()
    await AuditLog.create({
      user: req.user._id, ipAddress: req.ip, userAgent: req.headers['user-agent'], action: 'VERIFY_FUND',
      details: `${req.user.firstName} ${req.user.lastName} verified the fund of ₱${fund.amount} from ${fund.source} recorded by ${fund.recordedBy?.firstName || ''} ${fund.recordedBy?.lastName || ''}`.trim(),
    })
    res.json({ message: 'Verified. It now counts as money received.', fund, ...(await getBalance()) })
  } catch (error) { serverError(res, error) }
}

// PUT /api/finance/funds/:id
// Edit fund — only before any expense is linked
// Saves full edit history
const editFund = async (req, res) => {
  try {
    const fund = await Fund.findById(req.params.id)
    if (!fund) return res.status(404).json({ message: 'Fund record not found.' })
    if (fund.isVoided) return res.status(400).json({ message: 'Cannot edit a voided fund record.' })

    // Save snapshot of old values before edit
    const oldValues = {
      source: fund.source,
      amount: fund.amount,
      referenceNumber: fund.referenceNumber,
      dateReceived: fund.dateReceived,
      purpose: fund.purpose,
      notes: fund.notes,
    }

    const fixed = Object.keys(FUND_FIXED).filter((k) => req.body[k] !== undefined && !sameValue(k, req.body[k], fund[k]))
    if (fixed.length) {
      return res.status(409).json({ message: `The ${fixed.map((k) => FUND_FIXED[k]).join(', ')} of a recorded fund can’t be changed. To correct it, void this fund with the reason and record it again; both stay in the records.` })
    }
    const updates = pick(req.body, FUND_EDITABLE)
    // The PPA it is for: a real program, or none
    if (updates.program !== undefined) updates.program = mongoose.Types.ObjectId.isValid(String(updates.program || '')) ? updates.program : null

    // Build change description
    const changes = []
    for (const f of ['referenceNumber', 'purpose']) {
      if (updates[f] !== undefined && String(updates[f]) !== String(fund[f] ?? '')) changes.push(`${f} changed`)
    }
    if (updates.receiptPhoto !== undefined && updates.receiptPhoto !== fund.receiptPhoto) changes.push('Proof replaced')

    // Apply updates (never voiding, recorder or edit history)
    Object.assign(fund, updates)

    // Log the edit
    fund.editHistory.push({
      editedBy: req.user._id,
      editedAt: new Date(),
      oldValues,
      changes: changes.join(', ') || 'Minor update',
    })
    addHistory(fund, 'edited', req.user, { detail: changes.join(', ') || 'Minor update' })

    await fund.save()

    await AuditLog.create({
      user: req.user._id,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      action: 'EDIT_FUND',
      details: `${req.user.firstName} ${req.user.lastName} edited fund record ID:${fund._id}. Changes: ${changes.join(', ')}`,
    })

    res.json({ message: 'Fund record updated.', fund })
  } catch (error) {
    serverError(res, error)
  }
}

// PUT /api/finance/funds/:id/void
// Void a fund record — never deleted, just marked as voided
const voidFund = async (req, res) => {
  try {
    const { reason } = req.body
    if (!reason) return res.status(400).json({ message: 'Void reason is required.' })

    const fund = await Fund.findById(req.params.id)
    if (!fund) return res.status(404).json({ message: 'Fund record not found.' })
    if (fund.isVoided) return res.status(400).json({ message: 'Already voided.' })
    // Money already spent can't be un-received: the balance would go below zero
    const { free } = await getBalance()
    if (fund.needsVerification !== true && money.sub(free, fund.amount) < 0) {
      return res.status(400).json({ message: `This fund can't be voided: approved expenses already use part of it. Cash not yet committed ₱${free.toLocaleString('en-PH', { minimumFractionDigits: 2 })}; voiding it would leave ₱${money.sub(free, fund.amount).toLocaleString('en-PH', { minimumFractionDigits: 2 })}. Void the expenses paid from it first.` })
    }

    fund.isVoided = true
    fund.voidReason = reason
    fund.voidedBy = req.user._id
    fund.voidedAt = new Date()
    addHistory(fund, 'voided', req.user, { reason })
    await fund.save()

    await AuditLog.create({
      user: req.user._id,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      action: 'VOID_FUND',
      details: `${req.user.firstName} ${req.user.lastName} voided fund record ID:${fund._id}. Reason: ${reason}`,
    })

    res.json({ message: 'Fund voided and moved to the Archive.', fund })
  } catch (error) {
    serverError(res, error)
  }
}

// ── EXPENSES ──────────────────────────────────────────────────────────────────

// GET /api/finance/expenses
const getExpenses = async (req, res) => {
  try {
    const { status, activity, project, program } = req.query
    const filter = { isVoided: false } // voided expenses live in the Archive
    if (status) filter.status = status
    if (activity) filter.activity = activity
    if (project) filter.project = project
    if (program) filter.program = program

    const expenses = await Expense.find(filter)
      .populate('createdBy updatedBy', 'firstName lastName') // who created / last changed it
      .populate('statusHistory.by', 'firstName lastName')
      .populate('recordedBy', 'firstName lastName role')
      .populate('approvedBy', 'firstName lastName role')
      .populate('rejectedBy', 'firstName lastName role')
      .populate('voidedBy', 'firstName lastName role')
      .populate('activity', 'title')
      .populate('project', 'title')
      .populate('program', 'title')
      .populate('project', 'title')
      .populate('program', 'title')
      .sort({ dateSpent: -1 })

    const balance = await getBalance()
    res.json({ expenses, ...balance })
  } catch (error) {
    serverError(res, error)
  }
}

// POST /api/finance/expenses
// Treasurer or Chairperson records an expense
// An activity's actual cost is the total of its approved expenses
const syncActivityCost = async (activityId) => {
  if (!activityId) return
  const actExpenses = (await Expense.find({ activity: activityId, status: 'approved', isVoided: false })) || []
  const total = money.sum(actExpenses.map((e) => e.amount))
  await Activity.findByIdAndUpdate(activityId, { actualCost: total })
}

const recordExpense = async (req, res) => {
  try {
    const {
      title, description, category, amount,
      receiptNumber, receiptPhoto, receiptDate, vendor,
      dateSpent, activity, project, program, notes, items, source, objectCode,
    } = req.body

    const itemList = Array.isArray(items)
      ? items.filter((it) => it && Number(it.amount) > 0)
        .map((it) => ({ description: it.description || '', quantity: Number(it.quantity) || 1, amount: Number(it.amount), category: it.category || category || 'other' }))
      : []

    // Total from items when provided, else the given amount
    const finalAmount = itemList.length ? itemList.reduce((s, it) => s + it.amount, 0) : Number(amount)

    if (!title || !finalAmount || !dateSpent) {
      return res.status(400).json({ message: 'Title, amount, and date spent are required.' })
    }
    // Every expense is saved with its receipt
    if (typeof receiptPhoto !== 'string' || !/^https:\/\//.test(receiptPhoto.trim())) {
      return res.status(400).json({ message: 'Attach the receipt first. An expense can’t be saved without it.' })
    }

    // What the money was spent on, in the barangay chart of accounts (sets PS / MOOE / CO)
    // Left blank, the SK Chairperson sets it before approving (approval checks it); anything else must be a real account
    const blankAccount = objectCode === undefined || objectCode === null || objectCode === ''
    const account = typeof objectCode === 'string' && objectCode ? accountOf(objectCode) : null
    if (!blankAccount && !account) return res.status(400).json({ message: 'Choose what was bought from the list.' })
    const coErr = coExpenseError(account?.cls, finalAmount)
    if (coErr) return res.status(400).json({ message: coErr })

    const ppa = await resolvePpa({ program, project, activity })
    if (ppa.error) return res.status(400).json({ message: ppa.error })

    // The same receipt recorded twice would count the money twice (audit F-25): the same file, or
    // the same receipt number from the same seller. Asked first; allowDuplicate records it anyway.
    if (req.body.allowDuplicate !== true) {
      const or = [{ receiptPhoto: receiptPhoto.trim() }]
      if (typeof receiptNumber === 'string' && receiptNumber.trim()) or.push({ receiptNumber: receiptNumber.trim() })
      const twins = await Expense.find({ isVoided: false, status: { $ne: 'rejected' }, $or: or }).select('title amount receiptNumber receiptPhoto vendor dateSpent').lean()
      const twin = twins.find((t) => t.receiptPhoto === receiptPhoto.trim() || (t.receiptNumber && sameText(t.receiptNumber, receiptNumber) && sameText(t.vendor, vendor)))
      if (twin) {
        return res.status(409).json({
          duplicate: true,
          message: `This receipt looks already recorded: “${twin.title}”, ₱${Number(twin.amount).toLocaleString('en-PH', { minimumFractionDigits: 2 })}${twin.receiptNumber ? `, receipt No. ${twin.receiptNumber}` : ''}${twin.vendor ? ` from ${twin.vendor}` : ''}. Record it again only if it is a different purchase.`,
        })
      }
    }

    // Charged to a PPA: refuse now what the Chairperson could never approve — more than what is
    // left of the PPA's appropriation for this class (the same check approval runs). An expense
    // without a PPA may still be recorded; it must be linked to one before approval.
    if (ppa.program && account) {
      const fitErr = await checkExpenseFits({ program: ppa.program, budgetClass: account.cls, amount: finalAmount })
      if (fitErr) return res.status(400).json({ message: fitErr.replace(/ before approving\b/, ' first') })
    } else if (ppa.program) {
      // What was bought is not chosen yet, so the budget part is checked at approval; the program
      // itself must still be one money can be spent from
      const p = await Program.findById(ppa.program).select('title status').lean()
      const stage = normalizeStage(p?.status)
      if (stage === 'cancelled') return res.status(400).json({ message: `“${p.title}” is cancelled — choose another program.` })
      if (stage === 'proposed') return res.status(400).json({ message: `“${p.title}” is still Proposed. The Chairperson must approve it first (in Programs: attach the SK resolution or approved proposal, then move it to Ongoing) before money is spent from it.` })
    }

    const balance = await getBalance()
    if (finalAmount > balance.free) {
      return res.status(400).json({
        message: `Not enough funds: ₱${balance.free.toLocaleString('en-PH')} of the cash is not yet committed to approved expenses, and this expense is ₱${finalAmount.toLocaleString('en-PH')}. Record (and verify) the money received first.`
      })
    }

    // The SK Chairperson's own expenses are approved at once (the SK's decision), but only when they
    // pass every check approval runs: the receipt, ₱50,000 for equipment and the cash on hand (all
    // checked above), and what was bought plus a program with enough budget left (checked here).
    // Otherwise it waits in the approval list like any other expense.
    // No one approves their own expense (audit F-10): the Chairperson's go to the SK Treasurer.
    // Only when the SK has no active Treasurer account are the Chairperson's approved at once (when
    // they pass every approval check), so the SK is not locked out.
    const head = ['admin', 'sk_chairperson'].includes(req.user.role)
    const checker = await checkerFor(req.user.role)
    const notYet = head && !checker ? await checkExpenseFits({ program: ppa.program, budgetClass: account?.cls || '', amount: finalAmount }) : null
    const autoApprove = head && !checker && !notYet

    const expense = await Expense.create({
      title, description, category, amount: finalAmount,
      items: itemList,
      receiptNumber: receiptNumber || '',
      receiptPhoto: receiptPhoto || '',
      receiptDate: receiptDate || dateSpent,
      vendor: vendor || '',
      dateSpent,
      activity: ppa.activity,
      project: ppa.project,
      program: ppa.program,
      objectCode: account?.key || '',
      budgetClass: account?.cls || '',
      notes: notes || '',
      source: source === 'scanned' ? 'scanned' : 'manual',
      status: autoApprove ? 'approved' : 'pending',
      ...(autoApprove ? { approvedBy: req.user._id, approvedAt: new Date() } : {}),
      ...firstHistory(req.user, autoApprove ? [{ action: 'approved', by: req.user._id, at: new Date(), reason: '', detail: 'Approved on saving: the SK has no active Treasurer account to check it' }] : []),
      recordedBy: req.user._id,
      paymentTracked: true,
    })
    if (autoApprove) await syncActivityCost(ppa.activity)

    await expense.populate([
      { path: 'recordedBy', select: 'firstName lastName role' },
      { path: 'activity', select: 'title' },
      { path: 'project', select: 'title' },
      { path: 'program', select: 'title' },
    ])

    await AuditLog.create({
      user: req.user._id,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      action: 'RECORD_EXPENSE',
      details: `${req.user.firstName} ${req.user.lastName} recorded ${expense.source} expense: "${title}" ₱${finalAmount} (${itemList.length} item/s) from ${vendor || 'N/A'} on ${dateSpent}`,
    })

    if (autoApprove) {
      await AuditLog.create({
        user: req.user._id, ipAddress: req.ip, userAgent: req.headers['user-agent'], action: 'APPROVE_EXPENSE',
        details: `${req.user.firstName} ${req.user.lastName} APPROVED expense: "${title}" ₱${finalAmount} (recorded by the Chairperson, approved on saving)`,
      })
    }
    if (!autoApprove && checker) await notifyChecker(checker, { title: 'Expense to approve', message: `${req.user.firstName} ${req.user.lastName} recorded “${title}”, ₱${Number(finalAmount).toLocaleString('en-PH', { minimumFractionDigits: 2 })}.` })
    const message = autoApprove ? 'Expense recorded and approved (no SK Treasurer account to check it).'
      : head && checker ? 'Expense recorded. Waiting for the SK Treasurer to approve it.'
      : head ? `Expense recorded, but not approved yet: ${notYet.replace(/ before approving\b/, '')}`
      : 'Expense recorded. Waiting for Chairperson approval.'
    res.status(201).json({ message, approved: autoApprove, expense })
  } catch (error) {
    serverError(res, error)
  }
}

// PUT /api/finance/expenses/:id/receipt — attach (or replace) the receipt of an expense that is
// still waiting for approval, so an expense recorded without one can still be approved.
const attachExpenseReceipt = async (req, res) => {
  try {
    const receiptPhoto = typeof req.body.receiptPhoto === 'string' ? req.body.receiptPhoto.trim() : ''
    if (!/^https:\/\//.test(receiptPhoto)) return res.status(400).json({ message: 'Upload the receipt first.' })
    const expense = await Expense.findById(req.params.id)
    if (!expense) return res.status(404).json({ message: 'Expense not found.' })
    if (expense.isVoided || expense.status !== 'pending') return res.status(400).json({ message: 'Only an expense waiting for approval can get a receipt here.' })
    const replaced = !!expense.receiptPhoto
    expense.receiptPhoto = receiptPhoto
    if (typeof req.body.receiptNumber === 'string' && req.body.receiptNumber.trim()) expense.receiptNumber = req.body.receiptNumber.trim().slice(0, 60)
    await expense.save()
    await AuditLog.create({
      user: req.user._id, ipAddress: req.ip, userAgent: req.headers['user-agent'],
      action: 'ATTACH_RECEIPT',
      details: `${req.user.firstName} ${req.user.lastName} ${replaced ? 'replaced' : 'attached'} the receipt of “${expense.title}” (₱${expense.amount.toLocaleString('en-PH')}).`,
    })
    res.json({ message: replaced ? 'Receipt replaced.' : 'Receipt attached.', expense })
  } catch (error) {
    serverError(res, error)
  }
}

// PUT /api/finance/expenses/:id/approve
// Only the SK Chairperson approves, including expenses they recorded (the Chairperson has full
// authority by design; every approval is in the Audit Logs with who recorded and who approved)
const approveExpense = async (req, res) => {
  try {
    const expense = await Expense.findById(req.params.id).populate('recordedBy', 'role')
    if (!expense) return res.status(404).json({ message: 'Expense not found.' })
    const who = checkError(expense.recordedBy, req.user)
    if (who) return res.status(403).json({ message: who })
    if (expense.isVoided) return res.status(400).json({ message: 'Cannot approve a voided expense.' })
    if (expense.status === 'approved') return res.status(400).json({ message: 'Already approved.' })
    if (expense.status === 'rejected') return res.status(400).json({ message: 'A rejected expense can’t be approved — record it again.' })
    // Money spent must have its receipt (the ISO evaluators)
    if (!expense.receiptPhoto) return res.status(400).json({ message: 'Attach the receipt or proof of payment first. Every approved expense needs one.' })
    const coErr = coExpenseError(expense.budgetClass, expense.amount)
    if (coErr) return res.status(400).json({ message: coErr.replace('choose “', 'change what was bought to “') })

    // It must fit the remaining appropriation of its PPA and class…
    const budgetErr = await checkExpenseFits(expense)
    if (budgetErr) return res.status(400).json({ message: budgetErr })
    // …and the cash actually on hand
    const balance = await getBalance()
    if (expense.amount > balance.free) {
      return res.status(400).json({ message: `Not enough funds: ₱${balance.free.toLocaleString('en-PH')} of the cash is not yet committed; this expense is ₱${expense.amount.toLocaleString('en-PH')}.` })
    }

    // From now on it is an obligation; the money leaves when it is paid (Disbursement Voucher)
    if (expense.paymentTracked === undefined || expense.paymentTracked === null) expense.paymentTracked = true
    expense.status = 'approved'
    expense.approvedBy = req.user._id
    expense.approvedAt = new Date()
    addHistory(expense, 'approved', req.user)
    await expense.save()

    await syncActivityCost(expense.activity)

    await AuditLog.create({
      user: req.user._id,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      action: 'APPROVE_EXPENSE',
      details: `${req.user.firstName} ${req.user.lastName} APPROVED expense: "${expense.title}" ₱${expense.amount}`,
    })

    res.json({ message: 'Expense approved.', expense })
  } catch (error) {
    serverError(res, error)
  }
}

// PUT /api/finance/expenses/:id/reject
// Chairperson rejects with reason
const rejectExpense = async (req, res) => {
  try {
    const { reason } = req.body
    if (!reason) return res.status(400).json({ message: 'Rejection reason is required.' })

    const expense = await Expense.findById(req.params.id).populate('recordedBy', 'role')
    if (!expense) return res.status(404).json({ message: 'Expense not found.' })
    const who = checkError(expense.recordedBy, req.user)
    if (who) return res.status(403).json({ message: who })
    if (expense.isVoided) return res.status(400).json({ message: 'This expense was voided.' })
    if (expense.status === 'approved') return res.status(400).json({ message: 'Cannot reject an already approved expense.' })

    expense.status = 'rejected'
    expense.rejectedBy = req.user._id
    expense.rejectedAt = new Date()
    expense.rejectionReason = reason
    addHistory(expense, 'rejected', req.user, { reason })
    await expense.save()

    await AuditLog.create({
      user: req.user._id,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      action: 'REJECT_EXPENSE',
      details: `${req.user.firstName} ${req.user.lastName} REJECTED expense: "${expense.title}" ₱${expense.amount}. Reason: ${reason}`,
    })

    res.json({ message: 'Expense rejected.', expense })
  } catch (error) {
    serverError(res, error)
  }
}

// PUT /api/finance/expenses/:id/ppa  (Chairperson) — body: { program?, project?, activity? }
// Link (or re-link) an expense to the PPA it was spent on, e.g. expenses recorded before
// the PPA could be chosen. Empty body = unlink. Logged with the old and new PPA.
const linkExpensePpa = async (req, res) => {
  try {
    const expense = await Expense.findById(req.params.id).populate('program', 'title')
    if (!expense) return res.status(404).json({ message: 'Expense not found.' })
    if (expense.isVoided) return res.status(400).json({ message: 'A voided expense can’t be linked.' })

    const ppa = await resolvePpa(req.body)
    if (ppa.error) return res.status(400).json({ message: ppa.error })
    let account = null
    if (req.body.objectCode !== undefined && req.body.objectCode !== '') {
      account = typeof req.body.objectCode === 'string' ? accountOf(req.body.objectCode) : null
      if (!account) return res.status(400).json({ message: 'Choose what was bought from the list.' })
      const coErr = coExpenseError(account.cls, expense.amount)
      if (coErr) return res.status(400).json({ message: coErr })
    }
    // An approved expense keeps the charge it was approved with (audit F-09). Missing pieces (old expenses
    // approved before programs were required) may be filled in once; an existing charge is never changed.
    if (expense.status === 'approved') {
      const progNow = expense.program?._id || expense.program
      const movesProgram = progNow && String(progNow) !== String(ppa.program || '')
      const movesAccount = expense.objectCode && account && account.key !== expense.objectCode
      if (movesProgram || movesAccount) {
        return res.status(409).json({ message: 'An approved expense stays charged where it was approved. To correct it, void it with the reason and record it again under the right program; both stay in the records.' })
      }
    }
    // An approved expense already counts against its PPA — moving it must fit the new PPA too
    if (expense.status === 'approved' && ppa.program) {
      const moved = { amount: expense.amount, budgetClass: account ? account.cls : expense.budgetClass, program: ppa.program }
      const same = String(expense.program?._id || expense.program) === String(ppa.program) && moved.budgetClass === expense.budgetClass
      if (!same) {
        const fitErr = await checkExpenseFits(moved)
        if (fitErr) return res.status(400).json({ message: fitErr })
      }
    }
    const before = [expense.program?.title || 'no PPA', expense.objectCode || 'unclassified'].join(', ')
    expense.program = ppa.program
    expense.project = ppa.project
    expense.activity = ppa.activity
    if (account) { expense.objectCode = account.key; expense.budgetClass = account.cls; expense.category = categoryForAccount(account) }
    addHistory(expense, 'charged', req.user, { detail: `${before} → ${[ppa.program ? 'program set' : 'no PPA', expense.objectCode || 'unclassified'].join(', ')}` })
    await expense.save()
    await expense.populate([{ path: 'program', select: 'title' }, { path: 'project', select: 'title' }, { path: 'activity', select: 'title' }])

    const after = ([expense.program?.title, expense.project?.title, expense.activity?.title].filter(Boolean).join(' › ') || 'no PPA') + `, ${expense.objectCode || 'unclassified'}`
    await AuditLog.create({
      user: req.user._id,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      action: 'LINK_EXPENSE_PPA',
      details: `${req.user.firstName} ${req.user.lastName} linked expense "${expense.title}" (₱${expense.amount}) to ${after} (was: ${before})`,
    })
    res.json({ message: ppa.program ? `Charged to ${after}.` : 'Expense unlinked from its PPA.', expense })
  } catch (error) {
    serverError(res, error)
  }
}

// PUT /api/finance/expenses/:id/void
// Void expense — never deleted
const voidExpense = async (req, res) => {
  try {
    const { reason } = req.body
    if (!reason) return res.status(400).json({ message: 'Void reason is required.' })

    const expense = await Expense.findById(req.params.id)
    if (!expense) return res.status(404).json({ message: 'Expense not found.' })
    if (expense.isVoided) return res.status(400).json({ message: 'Already voided.' })
    if ((expense.payments || []).some((p) => !p.voided)) return res.status(400).json({ message: 'Money was already paid on this expense. Void its payments first (each with a reason), then the expense.' })

    expense.isVoided = true
    expense.voidReason = reason
    expense.voidedBy = req.user._id
    expense.voidedAt = new Date()
    const wasApproved = expense.status === 'approved'
    expense.status = 'voided'
    addHistory(expense, 'voided', req.user, { reason })
    await expense.save()
    // Its activity's actual cost no longer includes it
    if (wasApproved && expense.activity) {
      const left = await Expense.find({ activity: expense.activity, status: 'approved', isVoided: false })
      await Activity.findByIdAndUpdate(expense.activity, { actualCost: money.sum(left.map((e) => e.amount)) })
    }

    await AuditLog.create({
      user: req.user._id,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      action: 'VOID_EXPENSE',
      details: `${req.user.firstName} ${req.user.lastName} VOIDED expense: "${expense.title}" ₱${expense.amount}. Reason: ${reason}`,
    })

    res.json({ message: 'Expense voided and moved to the Archive.', expense })
  } catch (error) {
    serverError(res, error)
  }
}

// ── REPORTS & BALANCE ─────────────────────────────────────────────────────────

// GET /api/finance/summary
// Full financial summary — total funds, total expenses, balance
// GET /api/finance/summary  (role-aware)
const getSummary = async (req, res) => {
  try {
    const balance = await getBalance()

    const fundsBySource = await Fund.aggregate(money.cents([
      { $match: { isVoided: false, needsVerification: { $ne: true } } },
      { $group: { _id: '$sourceType', total: { $sum: '$amount' }, count: { $sum: 1 } } }
    ]))
    const expensesByCategory = await Expense.aggregate(money.cents([
      { $match: { status: 'approved', isVoided: false } },
      { $group: { _id: '$category', total: { $sum: '$amount' }, count: { $sum: 1 } } }
    ]))
    // Approved spending per month of the current year (Philippine time), for the dashboards' trend chart
    const year = Number(new Date().toLocaleString('en-US', { timeZone: 'Asia/Manila', year: 'numeric' }))
    const monthRows = await Expense.aggregate(money.cents([
      { $match: { status: 'approved', isVoided: false, dateSpent: { $gte: new Date(`${year}-01-01T00:00:00+08:00`), $lt: new Date(`${year + 1}-01-01T00:00:00+08:00`) } } },
      { $group: { _id: { $month: { date: '$dateSpent', timezone: 'Asia/Manila' } }, total: { $sum: '$amount' } } },
    ]))
    const spendingByMonth = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, total: monthRows.find((r) => r._id === i + 1)?.total || 0 }))
    const pendingCount = await Expense.countDocuments({ status: 'pending', isVoided: false })
    const pendingTotal = await Expense.aggregate(money.cents([
      { $match: { status: 'pending', isVoided: false } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]))

    const published = await publishedView()

    // Kabataan never see the recorded total funds or balance (SK Chairperson's directive).
    // They see what was spent, plus the year's approved budget and what is left of it.
    if (req.user?.role === 'kabataan') {
      return res.json({
        kabataanView: true,
        totalUtilized: balance.totalExpenses,
        expensesByCategory,
        published: published && published.amount != null ? { ...published, remaining: Math.max(0, money.sub(published.amount, balance.totalExpenses)) } : null,
      })
    }

    res.json({
      ...balance,
      published,
      pendingExpenses: { count: pendingCount, total: pendingTotal[0]?.total || 0 },
      unpaidExpenses: { count: await Expense.countDocuments({ status: 'approved', isVoided: false, paymentTracked: true, $expr: { $lt: [{ $sum: { $map: { input: { $filter: { input: { $ifNull: ['$payments', []] }, cond: { $ne: ['$$this.voided', true] } } }, in: '$$this.amount' } } }, '$amount'] } }), total: balance.unpaid },
      fundsBySource,
      expensesByCategory,
      spendingByMonth,
      year,
    })
  } catch (error) {
    serverError(res, error)
  }
}

// GET /api/finance/ledger
// Full transaction ledger — every fund and expense in chronological order
const getLedger = async (req, res) => {
  try {
    const funds = await Fund.find({ isVoided: false, needsVerification: { $ne: true } })
      .populate('recordedBy', 'firstName lastName role')
      .lean()

    const expenses = await Expense.find({ status: 'approved', isVoided: false })
      .populate('recordedBy', 'firstName lastName role')
      .populate('approvedBy', 'firstName lastName role')
      .populate('activity', 'title')
      .lean()

    // Combine and sort by date. Money out is a payment (Disbursement Voucher); an expense approved
    // before payments were tracked counts as paid on its date.
    const out = []
    for (const e of expenses) {
      if (e.paymentTracked !== true) { out.push({ ...e, entryType: 'expense', date: e.dateSpent }); continue }
      for (const p of e.payments || []) {
        if (p.voided) continue
        out.push({ ...e, entryType: 'expense', date: p.date, amount: p.amount, dvNumber: p.dvNumber, paymentMode: p.mode, paymentReference: p.reference })
      }
    }
    const ledger = [
      ...funds.map(f => ({ ...f, entryType: 'fund', date: f.dateReceived })),
      ...out,
    ].sort((a, b) => new Date(a.date) - new Date(b.date))

    // Running balance, in whole centavos
    let runningCents = 0
    const ledgerWithBalance = ledger.map(entry => {
      runningCents += (entry.entryType === 'fund' ? 1 : -1) * money.toCents(entry.amount)
      return { ...entry, runningBalance: money.fromCents(runningCents) }
    })

    res.json({ ledger: ledgerWithBalance })
  } catch (error) {
    serverError(res, error)
  }
}

// ── Disbursements (audit F-06) ─────────────────────────────────────────────────────────────
// POST /api/finance/expenses/:id/payments { dvNumber, date, amount, mode, reference?, payee?, note? }
// The SK Treasurer (custody of the funds, JMC §4.3.4.5) or the Chairperson records a payment on an
// approved expense. It needs its Disbursement Voucher number (§4.3.5.3), can be partial, never more
// than what is still unpaid nor than the cash on hand.
const MODES = ['cash', 'check', 'transfer']
const unpaidOf = (e) => money.sub(e.amount, money.sum((e.payments || []).filter((p) => !p.voided).map((p) => p.amount)))
const recordPayment = async (req, res) => {
  try {
    const expense = await Expense.findById(req.params.id)
    if (!expense) return res.status(404).json({ message: 'Expense not found.' })
    if (expense.isVoided || expense.status !== 'approved') return res.status(400).json({ message: 'Only an approved expense is paid.' })
    if (expense.paymentTracked !== true) return res.status(400).json({ message: 'This expense was approved before payments were tracked and already counts as paid.' })
    const b = req.body || {}
    const dvNumber = typeof b.dvNumber === 'string' ? b.dvNumber.trim().slice(0, 40) : ''
    const mode = MODES.includes(b.mode) ? b.mode : ''
    const reference = typeof b.reference === 'string' ? b.reference.trim().slice(0, 60) : ''
    const amount = money.round(b.amount)
    const date = b.date ? new Date(b.date) : null
    if (!dvNumber) return res.status(400).json({ message: 'Enter the Disbursement Voucher number. Every payment out of the SK fund goes through one.' })
    if (!mode) return res.status(400).json({ message: 'Choose how it was paid: cash, check or bank transfer.' })
    if (mode !== 'cash' && !reference) return res.status(400).json({ message: mode === 'check' ? 'Enter the check number.' : 'Enter the transfer reference number.' })
    if (!date || Number.isNaN(date.getTime())) return res.status(400).json({ message: 'Enter the date it was paid.' })
    // compare calendar days in the Philippines (a date typed as 2026-03-06 is that day in Manila)
    const phToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
    if (String(b.date).slice(0, 10) > phToday) return res.status(400).json({ message: 'The payment date can’t be in the future.' })
    if (!(amount > 0)) return res.status(400).json({ message: 'Enter the amount paid.' })
    const left = unpaidOf(expense)
    if (amount > left) return res.status(400).json({ message: `Only ₱${left.toLocaleString('en-PH', { minimumFractionDigits: 2 })} of this expense is unpaid.` })
    const { balance } = await getBalance()
    if (amount > balance) return res.status(400).json({ message: `The cash on hand is ₱${balance.toLocaleString('en-PH', { minimumFractionDigits: 2 })}; this payment is ₱${amount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}.` })
    // A voucher number is used once
    const used = await Expense.exists({ payments: { $elemMatch: { dvNumber, voided: { $ne: true } } } })
    if (used) return res.status(400).json({ message: `Disbursement Voucher No. ${dvNumber} is already used for another payment.` })
    expense.payments.push({
      dvNumber, date, amount, mode, reference,
      payee: typeof b.payee === 'string' ? b.payee.trim().slice(0, 120) : '',
      note: typeof b.note === 'string' ? b.note.trim().slice(0, 300) : '',
      paidBy: req.user._id, at: new Date(),
    })
    addHistory(expense, 'paid', req.user, { detail: `Paid ₱${amount} by ${mode}${reference ? ` (${reference})` : ''}, DV No. ${dvNumber}` })
    await expense.save()
    await AuditLog.create({
      user: req.user._id, ipAddress: req.ip, userAgent: req.headers['user-agent'], action: 'RECORD_PAYMENT',
      details: `${req.user.firstName} ${req.user.lastName} recorded a payment of ₱${amount} on “${expense.title}” — DV No. ${dvNumber}, ${mode}${reference ? ` ${reference}` : ''}. Unpaid now ₱${unpaidOf(expense)}.`,
    })
    res.status(201).json({ message: unpaidOf(expense) > 0 ? `Payment recorded. ₱${unpaidOf(expense).toLocaleString('en-PH', { minimumFractionDigits: 2 })} is still unpaid.` : 'Payment recorded. This expense is fully paid.', expense, ...(await getBalance()) })
  } catch (error) { serverError(res, error) }
}

// PUT /api/finance/expenses/:id/payments/:pid/void { reason } — a wrong payment is voided and kept
const voidPayment = async (req, res) => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : ''
    if (reason.length < 5) return res.status(400).json({ message: 'Write why this payment is voided.' })
    const expense = await Expense.findById(req.params.id)
    if (!expense) return res.status(404).json({ message: 'Expense not found.' })
    const p = expense.payments.id(req.params.pid)
    if (!p) return res.status(404).json({ message: 'Payment not found.' })
    if (p.voided) return res.status(400).json({ message: 'Already voided.' })
    Object.assign(p, { voided: true, voidReason: reason, voidedBy: req.user._id, voidedAt: new Date() })
    addHistory(expense, 'voided', req.user, { reason, detail: `Payment voided: ₱${p.amount}, DV No. ${p.dvNumber}` })
    await expense.save()
    await AuditLog.create({
      user: req.user._id, ipAddress: req.ip, userAgent: req.headers['user-agent'], action: 'VOID_PAYMENT',
      details: `${req.user.firstName} ${req.user.lastName} voided the payment of ₱${p.amount} (DV No. ${p.dvNumber}) on “${expense.title}”. Reason: ${reason}`,
    })
    res.json({ message: 'Payment voided. It is kept in the record with the reason.', expense, ...(await getBalance()) })
  } catch (error) { serverError(res, error) }
}

// ── Saved totals vs the records (audit F-21) ──────────────────────────────────────────────
// GET /api/finance/reconcile — saved totals that no longer match the records they come from
const getReconcile = async (req, res) => {
  try {
    const drift = await require('../utils/reconcile').findDrift()
    res.json({ drift, checkedAt: new Date() })
  } catch (error) { serverError(res, error) }
}
// POST /api/finance/reconcile — set those saved totals to the computed figures (never a fund or expense)
const fixReconcile = async (req, res) => {
  try {
    const fixed = await require('../utils/reconcile').fixDrift()
    if (fixed.length) {
      await AuditLog.create({
        user: req.user._id, action: 'RECALCULATE_TOTALS',
        details: `Recalculated ${fixed.length} saved total(s) from the records: ${fixed.map((d) => `${d.title} · ${d.label} ₱${d.saved} → ₱${d.expected}`).join('; ').slice(0, 1500)}`,
      })
    }
    res.json({ message: fixed.length ? `${fixed.length} saved total${fixed.length === 1 ? '' : 's'} recalculated from the records.` : 'Every saved total already matches the records.', fixed })
  } catch (error) { serverError(res, error) }
}

module.exports = {
  __test_getBalance: getBalance, // for tests only
  recordPayment, voidPayment,
  verifyFund,
  getReconcile, fixReconcile,
  attachExpenseReceipt,
  // Funds
  getFunds, recordFund, editFund, voidFund,
  // Expenses
  getExpenses, recordExpense, approveExpense, rejectExpense, voidExpense, linkExpensePpa,
  // Reports
  getSummary, getLedger,
}