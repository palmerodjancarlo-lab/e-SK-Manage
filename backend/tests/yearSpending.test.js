// Test: money isn't moved between programs during the year (SK Chairperson, 2026-11-29). A PPA cancelled
// after it was approved keeps its whole appropriation (its unused money becomes savings at year end);
// one cancelled while still Proposed gives it back, except anything spent from it.
require('./setup')
jest.mock('../models/Program')
jest.mock('../models/Expense')
const Program = require('../models/Program')
const Expense = require('../models/Expense')
const { appropriatedFor, keptOf, notChargedIn } = require('../utils/budgetLedger')

const A = '64f3000000000000000000a1', C = '64f3000000000000000000c1', P = '64f3000000000000000000e1'
const chain = (v) => ({ select() { return this }, lean: async () => v })

test('a program cancelled after approval keeps its budget for the year; one cancelled while Proposed does not', async () => {
  Program.find = jest.fn(() => chain([
    { _id: A, status: 'ongoing', budget: { mooe: 20000 } },
    { _id: C, status: 'cancelled', budget: { mooe: 50000 }, statusHistory: [{ to: 'proposed' }, { to: 'ongoing' }, { to: 'cancelled' }] },
    { _id: P, status: 'cancelled', budget: { mooe: 9000 }, statusHistory: [{ to: 'proposed' }, { to: 'cancelled' }] },
  ]))
  Expense.aggregate = jest.fn().mockResolvedValue([])
  expect(await appropriatedFor(2026)).toMatchObject({ mooe: 70000, total: 70000 })
})

test('what a cancelled program keeps', () => {
  const never = { status: 'cancelled', budget: { mooe: 5000 }, statusHistory: [{ to: 'proposed' }, { to: 'cancelled' }] }
  expect(keptOf(never, undefined)).toEqual({ ps: 0, mooe: 0, co: 0, total: 0 })
  expect(keptOf(never, { ps: 0, mooe: 0, co: 0, unclassified: 900, total: 900 }).total).toBe(900)
  expect(keptOf({ status: 'cancelled', budget: { mooe: 5000 }, statusHistory: [{ to: 'ongoing' }, { to: 'cancelled' }] }, undefined).total).toBe(5000)
  expect(keptOf({ status: 'cancelled', budget: { mooe: 5000 } }, undefined).total).toBe(5000) // older record, no history: kept
})

test('uncharged spending belongs to the year it was approved in', () => {
  const q = notChargedIn(2026)
  expect(q.program).toBeNull()
  expect(q.$or[0].approvedAt.$gte.toISOString()).toBe('2025-12-31T16:00:00.000Z')
})
