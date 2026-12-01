// ============================================================
// File:    ppaFeedback.test.js
// Test:    Expenses linked to their PPA (so Budget Utilization adds them up),
//          event feedback opening at the start, ABYIP signatories,
//          and Rewards limited to the Secretary and Chairperson.
// ============================================================

require('./setup')
const httpMocks = require('node-mocks-http')

jest.mock('../models/Expense')
jest.mock('../models/Fund')
jest.mock('../models/Activity')
jest.mock('../models/Project')
jest.mock('../models/Program')
jest.mock('../models/AuditLog')
jest.mock('../models/Setting')
jest.mock('../models/Meeting')
jest.mock('../models/User')
jest.mock('../models/Notification')
const UserModel = require('../models/User')
const Notification = require('../models/Notification')
// The budget-fit check has its own tests (budget.test.js); here it passes unless a test says otherwise
jest.mock('../utils/budgetLedger', () => ({ ...jest.requireActual('../utils/budgetLedger'), checkExpenseFits: jest.fn().mockResolvedValue(null) }))
const { checkExpenseFits } = require('../utils/budgetLedger')

const Expense  = require('../models/Expense')
const Fund     = require('../models/Fund')
const Activity = require('../models/Activity')
const Project  = require('../models/Project')
const Program  = require('../models/Program')
const AuditLog = require('../models/AuditLog')
const Meeting  = require('../models/Meeting')
const { recordExpense, linkExpensePpa } = require('../controllers/financeController')
const { addComment } = require('../controllers/meetingController')

const chair = { _id: 'c1', firstName: 'Maria', lastName: 'Santos', role: 'sk_chairperson' }
const kab   = { _id: 'k1', firstName: 'Ana', lastName: 'Cruz', role: 'kabataan' }
const PROG = '64b0000000000000000000a1'
const PROJ = '64b0000000000000000000b1'
const ACT  = '64b0000000000000000000c1'
const makeReq = (user, body = {}, params = {}) => httpMocks.createRequest({ user, body, params, headers: {} })
const makeRes = () => {
  const res  = httpMocks.createResponse()
  res.json   = jest.fn((data) => { res._json = data; return res })
  res.status = jest.fn((code) => { res._status = code; return res })
  return res
}
const selectable = (value) => ({ select: jest.fn().mockResolvedValue(value) })

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  Fund.aggregate = jest.fn().mockResolvedValue([{ _id: null, total: 100000 }])
  Expense.aggregate = jest.fn().mockResolvedValue([{ _id: null, total: 0 }])
  Expense.create = jest.fn().mockImplementation(async (d) => { const e = { _id: 'e1', ...d }; e.populate = jest.fn().mockResolvedValue(e); return e })
  Expense.find = jest.fn(() => ({ select: () => ({ lean: async () => [] }), then: (ok, bad) => Promise.resolve([]).then(ok, bad) })) // none found (F-25 duplicate check, activity cost)
  UserModel.exists = jest.fn().mockResolvedValue(null)                          // no Treasurer account unless a test adds one
  UserModel.find = jest.fn(() => ({ select: () => ({ lean: async () => [{ _id: 't1' }] }) }))
  Notification.insertMany = jest.fn().mockResolvedValue([])
})

