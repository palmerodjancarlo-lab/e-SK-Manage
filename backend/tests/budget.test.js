// ============================================================
// File:    budget.test.js
// Test:    The SK budget rules — Annual Budget ceiling, the 25% Personal Services limit,
//          appropriations not below spending, project/activity allocations, expenses only
//          approved within their PPA's remaining appropriation by class (PS / MOOE / CO),
//          program stages, and kabataan seeing only programs that are under way.
// ============================================================

require('./setup')
// a mocked document that works whether the code awaits it directly or calls .populate() first
const doc = (d) => ({ populate: async () => d, then: (ok, bad) => Promise.resolve(d).then(ok, bad) })
const httpMocks = require('node-mocks-http')

jest.mock('../utils/referenceCode', () => ({ nextReferenceCode: async (y) => `${Number(y) || 2026}-001` }))
jest.mock('../models/Program')
jest.mock('../models/Project')
jest.mock('../models/Activity')
jest.mock('../models/Expense')
jest.mock('../models/Fund')
jest.mock('../models/AnnualBudget')
jest.mock('../models/AuditLog')
jest.mock('../models/Announcement')
jest.mock('../models/Committee')
jest.mock('../models/Setting')
jest.mock('../models/User')
jest.mock('../models/Notification')

const User = require('../models/User')
const Notification = require('../models/Notification')
const Program = require('../models/Program')
const Project = require('../models/Project')
const Activity = require('../models/Activity')
const Expense = require('../models/Expense')
const Fund = require('../models/Fund')
const AnnualBudget = require('../models/AnnualBudget')
const AuditLog = require('../models/AuditLog')
const Announcement = require('../models/Announcement')
const Committee = require('../models/Committee')
const Setting = require('../models/Setting')

const budget = require('../config/budget')
const ledger = require('../utils/budgetLedger')
const programs = require('../controllers/programController')
const finance = require('../controllers/financeController')
const budgetCtrl = require('../controllers/budgetController')

const P1 = '64b000000000000000000101'
const P2 = '64b000000000000000000102'
const chair = { _id: '64b0000000000000000000aa', role: 'sk_chairperson', firstName: 'Carlo', lastName: 'Palmero' }

const q = (rows) => {
  const o = { select: () => o, lean: () => o, sort: () => o, populate: () => o, then: (ok, fail) => Promise.resolve(rows).then(ok, fail) }
  return o
}
const makeReq = (body = {}, params = {}, query = {}) => httpMocks.createRequest({ body, params, query, user: chair, headers: {} })
const makeRes = () => {
  const res = httpMocks.createResponse()
  res.json = jest.fn((d) => { res._json = d; return res })
  res.status = jest.fn((c) => { res._status = c; return res })
  return res
}

// SK FY 2026 Annual Budget: ₱419,284.50 available (no beginning balance)
const FY26 = { fiscalYear: 2026, beginningBalance: 0, tenPercentShare: 419284.5, otherReceipts: 0 }
let annual, programRows, spendRows

beforeEach(() => {
  jest.clearAllMocks()
  annual = FY26
  programRows = []
  spendRows = []
  AnnualBudget.findOne = jest.fn(() => q(annual))
  Program.find = jest.fn(() => q(programRows))
  Expense.aggregate = jest.fn(async () => spendRows)
  // no open projects or activities unless a test says so (a program is Completed only when they are)
  Project.find = jest.fn(() => q([]))
  Activity.find = jest.fn(() => q([]))
  // the 25%/15% caps are taken from the funds available unless a test sets the base (audit F-36)
  Setting.findOne = jest.fn(() => ({ select: () => ({ lean: async () => null }) }))
  AuditLog.create = jest.fn().mockResolvedValue({})
  Announcement.exists = jest.fn().mockResolvedValue(false)
  Announcement.create = jest.fn().mockResolvedValue({})
  Announcement.updateMany = jest.fn().mockResolvedValue({})
})

const prog = (id, ps, mooe, co, extra = {}) => ({ _id: id, title: `PPA ${id.slice(-3)}`, fiscalYear: 2026, status: 'ongoing', budget: { personnelServices: ps, mooe, capitalOutlay: co }, ...extra })

