// Test: one permission map (config/permissions.js, audit F-15). Each role gets exactly the actions
// the map gives it, and every route file asks the map instead of listing roles (Phase 1: money,
// budget, reports; Phase 2: everything else, plus the technical administrator `system_admin`).
require('./setup')
const fs = require('fs')
const authorize = require('../middleware/authorize')
const { authorize: legacyAuthorize } = require('../middleware/roleMiddleware')
const { PERMISSIONS, allows } = require('../config/permissions')

const ROLES = ['admin', 'sk_chairperson', 'sk_secretary', 'sk_treasurer', 'sk_kagawad', 'kabataan', 'system_admin']
const HEAD = ['admin', 'sk_chairperson']
const OFFICIALS = [...HEAD, 'sk_secretary', 'sk_treasurer', 'sk_kagawad']
const SEC_KAG = [...HEAD, 'sk_secretary', 'sk_kagawad']
// The expected matrix, written out so a change to the map has to change this test too
const EXPECT = {
  'finance.view':           ['admin', 'sk_chairperson', 'sk_secretary', 'sk_treasurer', 'sk_kagawad'],
  'finance.record_receipt': ['admin', 'sk_chairperson', 'sk_treasurer'], // Phase 5: the Treasurer keeps the fund records
  'finance.verify_receipt': ['admin', 'sk_chairperson', 'sk_treasurer'], // the other person verifies
  'finance.edit_receipt':   ['admin', 'sk_chairperson'],
  'finance.record_expense': ['admin', 'sk_chairperson', 'sk_treasurer'],
  'finance.approve':        ['admin', 'sk_chairperson', 'sk_treasurer'], // the Treasurer: the Chairperson's expenses only (controller)
  'finance.reconcile':      ['admin', 'sk_chairperson'],
  'finance.disburse':       ['admin', 'sk_chairperson', 'sk_treasurer'], // payments (Disbursement Vouchers), F-06
  'donations.view':         ['admin', 'sk_chairperson', 'sk_secretary', 'sk_treasurer', 'sk_kagawad'],
  'donations.record':       ['admin', 'sk_chairperson', 'sk_treasurer'],
  'donations.accept':       ['admin', 'sk_chairperson'],
  'finance.void':           ['admin', 'sk_chairperson'],
  'finance.charge':         ['admin', 'sk_chairperson'],
  'budget.view':            ['admin', 'sk_chairperson', 'sk_secretary', 'sk_treasurer', 'sk_kagawad'],
  'budget.prepare':         ['admin', 'sk_chairperson', 'sk_treasurer'],
  'budget.approve':         ['admin', 'sk_chairperson'],
  'budget.reopen':          ['admin', 'sk_chairperson'],
  'budget.adjust_request':  ['admin', 'sk_chairperson', 'sk_treasurer'],
  'budget.certify_funds':   ['sk_treasurer'],
  'budget.adjust_submit':   ['admin', 'sk_chairperson', 'sk_secretary'],
  'budget.adjust_decide':   ['admin', 'sk_chairperson'],
  'transparency.view':      [...OFFICIALS, 'kabataan'], // not the technical administrator
  'transparency.publish':   ['admin', 'sk_chairperson'],
  'transparency.prepare':   ['admin', 'sk_chairperson', 'sk_treasurer', 'sk_secretary'],
  'reports.view':           ['admin', 'sk_chairperson', 'sk_secretary', 'sk_treasurer', 'sk_kagawad'],
  'reports.prepare':        ['admin', 'sk_chairperson', 'sk_secretary', 'sk_treasurer'],
  'reports.reopen':         ['admin', 'sk_chairperson'],
  'reports.archive':        ['admin', 'sk_chairperson'],
  'reports.assign':         ['admin', 'sk_chairperson'],
  'reports.complete':       ['admin', 'sk_chairperson', 'sk_secretary', 'sk_treasurer', 'sk_kagawad'],
  // Phase 2: accounts and terms (the technical administrator only here)
  'users.view':             [...HEAD, 'system_admin'],
  'accounts.manage':        [...HEAD, 'system_admin'],
  'terms.manage':           [...HEAD, 'system_admin'],
  'audit.view':             [...HEAD, 'system_admin'],
  'officials.appoint':      HEAD,
  'residency.verify':       HEAD,
  'committees.manage':      HEAD,
  'settings.manage':        HEAD,
  'ppa.view':               OFFICIALS,
  'ppa.manage':             HEAD,
  'ppa.contribute':         OFFICIALS,
  'ppa.photos':             OFFICIALS,
  'ppa.attendance':         OFFICIALS,
  'uploads.official':       OFFICIALS,
  'events.manage':          SEC_KAG,
  'attendance.manage':      [...HEAD, 'sk_secretary'],
  'minutes.manage':         [...HEAD, 'sk_secretary'],
  'announcements.post':     SEC_KAG,
  'announcements.pin':      [...HEAD, 'sk_secretary'],
  'registrations.view':     SEC_KAG,
  'registrations.join':     ['kabataan'],
  'points.award':           SEC_KAG,
  'rewards.manage':         SEC_KAG,
  'rewards.redeem':         ['kabataan'],
  'avatar.use':             ['kabataan'],
  'suggestions.view':       OFFICIALS,
  'suggestions.review':     HEAD,
  'questions.ask':          ['kabataan'],
  'questions.view':         [...OFFICIALS, 'kabataan'],
  'questions.answer':       [...HEAD, 'sk_treasurer'],
  'archive.view':           OFFICIALS,
  'archive.year_end':       HEAD,
}