describe('recording an expense against a PPA', () => {
  const body = (ppa) => ({ title: 'Snacks', amount: 500, dateSpent: '2026-10-10', objectCode: '5-02-03-990', receiptPhoto: 'https://res.cloudinary.com/demo/receipt.jpg', ...ppa })

  test('picking an activity also saves its project and program', async () => {
    Activity.findById = jest.fn(() => selectable({ _id: ACT, project: PROJ, program: PROG }))
    const res = makeRes()
    await recordExpense(makeReq(chair, body({ activity: ACT })), res)
    expect(Expense.create).toHaveBeenCalledWith(expect.objectContaining({ activity: ACT, project: PROJ, program: PROG, objectCode: '5-02-03-990', budgetClass: 'mooe' }))
  })

  test('picking a project saves its program', async () => {
    Project.findById = jest.fn(() => selectable({ _id: PROJ, program: PROG }))
    const res = makeRes()
    await recordExpense(makeReq(chair, body({ project: PROJ })), res)
    expect(Expense.create).toHaveBeenCalledWith(expect.objectContaining({ activity: null, project: PROJ, program: PROG }))
  })

  test('a PPA that no longer exists is refused', async () => {
    Program.findById = jest.fn(() => selectable(null))
    const res = makeRes()
    await recordExpense(makeReq(chair, body({ program: PROG })), res)
    expect(res._status).toBe(400)
    expect(Expense.create).not.toHaveBeenCalled()
  })

  test('an expense is not saved without its receipt', async () => {
    for (const receiptPhoto of [undefined, '', 'not-a-link']) {
      const res = makeRes()
      await recordExpense(makeReq(chair, body({ receiptPhoto })), res)
      expect(res._status).toBe(400)
      expect(res._json.message).toMatch(/receipt/i)
    }
    expect(Expense.create).not.toHaveBeenCalled()
  })

  test('what was bought must be a real account — anything else is refused', async () => {
    for (const objectCode of ['not-an-account', { $ne: '' }]) {
      const res = makeRes()
      await recordExpense(makeReq(chair, body({ objectCode })), res)
      expect(res._status).toBe(400)
    }
    expect(Expense.create).not.toHaveBeenCalled()
  })

  test('what was bought may be left blank when recording; the Chairperson sets it before approving', async () => {
    const res = makeRes()
    await recordExpense(makeReq(chair, body({ objectCode: '' })), res)
    expect(Expense.create).toHaveBeenCalledWith(expect.objectContaining({ objectCode: '', budgetClass: '' }))
  })

  test('an account without a code is chosen by its title (Capital Outlay)', async () => {
    const res = makeRes()
    await recordExpense(makeReq(chair, body({ objectCode: '1-07-05-080', amount: 65000 })), res)
    expect(Expense.create).toHaveBeenCalledWith(expect.objectContaining({ objectCode: '1-07-05-080', budgetClass: 'co' }))
  })

  test('Capital Outlay is only for items of ₱50,000 or more', async () => {
    const res = makeRes()
    await recordExpense(makeReq(chair, body({ objectCode: '1-07-05-080', amount: 12000 })), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/₱50,000\.00 or more/)
    expect(Expense.create).not.toHaveBeenCalled()
  })

  test('an expense over what is left of its PPA is refused when recorded, not only at approval', async () => {
    Program.findById = jest.fn(() => selectable({ _id: PROG }))
    checkExpenseFits.mockResolvedValueOnce('This is ₱2,000.00 but “Tree Planting” has only ₱1,300.00 of Maintenance and Other Operating Expenses left.')
    const res = makeRes()
    await recordExpense(makeReq(chair, body({ program: PROG })), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/only ₱1,300\.00/)
    expect(checkExpenseFits).toHaveBeenCalledWith(expect.objectContaining({ program: PROG, budgetClass: 'mooe' }))
    expect(Expense.create).not.toHaveBeenCalled()
  })

  test('an expense not for a PPA can still be recorded (it must be charged before approval)', async () => {
    const res = makeRes()
    await recordExpense(makeReq(chair, body({})), res)
    expect(Expense.create).toHaveBeenCalledWith(expect.objectContaining({ program: null, project: null, activity: null }))
  })
})

describe('the Chairperson’s own expenses', () => {
  const body = (over) => ({ title: 'Snacks', amount: 500, dateSpent: '2026-10-10', objectCode: '5-02-03-990', receiptPhoto: 'https://res.cloudinary.com/demo/receipt.jpg', program: PROG, ...over })
  const treas = { _id: 't1', firstName: 'Cora', lastName: 'Treas', role: 'sk_treasurer' }
  beforeEach(() => { Program.findById = jest.fn(() => selectable({ _id: PROG })) })

  test('wait for the SK Treasurer, who is told (Phase 5, audit F-10: no one approves their own)', async () => {
    UserModel.exists = jest.fn().mockResolvedValue({ _id: 't1' })
    const res = makeRes()
    await recordExpense(makeReq(chair, body()), res)
    expect(Expense.create).toHaveBeenCalledWith(expect.objectContaining({ status: 'pending' }))
    expect(res._json).toMatchObject({ approved: false, message: 'Expense recorded. Waiting for the SK Treasurer to approve it.' })
    expect(Notification.insertMany.mock.calls[0][0][0]).toMatchObject({ user: 't1', type: 'MONEY_TO_CHECK' })
  })

  test('with no Treasurer account they are approved on saving when every check passes, and it says why', async () => {
    const res = makeRes()
    await recordExpense(makeReq(chair, body()), res)
    expect(Expense.create).toHaveBeenCalledWith(expect.objectContaining({ status: 'approved', approvedBy: 'c1' }))
    expect(Expense.create.mock.calls[0][0].statusHistory[1].detail).toMatch(/no active Treasurer account/)
    expect(res._json).toMatchObject({ approved: true })
    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'APPROVE_EXPENSE' }))
  })

  test('wait for approval when a check is not met yet (e.g. what was bought is blank), with the reason', async () => {
    Program.findById = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve({ _id: PROG, title: 'Liga', status: 'ongoing' }) }) }))
    checkExpenseFits.mockResolvedValueOnce('Choose what was bought before approving (Charge to program → What was bought).')
    const res = makeRes()
    await recordExpense(makeReq(chair, body({ objectCode: '' })), res)
    expect(Expense.create).toHaveBeenCalledWith(expect.objectContaining({ status: 'pending' }))
    expect(res._json.approved).toBe(false)
    expect(res._json.message).toMatch(/not approved yet: Choose what was bought/)
  })

  test('the Treasurer’s expenses always wait for the Chairperson', async () => {
    const res = makeRes()
    await recordExpense(makeReq(treas, body()), res)
    expect(Expense.create).toHaveBeenCalledWith(expect.objectContaining({ status: 'pending' }))
    expect(Expense.create.mock.calls[0][0].approvedBy).toBeUndefined()
    expect(res._json.approved).toBe(false)
  })
})