describe('rules from the SK', () => {
  test('Personal Services limit is 25% — the SK’s own FY 2026 budget sits exactly on it', () => {
    expect(budget.PS_CAP).toBe(0.25)
    expect(Math.round(419284.5 * budget.PS_CAP * 100) / 100).toBe(104821.13)
  })

  test('fuel and transport are MOOE; sports equipment is Capital Outlay; honoraria are PS', () => {
    expect(budget.accountOf('5-02-03-050')).toEqual(expect.objectContaining({ title: 'Fuel, Oil and Lubricant Expenses', cls: 'mooe' }))
    expect(budget.accountOf('Transportation and Delivery Expenses').cls).toBe('mooe')
    expect(budget.accountOf('1-07-05-080')).toEqual(expect.objectContaining({ title: 'Sports Equipment', cls: 'co' }))
    expect(budget.accountOf('5-01-02-050')).toEqual(expect.objectContaining({ title: 'Honoraria', cls: 'ps' }))
  })

  test('the program groups are the SK Annual Budget’s', () => {
    expect(budget.AREAS).toEqual(expect.arrayContaining(['General Administration Program', 'Equitable Access to Quality Education', 'Gender Sensitivity']))
  })

  test('old program words map to the new stages', () => {
    expect(budget.normalizeStage('planned')).toBe('proposed')
    expect(budget.normalizeStage('completed')).toBe('implemented')
    expect(budget.normalizeStage('liquidated')).toBe('liquidated')
  })
})

