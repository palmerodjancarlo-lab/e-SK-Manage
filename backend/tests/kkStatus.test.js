// Test: KK membership status (audit F-23, Phase 2). Over 30 a member is a former KK member: the
// account and earlier points stay and can still be spent, but no new points are earned. SK officials
// are never affected by age.
require('./setup')
const { kkStatus, isFormerKK, pointsEligibility, KK_MAX_AGE } = require('../config/pointsPolicy')

const born = (yearsAgo, extraDays = 0) => { const d = new Date(); d.setFullYear(d.getFullYear() - yearsAgo); d.setDate(d.getDate() - extraDays); return d }
const kk = (o = {}) => ({ role: 'kabataan', isActive: true, idVerified: true, birthDate: born(20), ...o })

test('the KK age limit is 30', () => {
  expect(KK_MAX_AGE).toBe(30)
})

test('status: active, pending, inactive, former, official', () => {
  expect(kkStatus(kk())).toBe('active')
  expect(kkStatus(kk({ idVerified: false }))).toBe('pending')
  expect(kkStatus(kk({ isActive: false }))).toBe('inactive')
  expect(kkStatus(kk({ birthDate: born(31) }))).toBe('former')
  expect(kkStatus({ role: 'sk_treasurer', birthDate: born(45) })).toBe('official')
  expect(kkStatus(null)).toBe('unknown')
})

test('30 is still a member; the day after turning 31 is not', () => {
  expect(isFormerKK(kk({ birthDate: born(30, 364) }))).toBe(false)
  expect(isFormerKK(kk({ birthDate: born(31) }))).toBe(true)
  expect(isFormerKK(kk({ birthDate: null }))).toBe(false) // unknown age is never treated as former
})

test('a former KK member earns no new points but can still spend earlier ones', () => {
  const former = kk({ birthDate: born(32) })
  expect(pointsEligibility(former, { earning: true })).toMatchObject({ eligible: false })
  expect(pointsEligibility(former, { earning: true }).reason).toMatch(/Earlier points stay/)
  expect(pointsEligibility(former).eligible).toBe(true)
  expect(pointsEligibility(kk(), { earning: true }).eligible).toBe(true)
})

test('earning check-ins and awards ask with { earning: true }', () => {
  const fs = require('fs')
  for (const f of ['meetingController', 'programController', 'pointsController']) {
    const src = fs.readFileSync(require.resolve(`../controllers/${f}.js`), 'utf8')
    const calls = src.match(/pointsEligibility\([^)]*\)/g) || []
    expect([f, calls.length > 0]).toEqual([f, true])
    for (const c of calls) expect([f, c]).toEqual([f, expect.stringMatching(/earning: true/)])
  }
})