describe('linking an existing expense to a PPA', () => {
  const expenseDoc = (over = {}) => {
    const e = { _id: 'e1', title: 'Tarpaulin', amount: 1200, isVoided: false, program: null, project: null, activity: null, save: jest.fn().mockResolvedValue(), ...over }
    e.populate = jest.fn().mockImplementation(async () => { e.program = e.program && { title: 'Educational Assistance' }; return e })
    return e
  }

  test('the Chairperson links an old expense; the change is audit-logged', async () => {
    const e = expenseDoc()
    Expense.findById = jest.fn(() => ({ populate: jest.fn().mockResolvedValue(e) }))
    Program.findById = jest.fn(() => selectable({ _id: PROG }))
    const res = makeRes()
    await linkExpensePpa(makeReq(chair, { program: PROG }, { id: 'e1' }), res)
    expect(e.save).toHaveBeenCalled()
    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'LINK_EXPENSE_PPA', details: expect.stringContaining('Educational Assistance') }))
    expect(res._json.message).toMatch(/Charged to Educational Assistance/)
  })

  test('an approved expense keeps its charge: moving it to another program is refused (audit F-09)', async () => {
    const OTHER = '64b0000000000000000000a2'
    const e = expenseDoc({ status: 'approved', program: { _id: PROG, title: 'Liga' }, objectCode: '5-02-03-990', budgetClass: 'mooe' })
    Expense.findById = jest.fn(() => ({ populate: jest.fn().mockResolvedValue(e) }))
    Program.findById = jest.fn(() => selectable({ _id: OTHER }))
    const res = makeRes()
    await linkExpensePpa(makeReq(chair, { program: OTHER, objectCode: '5-02-03-990' }, { id: 'e1' }), res)
    expect(res._status).toBe(409)
    expect(e.save).not.toHaveBeenCalled()
  })

  test('an approved expense with no program yet (approved before programs were required) is charged once', async () => {
    const e = expenseDoc({ status: 'approved', program: null, objectCode: '', budgetClass: '' })
    Expense.findById = jest.fn(() => ({ populate: jest.fn().mockResolvedValue(e) }))
    Program.findById = jest.fn(() => selectable({ _id: PROG }))
    const res = makeRes()
    await linkExpensePpa(makeReq(chair, { program: PROG, objectCode: '5-02-03-990' }, { id: 'e1' }), res)
    expect(res._status).toBeUndefined()
    expect(e.save).toHaveBeenCalled()
    expect(e.statusHistory.map((h) => h.action)).toEqual(['charged'])
  })

  test('a voided expense cannot be linked', async () => {
    Expense.findById = jest.fn(() => ({ populate: jest.fn().mockResolvedValue(expenseDoc({ isVoided: true })) }))
    const res = makeRes()
    await linkExpensePpa(makeReq(chair, { program: PROG }, { id: 'e1' }), res)
    expect(res._status).toBe(400)
  })
})