describe('appropriations against the Annual Budget', () => {
  test('a PPA that fits is allowed', async () => {
    programRows = [prog(P2, 104821.13, 40000, 92300)]
    const err = await ledger.checkProgramBudget({ next: prog(P1, 0, 32000, 0) })
    expect(err).toBeNull()
  })

  test('more than the funds available is refused', async () => {
    programRows = [prog(P2, 104821.13, 222000, 92300)]           // 419,121.13 already
    const err = await ledger.checkProgramBudget({ next: prog(P1, 0, 1000, 0) })
    expect(err).toMatch(/more than the ₱419,284\.50 available/)
    expect(err).toMatch(/₱163\.37 left to appropriate/)
  })

  test('Personal Services over 25% is refused', async () => {
    programRows = [prog(P2, 104821.13, 0, 0)]
    const err = await ledger.checkProgramBudget({ next: prog(P1, 1, 0, 0) })
    expect(err).toMatch(/over the 25% limit of ₱104,821\.13/)
  })

  test('the program being edited is not counted twice', async () => {
    await ledger.checkProgramBudget({ next: prog(P1, 0, 1000, 0), programId: P1 })
    expect(Program.find).toHaveBeenCalledWith(expect.objectContaining({ fiscalYear: 2026, _id: expect.any(Object) }))
  })

  test('no Annual Budget for the year → nothing to check against', async () => {
    annual = null
    expect(await ledger.checkProgramBudget({ next: prog(P1, 999999, 999999, 0) })).toBeNull()
  })

  test('an appropriation can’t be cut below what was already spent from it', async () => {
    spendRows = [{ _id: { program: P1, cls: 'mooe' }, total: 8500 }]
    const err = await ledger.checkProgramBudget({ next: prog(P1, 0, 8000, 0), programId: P1 })
    expect(err).toMatch(/MOOE.*can't be lower than the ₱8,500\.00 already spent/)
  })

  test('the Annual Budget can’t be set below what the year already appropriates', async () => {
    programRows = [prog(P2, 50000, 300000, 0)]
    expect(await ledger.checkAnnualBudget(2026, { tenPercentShare: 300000 })).toMatch(/can't be lower than that/)
    expect(await ledger.checkAnnualBudget(2026, { tenPercentShare: 419284.5 })).toBeNull()
  })
})

describe('approving an expense', () => {
  const exp = (over = {}) => ({ _id: 'e1', title: 'Basketballs', amount: 7500, program: P1, budgetClass: 'co', status: 'pending', isVoided: false, receiptPhoto: 'https://res.cloudinary.com/demo/receipt.jpg', save: jest.fn().mockResolvedValue(), ...over })

  test('must have an object of expenditure and a PPA', async () => {
    expect(await ledger.checkExpenseFits(exp({ budgetClass: '' }))).toMatch(/what was bought/)
    expect(await ledger.checkExpenseFits(exp({ program: null }))).toMatch(/Charge this expense to a PPA/)
  })

  test('fits the remaining appropriation of its class', async () => {
    Program.findById = jest.fn(() => q(prog(P1, 0, 30000, 10000)))
    spendRows = [{ _id: { program: P1, cls: 'co' }, total: 2000 }]
    expect(await ledger.checkExpenseFits(exp({ amount: 8000 }))).toBeNull()
    expect(await ledger.checkExpenseFits(exp({ amount: 8000.01 }))).toMatch(/only ₱8,000\.00 of Capital Outlay left/)
  })

  test('no money is spent from a PPA that is still Proposed (not yet approved)', async () => {
    Program.findById = jest.fn(() => q(prog(P1, 0, 30000, 10000, { status: 'proposed' })))
    expect(await ledger.checkExpenseFits(exp({ amount: 100 }))).toMatch(/still Proposed/)
    Program.findById = jest.fn(() => q(prog(P1, 0, 30000, 10000, { status: 'planned' }))) // older word for Proposed
    expect(await ledger.checkExpenseFits(exp({ amount: 100 }))).toMatch(/still Proposed/)
  })

  test('a class with no appropriation is refused even when another class has money', async () => {
    Program.findById = jest.fn(() => q(prog(P1, 0, 30000, 0)))
    expect(await ledger.checkExpenseFits(exp())).toMatch(/has no Capital Outlay appropriation/)
  })

  test('the controller refuses with the reason and does not approve', async () => {
    const e = exp({ amount: 55000 })
    Expense.findById = jest.fn(() => doc(e))
    Program.findById = jest.fn(() => q(prog(P1, 0, 30000, 0)))
    const res = makeRes()
    await finance.approveExpense(makeReq({}, { id: 'e1' }), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/no Capital Outlay appropriation/)
    expect(e.save).not.toHaveBeenCalled()
  })

  test('approved when it fits and the funds are there', async () => {
    const e = exp({ amount: 55000 })
    Expense.findById = jest.fn(() => doc(e))
    Program.findById = jest.fn(() => q(prog(P1, 0, 30000, 60000)))
    Expense.aggregate = jest.fn()
      .mockResolvedValueOnce([])                     // spending of the PPA
      .mockResolvedValue([])                         // approved and paid totals (balance): none yet
    Fund.aggregate = jest.fn().mockResolvedValue([{ total: 400000 }])
    const res = makeRes()
    await finance.approveExpense(makeReq({}, { id: 'e1' }), res)
    expect(e.status).toBe('approved')
    expect(e.save).toHaveBeenCalled()
    expect(e.statusHistory.map((h) => h.action)).toEqual(['approved']) // the step is kept on the record
  })
})

describe('Capital Outlay is only for items of ₱50,000 or more', () => {
  test('an equipment expense under ₱50,000 is not approved', async () => {
    const e = { _id: 'e1', title: 'Basketballs', amount: 7500, program: P1, budgetClass: 'co', status: 'pending', isVoided: false, receiptPhoto: 'https://res.cloudinary.com/demo/receipt.jpg', save: jest.fn().mockResolvedValue() }
    Expense.findById = jest.fn(() => doc(e))
    const res = makeRes()
    await finance.approveExpense(makeReq({}, { id: 'e1' }), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/₱50,000\.00 or more/)
    expect(e.save).not.toHaveBeenCalled()
  })

  test('the rule itself: CO under ₱50,000 refused; ₱50,000 and other classes allowed; a program CO budget of 0 is fine', () => {
    const { coExpenseError, coBudgetError } = require('../config/budget')
    expect(coExpenseError('co', 49999.99)).toMatch(/₱50,000\.00 or more/)
    expect(coExpenseError('co', 50000)).toBeNull()
    expect(coExpenseError('mooe', 500)).toBeNull()
    expect(coBudgetError({ capitalOutlay: 47200 })).toMatch(/₱50,000\.00 or more/)
    expect(coBudgetError({ capitalOutlay: 0 })).toBeNull()
    expect(coBudgetError({ capitalOutlay: 50000 })).toBeNull()
  })
})

describe('projects and activities stay inside the program', () => {
  test('a project can’t be allocated more than is left of the program', async () => {
    Program.findById = jest.fn().mockResolvedValue({ _id: P1, title: 'Sports', budget: { mooe: 60000, capitalOutlay: 15000 }, totalBudget: 75000 })
    Project.find = jest.fn(() => q([{ allocatedBudget: 45000 }]))
    Project.create = jest.fn()
    const res = makeRes()
    await programs.createProject(makeReq({ title: 'Fun Run', allocatedBudget: 30001 }, { programId: P1 }), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/only ₱30,000\.00 is left to allocate/)
    expect(Project.create).not.toHaveBeenCalled()
  })

  test('an activity can’t cost more than is left of its project', async () => {
    Project.findById = jest.fn(() => ({ populate: jest.fn().mockResolvedValue({ _id: 'pr1', title: 'League', allocatedBudget: 45000, program: { _id: P1 } }) }))
    Activity.find = jest.fn(() => q([{ estimatedCost: 30000 }]))
    Activity.create = jest.fn()
    const res = makeRes()
    await programs.createActivity(makeReq({ title: 'Finals', startDate: '2026-12-12', endDate: '2026-12-12', estimatedCost: 15001 }, { projectId: 'pr1' }), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/only ₱15,000\.00 is left for this one/)
    expect(Activity.create).not.toHaveBeenCalled()
  })
})

describe('programs', () => {
  test('a new program always starts as Proposed and keeps only known fields', async () => {
    Program.create = jest.fn().mockImplementation(async (d) => ({ _id: P1, ...d }))
    const res = makeRes()
    await programs.createProgram(makeReq({
      title: 'Table Games Tournament', status: 'liquidated', fiscalYear: 2026, isAdmin: true,
      beneficiaryGroups: ['In-school youth', 'Made-up group'], openAge: true,
      budget: { mooe: '9300', personnelServices: '', capitalOutlay: 'x' },
    }), res)
    const saved = Program.create.mock.calls[0][0]
    expect(saved).toEqual(expect.objectContaining({ status: 'proposed', beneficiaryGroups: ['In-school youth'], openAge: true, totalBudget: 9300 }))
    expect(saved.budget).toEqual({ mooe: 9300, personnelServices: 0, capitalOutlay: 0 })
    expect(saved.isAdmin).toBeUndefined()
    expect(Announcement.create).not.toHaveBeenCalled()   // kabataan don't hear about proposals
  })

  // A negative amount is refused with a message (it used to be saved as ₱0 without a word)
  test('a negative budget or an impossible fiscal year is refused', async () => {
    Program.create = jest.fn()
    for (const body of [{ budget: { mooe: 1000, personnelServices: -5 } }, { fiscalYear: 1999 }]) {
      const res = makeRes()
      await programs.createProgram(makeReq({ title: 'Table Games Tournament', fiscalYear: 2026, ...body }), res)
      expect(res._status).toBe(400)
    }
    expect(Program.create).not.toHaveBeenCalled()
  })

  const doc = (over = {}) => {
    const d = { _id: P1, title: 'Sports', status: 'proposed', fiscalYear: 2026, budget: { mooe: 1000 }, documents: [], progressUpdates: [], showToKabataan: true, ...over }
    d.progressUpdates.push = jest.fn()
    d.save = jest.fn().mockResolvedValue(d)
    d.toObject = () => ({ ...d })
    return d
  }

  test('Proposed → Ongoing needs a supporting document', async () => {
    Program.findById = jest.fn().mockResolvedValue(doc())
    const res = makeRes()
    await programs.addProgressUpdate(makeReq({ note: 'Started', status: 'ongoing' }, { id: P1 }), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/Attach the supporting document/)
  })

  test('a Proposed program cannot skip straight to Implemented without the document', async () => {
    const d = doc()
    Program.findById = jest.fn().mockResolvedValue(d)
    const res = makeRes()
    await programs.addProgressUpdate(makeReq({ note: 'Done', status: 'implemented' }, { id: P1 }), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/before marking it Completed/)
    expect(d.status).toBe('proposed')
  })

  test('a Proposed program can still be cancelled without a document', async () => {
    const d = doc()
    Program.findById = jest.fn().mockResolvedValue(d)
    await programs.addProgressUpdate(makeReq({ note: 'Dropped: the venue is unavailable this year', status: 'cancelled' }, { id: P1 }), makeRes())
    expect(d.status).toBe('cancelled')
    expect(d.cancelReason).toBe('Dropped: the venue is unavailable this year')
  })

  test('cancelling needs a real reason (at least 10 characters)', async () => {
    const d = doc()
    Program.findById = jest.fn().mockResolvedValue(d)
    const res = makeRes()
    await programs.addProgressUpdate(makeReq({ note: 'Dropped', status: 'cancelled' }, { id: P1 }), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/reason for cancelling/)
    expect(d.status).toBe('proposed')
  })

  test('with the document it moves to Ongoing and is announced to kabataan', async () => {
    const d = doc({ documents: [{ name: 'SK Resolution No. 7' }] })
    Program.findById = jest.fn().mockResolvedValue(d)
    const res = makeRes()
    await programs.addProgressUpdate(makeReq({ note: 'Resolution approved', status: 'ongoing' }, { id: P1 }), res)
    expect(d.status).toBe('ongoing')
    expect(Announcement.create).toHaveBeenCalledWith(expect.objectContaining({ title: 'Sports', sourceType: 'program' }))
  })

  test('Liquidated needs every expense approved or rejected first', async () => {
    Program.findById = jest.fn().mockResolvedValue(doc({ status: 'implemented' }))
    Expense.countDocuments = jest.fn().mockResolvedValue(2)
    const res = makeRes()
    await programs.addProgressUpdate(makeReq({ note: 'Done', status: 'liquidated' }, { id: P1 }), res)
    expect(res._json.message).toMatch(/2 expenses are still waiting for approval/)
  })

  test('kabataan only get programs that are under way', async () => {
    Setting.findOne = jest.fn(() => q(null))
    Program.find = jest.fn(() => q([]))
    Project.find = jest.fn(() => q([]))
    Activity.find = jest.fn(() => q([]))
    Expense.find = jest.fn(() => q([]))
    Fund.find = jest.fn(() => q([]))
    await programs.getPublicPrograms(makeReq(), makeRes())
    expect(Program.find.mock.calls[0][0]).toEqual(expect.objectContaining({ status: { $in: budget.PUBLIC_STAGES } }))
    expect(budget.PUBLIC_STAGES).not.toContain('proposed')
  })
})

describe('kabataan see each program’s budget (objective 3c), unless the Chairperson hides it', () => {
  const G = '64b0000000000000000000a1'
  const PR = '64b0000000000000000000b1'
  const AC = '64b0000000000000000000d1'
  const load = async (setting) => {
    Setting.findOne = jest.fn(() => q(setting))
    Program.find = jest.fn(() => q([{ _id: G, title: 'Sports', status: 'ongoing', budget: { mooe: 40000, capitalOutlay: 10000 }, totalBudget: 50000 }]))
    Project.find = jest.fn(() => q([{ _id: PR, program: G, title: 'Basketball league', allocatedBudget: 30000 }]))
    Activity.find = jest.fn(() => q([{ _id: AC, project: PR, program: G, title: 'Opening', estimatedCost: 5000 }]))
    Expense.find = jest.fn(() => q([{ amount: 1200, activity: AC }]))
    Fund.find = jest.fn(() => q([]))
    const res = makeRes()
    await programs.getPublicPrograms(makeReq(), res)
    return res._json
  }

  test('shown by default: budget, project allocation and activity estimate', async () => {
    const out = await load(null)
    expect(out.showBudgets).toBe(true)
    const g = out.programs[0]
    expect(g.budget).toBe(50000)
    expect(g.spent).toBe(1200)
    expect(g.projects[0].budget).toBe(30000)
    expect(g.projects[0].activities[0].budget).toBe(5000)
  })

  test('always shown, even if an old setting said to hide them (full transparency)', async () => {
    const out = await load({ showProgramBudgets: false })
    expect(out.showBudgets).toBe(true)
    expect(out.programs[0].budget).toBe(50000)
    expect(out.programs[0].projects[0].budget).toBe(30000)
  })

  test('there is no switch to hide them any more', () => {
    expect(budgetCtrl.setKabataanView).toBeUndefined()
    expect(budgetCtrl.getKabataanView).toBeUndefined()
  })
})

describe('budget reference and Annual Budget endpoint', () => {
  test('reference lists the classes with definitions, the accounts and the 25% limit', () => {
    const res = makeRes()
    budgetCtrl.getReference(makeReq(), res)
    expect(res._json.classes.map((c) => c.key)).toEqual(['ps', 'mooe', 'co'])
    expect(res._json.classes[1].definition).toMatch(/operating costs/)
    expect(res._json.psCap).toBe(0.25)
  })

  test('saving the Annual Budget is refused below the year’s appropriations', async () => {
    programRows = [prog(P2, 0, 400000, 0)]
    AnnualBudget.findOne = jest.fn().mockResolvedValue(null)
    const res = makeRes()
    await budgetCtrl.saveAnnual(makeReq({ tenPercentShare: 350000 }, { year: '2026' }), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/can't be lower than that/)
  })
})

describe('committee head on their PPA', () => {
  const kagawad = { _id: '64b0000000000000000000bb', role: 'sk_kagawad', firstName: 'Ian', lastName: 'Profugo' }
  const asKagawad = (body, params) => httpMocks.createRequest({ body, params, user: kagawad, headers: {} })
  const doc = (over = {}) => {
    const d = { _id: P1, title: 'Road repair', status: 'ongoing', fiscalYear: 2026, personResponsible: 'Committee on Infrastructure', budget: { co: 1000 }, documents: [], progressUpdates: [], showToKabataan: true, ...over }
    d.save = jest.fn().mockResolvedValue(d)
    d.toObject = () => ({ ...d })
    return d
  }

  test('the head of the PPA’s committee can post a progress note', async () => {
    const d = doc()
    Program.findById = jest.fn().mockResolvedValue(d)
    Committee.exists = jest.fn().mockResolvedValue({ _id: 'c1' })
    const res = makeRes()
    await programs.addProgressUpdate(asKagawad({ note: 'Materials delivered' }, { id: P1 }), res)
    expect(res._status).toBe(201)
    expect(Committee.exists).toHaveBeenCalledWith({ name: 'Committee on Infrastructure', head: kagawad._id, isActive: true })
    expect(d.progressUpdates).toHaveLength(1)
  })

  test('the committee head cannot change the stage — it becomes a request for the Chairperson', async () => {
    const d = doc()
    Program.findById = jest.fn().mockResolvedValue(d)
    Committee.exists = jest.fn().mockResolvedValue({ _id: 'c1' })
    User.find = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve([{ _id: 'chair1' }]) }) }))
    Notification.insertMany = jest.fn().mockResolvedValue([])
    const res = makeRes()
    await programs.addProgressUpdate(asKagawad({ note: 'Done', status: 'implemented' }, { id: P1 }), res)
    expect(d.status).toBe('ongoing')                          // not moved yet
    expect(d.stageRequest).toMatchObject({ to: 'implemented', note: 'Done' })
    expect(Notification.insertMany).toHaveBeenCalledWith([expect.objectContaining({ user: 'chair1', type: 'STAGE_REQUEST' })])
  })

  test('the Chairperson approves the request and the stage moves', async () => {
    const d = doc({ stageRequest: { to: 'implemented', note: 'Done', requestedBy: 'k1' } })
    Program.findById = jest.fn().mockResolvedValue(d)
    Notification.create = jest.fn().mockResolvedValue({})
    const res = makeRes()
    await programs.reviewStageRequest(makeReq({ decision: 'approve' }, { id: P1 }), res)
    expect(d.status).toBe('implemented')
    expect(d.stageRequest.to).toBe('')
    expect(Notification.create).toHaveBeenCalledWith(expect.objectContaining({ user: 'k1', type: 'STAGE_APPROVED' }))
  })

  test('an officer who does not head the committee is refused', async () => {
    Program.findById = jest.fn().mockResolvedValue(doc())
    Committee.exists = jest.fn().mockResolvedValue(null)
    const res = makeRes()
    await programs.addDocument(asKagawad({ name: 'Photo of site', url: 'https://x.test/a.pdf' }, { id: P1 }), res)
    expect(res._status).toBe(403)
  })

  test('the committee head can attach a document', async () => {
    const d = doc()
    Program.findById = jest.fn().mockResolvedValue(d)
    Committee.exists = jest.fn().mockResolvedValue({ _id: 'c1' })
    const res = makeRes()
    await programs.addDocument(asKagawad({ name: 'Canvass', url: 'https://x.test/a.pdf' }, { id: P1 }), res)
    expect(res._status).toBe(201)
    expect(d.documents).toHaveLength(1)
  })
})

