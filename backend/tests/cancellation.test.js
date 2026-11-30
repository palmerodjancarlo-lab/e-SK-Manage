// What a cancellation does to money (team, 2026-11-30): a cancelled program, project or activity takes
// only receipts dated on or before the day it was cancelled; a program cancelled before it was ever
// approved takes none.
jest.mock('../models/Program')
jest.mock('../models/Project')
jest.mock('../models/Activity')
jest.mock('../models/Expense')
const Program = require('../models/Program')
const Expense = require('../models/Expense')
const Activity = require('../models/Activity')
const { cancelledError, cancelledOn, cancelReasonOf } = require('../utils/cancelledOn')
const { checkExpenseFits } = require('../utils/budgetLedger')

// cancelled at 3 PM on Nov 25, 2026, Philippine time
const AT = new Date('2026-11-25T15:00:00+08:00')
const cancelled = (extra = {}) => ({
  _id: '64b0000000000000000000a1', title: 'Barangay Basketball League', status: 'cancelled',
  statusHistory: [{ from: 'proposed', to: 'ongoing', at: new Date('2026-10-01') }, { from: 'ongoing', to: 'cancelled', at: AT, reason: 'Typhoon damaged the court' }],
  ...extra,
})

describe('the cancellation day decides which receipts are still accepted', () => {
  test('not cancelled: any receipt', () => {
    expect(cancelledError({ title: 'X', status: 'ongoing' }, '2026-12-30')).toBeNull()
  })
  test('a receipt from before, or from the day itself (any hour), is accepted', () => {
    expect(cancelledError(cancelled(), '2026-11-20')).toBeNull()
    expect(cancelledError(cancelled(), '2026-11-25T23:30:00+08:00')).toBeNull()
  })
  test('a receipt dated after the cancellation day is refused, saying when it was cancelled', () => {
    expect(cancelledError(cancelled(), '2026-11-26')).toMatch(/was cancelled on Nov 25, 2026, so only receipts dated on or before that day/)
  })
  test('a receipt with no date is refused', () => {
    expect(cancelledError(cancelled(), undefined)).toMatch(/cancelled on/)
  })
  test('when and why come from the status history; older records fall back to their last change', () => {
    expect(cancelledOn(cancelled())).toEqual(AT)
    expect(cancelReasonOf(cancelled())).toBe('Typhoon damaged the court')
    const old = { title: 'Old', status: 'cancelled', updatedAt: new Date('2026-03-01'), cancelReason: 'No venue' }
    expect(cancelledOn(old)).toEqual(new Date('2026-03-01'))
    expect(cancelReasonOf(old)).toBe('No venue')
  })
})

describe('approving an expense charged to cancelled work', () => {
  const lean = (doc) => jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve(doc) }) }))
  const base = { budgetClass: 'mooe', amount: 500, program: '64b0000000000000000000a1' }
  beforeEach(() => { Expense.aggregate = jest.fn().mockResolvedValue([]) })

  test('a program cancelled after approval: a receipt from before passes the cancellation check', async () => {
    Program.findById = lean(cancelled({ budget: { mooe: 10000 } }))
    expect(await checkExpenseFits({ ...base, dateSpent: '2026-11-24' })).toBeNull()   // and it fits the ₱10,000 left
  })
  test('…and one dated after it is refused', async () => {
    Program.findById = lean(cancelled({ budget: { mooe: 10000 } }))
    expect(await checkExpenseFits({ ...base, dateSpent: '2026-11-27' })).toMatch(/cancelled on Nov 25, 2026/)
  })
  test('a program cancelled while still Proposed never had money to spend', async () => {
    Program.findById = lean({ title: 'Seminar', status: 'cancelled', budget: { mooe: 5000 }, statusHistory: [{ from: '', to: 'proposed', at: new Date() }, { from: 'proposed', to: 'cancelled', at: AT }] })
    expect(await checkExpenseFits({ ...base, dateSpent: '2026-11-20' })).toMatch(/cancelled before it was approved/)
  })
  test('a cancelled activity in an active program: only receipts up to its cancellation day', async () => {
    Program.findById = lean({ title: 'Sports', status: 'ongoing', budget: { mooe: 10000 } })
    Activity.findById = lean(cancelled({ title: 'Semifinals' }))
    expect(await checkExpenseFits({ ...base, activity: 'a1', dateSpent: '2026-11-30' })).toMatch(/“Semifinals” was cancelled on Nov 25, 2026/)
  })
})
