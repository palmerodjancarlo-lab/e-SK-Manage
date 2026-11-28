// Test: the money check behind every budget adjustment step (Phase 6, audit F-13). A source program
// gives only what is not yet committed: its appropriation − approved expenses (obligations, paid or
// not) − other open requests taking from it. The year after the change must stay within the funds
// available and the 25% / 15% limits.
require('./setup')
jest.mock('../models/Program')
jest.mock('../models/Expense')
jest.mock('../models/AnnualBudget')
jest.mock('../models/Setting')
jest.mock('../models/BudgetAdjustment')
const Program = require('../models/Program')
const Expense = require('../models/Expense')
const AnnualBudget = require('../models/AnnualBudget')
const Setting = require('../models/Setting')
const BudgetAdjustment = require('../models/BudgetAdjustment')
const { checkAdjustment } = require('../utils/budgetLedger')

const A = '64f000000000000000000a01', B = '64f000000000000000000b01', T = '64f000000000000000000c01'
const q = (v) => ({ select() { return this }, lean: async () => v })
const programs = [
  { _id: A, title: 'Venue rental', fiscalYear: 2026, status: 'ongoing', budget: { mooe: 20000 } },
  { _id: B, title: 'Liga finals', fiscalYear: 2026, status: 'ongoing', budget: { mooe: 10000 } },
  { _id: T, title: 'Leadership training', fiscalYear: 2026, status: 'ongoing', trainingFund: true, budget: { mooe: 70000 } },
]
const line = (amount, over = {}) => ({ fromProgram: A, fromClass: 'mooe', toProgram: B, toClass: 'mooe', amount, ...over })
let approved, pending, open

beforeEach(() => {
  jest.clearAllMocks()
  approved = [{ _id: { program: A, cls: 'mooe' }, total: 12000 }] // ₱12,000 of the venue's ₱20,000 is committed
  pending = []
  open = []
  // Program.find: by ids (the lines) or by year (appropriations)
  Program.find = jest.fn((f) => q(f._id ? programs.filter((p) => f._id.$in.map(String).includes(String(p._id))) : programs))
  Expense.aggregate = jest.fn(async (pipeline) => (JSON.stringify(pipeline).includes('"pending"') ? pending : approved))
  BudgetAdjustment.find = jest.fn(() => q(open))
  AnnualBudget.findOne = jest.fn(() => q({ fiscalYear: 2026, beginningBalance: 100000, tenPercentShare: 419284.5, otherReceipts: 0, supplements: [] }))
  Setting.findOne = jest.fn(() => q(null))
})

test('a source gives only what is not yet committed by approved expenses', async () => {
  expect((await checkAdjustment({ fiscalYear: 2026, type: 'realignment', lines: [line(8000)] })).errors).toEqual([])
  const r = await checkAdjustment({ fiscalYear: 2026, type: 'realignment', lines: [line(9000)] })
  expect(r.errors[0]).toMatch(/only ₱8,000\.00 is not yet committed \(appropriation ₱20,000\.00, approved expenses ₱12,000\.00\); this takes ₱9,000\.00/)
  expect(r.sources[0]).toMatchObject({ appropriation: 20000, obligated: 12000, free: 8000 })
})

test('other open requests on the same source are counted, so the same money is not promised twice', async () => {
  open = [{ lines: [line(5000)] }]
  const r = await checkAdjustment({ fiscalYear: 2026, type: 'realignment', lines: [line(4000)] })
  expect(r.errors[0]).toMatch(/only ₱3,000\.00 .* other open requests ₱5,000\.00/)
})

test('expenses still waiting for approval on the source give a warning, not a refusal', async () => {
  pending = [{ _id: { program: A, cls: 'mooe' }, total: 2000 }]
  const r = await checkAdjustment({ fiscalYear: 2026, type: 'realignment', lines: [line(7000)] })
  expect(r.errors).toEqual([])
  expect(r.warnings[0]).toMatch(/₱2,000\.00 of expenses waiting for approval/)
})

test('moving money into a training program respects the 15% limit', async () => {
  // base 519,284.50 → 15% = 77,892.68; training already 70,000
  const r = await checkAdjustment({ fiscalYear: 2026, type: 'realignment', lines: [line(8000, { toProgram: T })] })
  expect(r.errors[0]).toMatch(/training fund would total ₱78,000\.00, over 15%/)
})

test('a supplemental budget may go beyond the funds available only by its own amount', async () => {
  const sup = (amount) => [{ toProgram: B, toClass: 'mooe', amount }]
  // appropriated 100,000 of 519,284.50
  expect((await checkAdjustment({ fiscalYear: 2026, type: 'supplemental', lines: sup(500000), extra: 0 })).errors[0]).toMatch(/more than the ₱519,284\.50 available/)
  expect((await checkAdjustment({ fiscalYear: 2026, type: 'supplemental', lines: sup(500000), extra: 500000 })).errors.filter((e) => /available/.test(e))).toEqual([])
})

test('a program of another year, or moving money to the same place, is refused', async () => {
  programs[1].fiscalYear = 2027
  try {
    expect((await checkAdjustment({ fiscalYear: 2026, type: 'realignment', lines: [line(1000)] })).errors[0]).toMatch(/not a FY 2026 program/)
  } finally { programs[1].fiscalYear = 2026 }
  expect((await checkAdjustment({ fiscalYear: 2026, type: 'realignment', lines: [line(1000, { toProgram: A })] })).errors[0]).toMatch(/to the same place/)
})
