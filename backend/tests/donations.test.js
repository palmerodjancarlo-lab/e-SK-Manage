// Test: donations to the SK, cash or in kind (Phase 5 step C, audit F-07). Recorded by the Treasurer
// or Chairperson; accepted or declined by the Chairperson with a reference; an accepted cash donation
// becomes a fund received that still needs the other person's verification; nothing is deleted.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Donation')
jest.mock('../models/Fund')
jest.mock('../models/Program')
jest.mock('../models/AuditLog')
jest.mock('../models/User')
const Donation = require('../models/Donation')
const Fund = require('../models/Fund')
const Program = require('../models/Program')
const AuditLog = require('../models/AuditLog')
const User = require('../models/User')
const ctrl = require('../controllers/donationController')

const CHAIR = { _id: '64b0000000000000000000c1', role: 'sk_chairperson', firstName: 'Ana', lastName: 'Cruz' }
const TREAS = { _id: '64b0000000000000000000c2', role: 'sk_treasurer', firstName: 'Ben', lastName: 'Lopez' }
const PROG = '64b0000000000000000000a1'
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const run = async (fn, user, body = {}, params = { id: 'd1' }) => { const res = makeRes(); await fn(httpMocks.createRequest({ user, body, params }), res); return res }
const proof = 'https://res.cloudinary.com/demo/deed.jpg'
const cashBody = { kind: 'cash', donor: { name: 'Marinduque Rural Bank', type: 'business', contact: '0917 000 0000' }, amount: 15000, dateReceived: '2026-04-02', proof, program: PROG, restriction: 'Prizes for the Liga only' }
const offered = (over = {}) => ({ _id: 'd1', kind: 'cash', status: 'offered', donor: { name: 'Marinduque Rural Bank' }, showDonorName: false, amount: 15000, dateReceived: new Date('2026-04-02'), proof, program: PROG, restriction: 'Prizes for the Liga only', recordedBy: TREAS._id, statusHistory: [], save: jest.fn().mockResolvedValue(), ...over })

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  Donation.create = jest.fn(async (d) => ({ _id: 'd1', ...d }))
  Program.exists = jest.fn().mockResolvedValue({ _id: PROG })
  Fund.create = jest.fn(async (d) => ({ _id: 'f1', ...d }))
  User.exists = jest.fn().mockResolvedValue({ _id: TREAS._id })
  User.findById = jest.fn(() => ({ select: () => ({ lean: async () => ({ role: 'sk_treasurer' }) }) }))
})

describe('recording', () => {
  test('a cash donation needs the amount and its proof; it starts as offered', async () => {
    expect((await run(ctrl.recordDonation, TREAS, { ...cashBody, amount: 0 }))._json.message).toMatch(/amount/)
    expect((await run(ctrl.recordDonation, TREAS, { ...cashBody, proof: '' }))._json.message).toMatch(/proof/)
    const res = await run(ctrl.recordDonation, TREAS, cashBody)
    expect(res._status).toBe(201)
    expect(Donation.create.mock.calls[0][0]).toMatchObject({ kind: 'cash', amount: 15000, recordedBy: TREAS._id, showDonorName: false })
    expect(Fund.create).not.toHaveBeenCalled() // not money received until it is accepted
  })

  test('an in-kind donation is described, with its estimated value', async () => {
    expect((await run(ctrl.recordDonation, TREAS, { kind: 'in_kind', donor: { name: 'A parent' }, dateReceived: '2026-04-03', proof }))._json.message).toMatch(/Describe what was given/)
    const res = await run(ctrl.recordDonation, TREAS, { kind: 'in_kind', donor: { name: 'A parent' }, description: 'Basketballs', quantity: 10, unit: 'pcs', estimatedValue: 8000.005, dateReceived: '2026-04-03', proof })
    expect(res._status).toBe(201)
    expect(Donation.create.mock.calls[0][0]).toMatchObject({ kind: 'in_kind', description: 'Basketballs', quantity: 10, estimatedValue: 8000.01, amount: 0 })
  })
})