describe('receipts (the ISO evaluators: spent money must have its receipt)', () => {
  const Expense = require('../models/Expense')
  const { approveExpense, attachExpenseReceipt } = require('../controllers/financeController')
  const pending = (over = {}) => ({ _id: 'e9', title: 'Seedlings', amount: 3000, program: P1, budgetClass: 'mooe', status: 'pending', isVoided: false, receiptPhoto: '', save: jest.fn().mockResolvedValue(), ...over })

  test('an expense without a receipt can’t be approved', async () => {
    const e = pending()
    Expense.findById = jest.fn(() => doc(e))
    const res = makeRes()
    await approveExpense(makeReq({}, { id: 'e9' }), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/receipt/i)
    expect(e.status).toBe('pending')
  })

  test('the receipt can be attached later, while the expense waits for approval', async () => {
    const e = pending()
    Expense.findById = jest.fn(() => doc(e))
    const res = makeRes()
    await attachExpenseReceipt(makeReq({ receiptPhoto: 'https://res.cloudinary.com/demo/or-1.jpg' }, { id: 'e9' }), res)
    expect(e.receiptPhoto).toBe('https://res.cloudinary.com/demo/or-1.jpg')
    expect(e.save).toHaveBeenCalled()
  })

  test('…but not to an approved or voided expense, and not without an upload', async () => {
    for (const over of [{ status: 'approved' }, { isVoided: true }]) {
      Expense.findById = jest.fn(() => doc(pending(over)))
      const res = makeRes()
      await attachExpenseReceipt(makeReq({ receiptPhoto: 'https://res.cloudinary.com/demo/x.jpg' }, { id: 'e9' }), res)
      expect(res._status).toBe(400)
    }
    const res = makeRes()
    await attachExpenseReceipt(makeReq({ receiptPhoto: 'javascript:alert(1)' }, { id: 'e9' }), res)
    expect(res._status).toBe(400)
  })
})

// A program is Completed only when its projects are, and a project only when its activities are
// (cancelled ones don't count), so the recorded progress is true (2026-11-29)
describe('finished only when the parts are finished', () => {
  test('a program with a project still Ongoing cannot be marked Completed', async () => {
    const p = { _id: 'p1', title: 'Liga', status: 'ongoing', documents: [{ name: 'Res', status: 'verified' }] }
    Project.find = jest.fn(() => q([{ title: 'Finals', status: 'ongoing' }]))
    const err = await programs.__test_stageError(p, 'implemented')
    expect(err).toMatch(/Its project is not Completed yet \(“Finals”\)\. Complete or cancel it before marking the program Completed/)
    expect(Project.find.mock.calls[0][0]).toMatchObject({ program: 'p1', status: { $in: ['planned', 'ongoing'] } })
  })

  test('once every project is Completed or cancelled, it can be', async () => {
    const p = { _id: 'p1', title: 'Liga', status: 'ongoing', documents: [{ name: 'Res', status: 'verified' }] }
    Project.find = jest.fn(() => q([]))
    expect(await programs.__test_stageError(p, 'implemented')).toBeNull()
  })
})