describe('event feedback', () => {
  const meeting = (date) => ({ _id: 'm1', title: 'KK Assembly', date, comments: [], save: jest.fn().mockResolvedValue() })

  test('a member can’t post before the event starts', async () => {
    Meeting.findById = jest.fn().mockResolvedValue(meeting(new Date(Date.now() + 3600e3)))
    const res = makeRes()
    await addComment(makeReq(kab, { text: 'Excited!' }, { id: 'm1' }), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/opens when the event starts/)
  })

  test('once it has started any member can post — even without checking in', async () => {
    const m = meeting(new Date(Date.now() - 600e3))
    m.comments.push = Array.prototype.push
    Meeting.findById = jest.fn()
      .mockResolvedValueOnce(m)
      .mockReturnValueOnce({ populate: jest.fn().mockResolvedValue({ comments: [{ text: 'Great talk' }] }) })
    const res = makeRes()
    await addComment(makeReq(kab, { text: 'Great talk' }, { id: 'm1' }), res)
    expect(res._status).toBe(201)
    expect(m.comments[0]).toEqual(expect.objectContaining({ user: 'k1', text: 'Great talk' }))
  })

  test('feedback must be text', async () => {
    const res = makeRes()
    await addComment(makeReq(kab, { text: { $gt: '' } }, { id: 'm1' }), res)
    expect(res._status).toBe(400)
  })
})

describe('role rules', () => {
  test('Rewards & Points are run by the Chairperson, Secretary and SK Members — the Treasurer only views members’ points (SRS M6 b)', () => {
    const fs = require('fs')
    const { PERMISSIONS } = require('../config/permissions')
    const officialKeys = new Set()
    for (const file of ['routes/pointsRoutes.js', 'routes/rewardRoutes.js', 'routes/gamificationRoutes.js']) {
      const src = fs.readFileSync(require.resolve(`../${file}`), 'utf8')
      for (const [, key] of src.matchAll(/can\('([a-z_.]+)'\)/g)) if (!PERMISSIONS[key].includes('kabataan')) officialKeys.add(key)
    }
    expect([...officialKeys].sort()).toEqual(['points.award', 'points.view', 'rewards.manage'])
    // "SK Officials monitor participation records and points": every official may view them
    expect([...PERMISSIONS['points.view']].sort()).toEqual(['admin', 'sk_chairperson', 'sk_kagawad', 'sk_secretary', 'sk_treasurer'])
    officialKeys.delete('points.view')
    for (const key of officialKeys) {
      expect(PERMISSIONS[key]).toEqual(expect.arrayContaining(['sk_chairperson', 'sk_secretary', 'sk_kagawad']))
      expect(PERMISSIONS[key]).not.toContain('sk_treasurer')
    }
  })

  test('events are run by the Chairperson, Secretary and SK Members; attendance is kept by the Secretary and Chairperson, or an SK Member they assign to the event', () => {
    const src = require('fs').readFileSync(require.resolve('../routes/meetingRoutes.js'), 'utf8')
    const { PERMISSIONS } = require('../config/permissions')
    expect([...PERMISSIONS['events.manage']].sort()).toEqual(['admin', 'sk_chairperson', 'sk_kagawad', 'sk_secretary'])
    expect([...PERMISSIONS['attendance.manage']].sort()).toEqual(['admin', 'sk_chairperson', 'sk_secretary'])
    // the participation history is viewed by every official (SRS M6 a); everything else leaves the Treasurer out
    for (const [, key] of src.matchAll(/can\('([a-z_.]+)'\)/g)) if (key !== 'attendance.view') expect(PERMISSIONS[key]).not.toContain('sk_treasurer')
    expect([...PERMISSIONS['attendance.view']].sort()).toEqual(['admin', 'sk_chairperson', 'sk_kagawad', 'sk_secretary', 'sk_treasurer'])
    for (const route of ['attendance-summary', 'participation/:userId']) {
      const line = src.split('\n').find((l) => l.includes(`/${route}'`))
      expect(line).toContain("can('attendance.view')")
    }
    // choosing who takes it: the Secretary and the Chairperson only
    expect(src.split('\n').find((l) => l.includes("/attendance-takers'"))).toContain("can('attendance.manage')")
    // one event's attendance: they, or an SK Member assigned to that event (team, 2026-12-01)
    for (const route of ['mark-present', 'mark-present-many', 'attendance-sheet']) {
      const line = src.split('\n').find((l) => l.includes(`/${route}'`))
      expect(line).toContain('ctrl.keepsAttendance')
    }
  })
})