describe('accepting or declining (the Chairperson)', () => {
  test('accepting needs a reference; an accepted cash donation becomes a fund the Chairperson must verify', async () => {
    const d = offered()
    Donation.findById = jest.fn().mockResolvedValue(d)
    expect((await run(ctrl.acceptDonation, CHAIR, { reference: '' }))._status).toBe(400)
    const res = await run(ctrl.acceptDonation, CHAIR, { reference: 'SK Resolution No. 12, s. 2026' })
    expect(res._status).toBeUndefined()
    expect(d.status).toBe('accepted')
    const fund = Fund.create.mock.calls[0][0]
    expect(fund).toMatchObject({ sourceType: 'donation', amount: 15000, program: PROG, purpose: 'Prizes for the Liga only', recordedBy: TREAS._id, needsVerification: true })
    expect(fund.source).toBe('Donation: anonymous donor') // the donor did not agree to be named
    expect(d.fund).toBe('f1')
    expect(AuditLog.create.mock.calls[0][0].action).toBe('ACCEPT_DONATION')
  })

  test('an in-kind donation does not become money received', async () => {
    const d = offered({ kind: 'in_kind', amount: 0, description: 'Sound system', estimatedValue: 25000 })
    Donation.findById = jest.fn().mockResolvedValue(d)
    await run(ctrl.acceptDonation, CHAIR, { reference: 'SK Resolution No. 13, s. 2026' })
    expect(d.status).toBe('accepted')
    expect(Fund.create).not.toHaveBeenCalled()
  })

  test('declining keeps the record with the reason; a decided donation is not decided again', async () => {
    const d = offered()
    Donation.findById = jest.fn().mockResolvedValue(d)
    expect((await run(ctrl.declineDonation, CHAIR, { reason: 'no' }))._status).toBe(400)
    await run(ctrl.declineDonation, CHAIR, { reason: 'The donor asked for advertising in exchange' })
    expect(d.status).toBe('declined')
    expect((await run(ctrl.acceptDonation, CHAIR, { reference: 'SK Resolution No. 14' }))._status).toBe(400)
  })

  test('only the Chairperson accepts or declines; nothing can delete a donation', () => {
    const { PERMISSIONS } = require('../config/permissions')
    expect(PERMISSIONS['donations.accept']).toEqual(['admin', 'sk_chairperson'])
    const src = require('fs').readFileSync(require.resolve('../routes/donationRoutes.js'), 'utf8')
    expect(src).not.toMatch(/router\.delete/)
  })
})

describe('after accepting', () => {
  test('the donor’s acknowledgement is recorded once, with its number and date', async () => {
    const d = offered({ status: 'accepted', acknowledgement: {} })
    Donation.findById = jest.fn().mockResolvedValue(d)
    expect((await run(ctrl.acknowledgeDonation, TREAS, { date: '2026-04-05' }))._status).toBe(400)
    await run(ctrl.acknowledgeDonation, TREAS, { reference: 'AR No. 0041', date: '2026-04-05' })
    expect(d.acknowledgement).toMatchObject({ reference: 'AR No. 0041', by: TREAS._id })
    expect((await run(ctrl.acknowledgeDonation, TREAS, { reference: 'AR No. 0042', date: '2026-04-06' }))._json.message).toMatch(/Already acknowledged/)
  })

  test('an offered donation is not acknowledged yet', async () => {
    Donation.findById = jest.fn().mockResolvedValue(offered())
    expect((await run(ctrl.acknowledgeDonation, TREAS, { reference: 'AR 1', date: '2026-04-05' }))._status).toBe(400)
  })

  test('an in-kind donation keeps who holds it and what it was used for', async () => {
    const d = offered({ kind: 'in_kind', status: 'accepted', custodian: '', usedFor: '' })
    Donation.findById = jest.fn().mockResolvedValue(d)
    await run(ctrl.updateUse, TREAS, { custodian: 'SK Treasurer', usedFor: 'Liga opening and finals' })
    expect(d).toMatchObject({ custodian: 'SK Treasurer', usedFor: 'Liga opening and finals' })
    expect(d.statusHistory.at(-1).detail).toMatch(/Custodian \/ use/)
  })
})