const run = (mw, role) => {
  let status = 200
  const res = { status: (c) => { status = c; return { json: () => {} } } }
  let passed = false
  mw({ user: { role } }, res, () => { passed = true })
  return passed ? 200 : status
}

test('the map has exactly the expected permissions', () => {
  expect(Object.keys(PERMISSIONS).sort()).toEqual(Object.keys(EXPECT).sort())
})

test.each(Object.keys(EXPECT))('%s: allowed roles pass, every other role gets 403', (key) => {
  const mw = authorize.can(key)
  for (const role of ROLES) {
    const want = EXPECT[key].includes(role) ? 200 : 403
    expect([role, run(mw, role)]).toEqual([role, want])
    expect([role, allows({ role }, key)]).toEqual([role, want === 200])
  }
})

test('an unknown permission is caught when the server starts', () => {
  expect(() => authorize.can('finance.everything')).toThrow(/Unknown permission/)
})

test('the two role checkers are one implementation (admin counts as the Chairperson in both)', () => {
  expect(legacyAuthorize).toBe(authorize)
  expect(run(legacyAuthorize('sk_chairperson'), 'admin')).toBe(200)
})

test('finance and budget routes ask the permission map, not role lists', () => {
  for (const file of ['routes/financeRoutes.js', 'routes/budgetRoutes.js']) {
    const src = fs.readFileSync(require.resolve(`../${file}`), 'utf8')
    const routes = src.split('\n').filter((l) => /^router\.(get|post|put|patch|delete)\(/.test(l))
    expect(routes.length).toBeGreaterThan(5)
    for (const line of routes) {
      expect(line).toMatch(/can\('[a-z_.]+'\)/)
      const key = line.match(/can\('([a-z_.]+)'\)/)[1]
      expect(PERMISSIONS[key]).toBeDefined()
    }
  }
})

test('no route file lists roles itself; every permission it asks for exists', () => {
  const dir = require('path').join(__dirname, '..', 'routes')
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js'))
  expect(files.length).toBeGreaterThan(15)
  for (const f of files) {
    const src = fs.readFileSync(require('path').join(dir, f), 'utf8')
    expect([f, /authorize\(/.test(src)]).toEqual([f, false])
    for (const [, key] of src.matchAll(/can\('([a-z_.]+)'\)/g)) expect([f, key, Boolean(PERMISSIONS[key])]).toEqual([f, key, true])
  }
})

test('the technical administrator has no money, residency, points or SK-work permission', () => {
  const allowed = Object.keys(PERMISSIONS).filter((k) => allows({ role: 'system_admin' }, k)).sort()
  expect(allowed).toEqual(['accounts.manage', 'audit.view', 'terms.manage', 'users.view'])
})

test('the unused permission list is gone from the User model', () => {
  expect(fs.readFileSync(require.resolve('../models/User.js'), 'utf8')).not.toMatch(/ROLE_PERMISSIONS/)
})
