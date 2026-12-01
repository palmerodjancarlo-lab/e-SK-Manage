// A PPA's reference code when the SK leaves it blank (the pre-defense panel: "system generated").
jest.mock('../models/Program')
const Program = require('../models/Program')
const { nextReferenceCode } = require('../utils/referenceCode')

const taken = (codes) => {
  const q = { setOptions: () => q, select: () => q, lean: async () => codes.map((referenceCode) => ({ referenceCode })) }
  Program.find.mockReturnValue(q)
}

test('the first program of a year gets 001', async () => {
  taken([])
  expect(await nextReferenceCode(2026)).toBe('2026-001')
})

test('the next number follows the highest one used that year, archived ones included', async () => {
  taken(['2026-001', '2026-007', '2026-003'])
  expect(await nextReferenceCode('2026')).toBe('2026-008')
  expect(Program.find.mock.calls.at(-1)[0].referenceCode.test('2026-012')).toBe(true)
  expect(Program.find.mock.calls.at(-1)[0].referenceCode.test('5-02-03-990')).toBe(false) // codes the SK typed are not counted
})

test('no fiscal year: this year', async () => {
  taken([])
  expect(await nextReferenceCode(undefined)).toBe(`${new Date().getFullYear()}-001`)
})
