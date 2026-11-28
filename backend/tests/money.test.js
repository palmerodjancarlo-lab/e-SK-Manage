// Test: budget foundation (Phase 4). Exact peso arithmetic in whole centavos (F-20), the 15%
// mandatory and continuing training cap (F-12), the cap base setting (F-36), and saved totals
// checked against their records (F-21).
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Program')
jest.mock('../models/Project')
jest.mock('../models/Activity')
jest.mock('../models/AnnualBudget')
jest.mock('../models/Setting')
jest.mock('../models/AuditLog')
const money = require('../utils/money')
const Program = require('../models/Program')
const Project = require('../models/Project')
const Activity = require('../models/Activity')
const AnnualBudget = require('../models/AnnualBudget')
const Setting = require('../models/Setting')
const AuditLog = require('../models/AuditLog')
const Expense = require('../models/Expense')
const Fund = require('../models/Fund')
const ledger = require('../utils/budgetLedger')

const q = (v) => ({ select() { return this }, populate() { return this }, sort() { return this }, lean: async () => v, then: (r) => Promise.resolve(v).then(r) })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }

describe('exact peso arithmetic (F-20)', () => {
  test('0.10 + 0.20 is exactly 0.30, and a thousand 1-centavo amounts are exactly ₱10', () => {
    expect(0.1 + 0.2).not.toBe(0.3) // plain JavaScript drifts
    expect(money.add(0.1, 0.2)).toBe(0.3)
    expect(money.sum(Array(1000).fill(0.01))).toBe(10)
    expect(money.sub(419284.5, 104821.13)).toBe(314463.37)
  })

  test('amounts are rounded half up to whole centavos, including 1.005', () => {
    expect(money.toCents(1.005)).toBe(101)
    expect(money.round(10.004)).toBe(10)
    expect(money.round('2,500')).toBe(0) // not a number: never guessed
    expect(money.pct(419284.5, 0.25)).toBe(104821.13)
  })

  test('money fields are saved in whole centavos', () => {
    expect(new Expense({ amount: 10.005 }).amount).toBe(10.01)
    expect(new Expense({ amount: 0.1 + 0.2 }).amount).toBe(0.3)
    expect(new Fund({ amount: 1999.999 }).amount).toBe(2000)
  })

  test('MongoDB money sums are rewritten to whole centavos; counts are left alone', () => {
    const p = money.cents([{ $match: { x: 1 } }, { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }, { $sort: { total: -1 } }])
    expect(p[1].$group.total.$sum.$round[0].$multiply[1]).toBe(100)
    expect(p[1].$group.count).toEqual({ $sum: 1 })
    expect(p[2]).toEqual({ $set: { total: { $divide: ['$total', 100] } } })
    expect(p[3]).toEqual({ $sort: { total: -1 } })
  })

  test('every money sum in the finance, budget and ledger code goes through money.cents', () => {
    const fs = require('fs')
    for (const f of ['controllers/financeController.js', 'controllers/budgetController.js', 'utils/budgetLedger.js', 'utils/reconcile.js']) {
      const src = fs.readFileSync(require.resolve(`../${f}`), 'utf8')
      const raw = src.split('aggregate(').slice(1).filter((part) => part.slice(0, part.indexOf(']') + 400).includes("'$amount'") && !part.startsWith('money.cents('))
      expect([f, raw.length]).toEqual([f, 0])
    }
  })
})

describe('caps (F-12, F-36)', () => {
  // FY 2026: ₱100,000 beginning balance + ₱419,284.50 share
  const FY = { fiscalYear: 2026, beginningBalance: 100000, tenPercentShare: 419284.5, otherReceipts: 0 }
  let rows
  beforeEach(() => {
    jest.clearAllMocks()
    rows = []
    AnnualBudget.findOne = jest.fn(() => q(FY))
    Program.find = jest.fn(() => q(rows))
    Setting.findOne = jest.fn(() => q(null)) // default base: all funds available
  })
  const next = (mooe, extra = {}) => ({ fiscalYear: 2026, status: 'ongoing', budget: { mooe, personnelServices: 0, capitalOutlay: 0 }, ...extra })

  test('training programs together may not exceed 15% of the base', async () => {
    rows = [{ budget: { mooe: 50000 }, trainingFund: true }]
    // base 519,284.50 → 15% = 77,892.68; 50,000 already + 30,000 = 80,000 → refused
    expect(await ledger.checkProgramBudget({ next: next(30000, { trainingFund: true }) })).toMatch(/training fund .* over the 15% limit of ₱77,892\.68/)
    expect(await ledger.checkProgramBudget({ next: next(27892.68, { trainingFund: true }) })).toBeNull()
    // the same amount not marked as training is not counted against 15%
    expect(await ledger.checkProgramBudget({ next: next(30000) })).toBeNull()
  })

  test('with the base set to the 10% share, both caps are stricter', async () => {
    Setting.findOne = jest.fn(() => q({ capBase: 'share' }))
    rows = [{ budget: { mooe: 50000 }, trainingFund: true }]
    // 15% of 419,284.50 = 62,892.68
    expect(await ledger.checkProgramBudget({ next: next(13000, { trainingFund: true }) })).toMatch(/₱62,892\.68 \(15% of the year’s 10% SK share\)/)
    const ps = await ledger.checkProgramBudget({ next: { fiscalYear: 2026, status: 'ongoing', budget: { personnelServices: 110000 } } })
    expect(ps).toMatch(/25% limit of ₱104,821\.13 \(25% of the year’s 10% SK share\)/)
  })

  test('the Annual Budget refuses figures that would put existing training PPAs over 15%', async () => {
    rows = [{ budget: { mooe: 70000 }, trainingFund: true }]
    expect(await ledger.checkAnnualBudget(2026, { beginningBalance: 0, tenPercentShare: 419284.5, otherReceipts: 0 })).toMatch(/training PPAs already appropriate ₱70,000\.00/)
  })

  test('changing the base needs the Chairperson and who confirmed it; it is logged', async () => {
    const { setCapBase } = require('../controllers/budgetController')
    const s = { capBase: 'available', save: jest.fn().mockResolvedValue() }
    Setting.findOne = jest.fn((filter) => (filter ? Promise.resolve(s) : q(null)))
    AnnualBudget.find = jest.fn(() => q([]))
    AuditLog.create = jest.fn().mockResolvedValue({})
    const chair = { _id: 'c1', role: 'sk_chairperson' }
    let res = makeRes()
    await setCapBase(httpMocks.createRequest({ user: chair, body: { capBase: 'share', reason: 'ok' } }), res)
    expect(res._status).toBe(400)
    res = makeRes()
    await setCapBase(httpMocks.createRequest({ user: chair, body: { capBase: 'share', reason: 'Confirmed by the municipal budget officer, 25 Nov 2026' } }), res)
    expect(s.capBase).toBe('share')
    expect(AuditLog.create.mock.calls[0][0]).toMatchObject({ action: 'SET_CAP_BASE' })
    const { PERMISSIONS } = require('../config/permissions')
    expect(PERMISSIONS['budget.approve']).toEqual(['admin', 'sk_chairperson'])
    expect(require('fs').readFileSync(require.resolve('../routes/budgetRoutes.js'), 'utf8')).toMatch(/'\/cap-base',\s+protect, can\('budget\.approve'\)/)
  })
})

describe('saved totals checked against the records (F-21)', () => {
  const { findDrift } = require('../utils/reconcile')
  beforeEach(() => { jest.clearAllMocks() })
  const setData = ({ programs, projects, activities, spent }) => {
    Program.find = jest.fn(() => q(programs))
    Project.find = jest.fn(() => q(projects))
    Activity.find = jest.fn(() => q(activities))
    jest.spyOn(Expense, 'aggregate').mockResolvedValue(spent)
  }

  test('everything matching → nothing to report', async () => {
    setData({
      programs: [{ _id: 'g1', title: 'Liga', budget: { mooe: 20000 }, totalBudget: 20000, totalProjectCost: 7500.5 }],
      projects: [{ _id: 'p1', program: 'g1', title: 'Games', totalActivityCost: 7500.5 }],
      activities: [{ _id: 'a1', project: 'p1', title: 'Finals', actualCost: 7500.5, estimatedCost: 8000 }],
      spent: [{ _id: 'a1', total: 7500.5 }],
    })
    expect(await findDrift()).toEqual([])
  })

  test('a missed update is found at every level, with the saved and the computed figure', async () => {
    setData({
      programs: [{ _id: 'g1', title: 'Liga', budget: { mooe: 20000 }, totalBudget: 18000, totalProjectCost: 7000 }],
      projects: [{ _id: 'p1', program: 'g1', title: 'Games', totalActivityCost: 7000 }],
      activities: [{ _id: 'a1', project: 'p1', title: 'Finals', actualCost: 7000, estimatedCost: 8000 }],
      spent: [{ _id: 'a1', total: 7500.5 }], // an approved expense the activity total missed
    })
    const d = await findDrift()
    expect(d.map((x) => [x.type, x.field, x.saved, x.expected])).toEqual([
      ['activity', 'actualCost', 7000, 7500.5],
      ['project', 'totalActivityCost', 7000, 7500.5],
      ['program', 'totalProjectCost', 7000, 7500.5],
      ['program', 'totalBudget', 18000, 20000],
    ])
  })

  test('an activity without approved expenses keeps a typed cost (not reported)', async () => {
    setData({
      programs: [{ _id: 'g1', title: 'Liga', budget: {}, totalBudget: 0, totalProjectCost: 3000 }],
      projects: [{ _id: 'p1', program: 'g1', title: 'Games', totalActivityCost: 3000 }],
      activities: [{ _id: 'a1', project: 'p1', title: 'Finals', actualCost: 3000, estimatedCost: 5000 }],
      spent: [],
    })
    expect(await findDrift()).toEqual([])
  })

  test('recalculating changes only saved totals, never a fund or an expense, and is logged', () => {
    const src = require('fs').readFileSync(require.resolve('../utils/reconcile.js'), 'utf8')
    const fix = src.slice(src.indexOf('const fixDrift'))
    expect(fix).not.toMatch(/Expense\.|Fund\./)
    const fin = require('fs').readFileSync(require.resolve('../controllers/financeController.js'), 'utf8')
    expect(fin).toMatch(/action: 'RECALCULATE_TOTALS'/)
  })
})
