// Test: events and PPAs for particular sitios and/or male or female members only (the ISO
// evaluators) — decided from each member's registration, enforced on RSVP, QR check-in and
// marking present, and hidden from members it isn't for. SK officials are never limited.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Meeting')
jest.mock('../models/User')
jest.mock('../models/AuditLog')
jest.mock('../models/Points')
const Meeting = require('../models/Meeting')
const User = require('../models/User')
const AuditLog = require('../models/AuditLog')
const { fitsAudience, audienceFilter, readAudience, audienceLabel } = require('../utils/audience')
const meetings = require('../controllers/meetingController')

const ID = '64b0000000000000000000e1'
const girlIlaya = { _id: ID, firstName: 'Ana', lastName: 'Cruz', role: 'kabataan', purok: 'Ilaya', sex: 'Female', idVerified: true, isActive: true }
const boyIbaba = { _id: '64b0000000000000000000e2', firstName: 'Ben', lastName: 'Reyes', role: 'kabataan', purok: 'Ibaba', sex: 'Male', idVerified: true, isActive: true }
const secretary = { _id: 's1', firstName: 'Sec', lastName: 'Retary', role: 'sk_secretary', isActive: true }
const makeReq = (body, user, params = {}) => httpMocks.createRequest({ body, user, params, headers: {} })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }

beforeEach(() => { jest.clearAllMocks(); AuditLog.create = jest.fn().mockResolvedValue({}) })

describe('who an event or PPA is for', () => {
  const forGirlsOfIlaya = { sitios: ['Ilaya'], openToSex: 'Female' }
  test('a member fits only if both the sitio and the sex match', () => {
    expect(fitsAudience(forGirlsOfIlaya, girlIlaya).ok).toBe(true)
    expect(fitsAudience(forGirlsOfIlaya, boyIbaba)).toMatchObject({ ok: false, reason: 'This is for members of Sitio Ilaya only.' })
    expect(fitsAudience({ openToSex: 'Female' }, boyIbaba)).toMatchObject({ ok: false, reason: 'This is for female members only.' })
    expect(fitsAudience({}, boyIbaba).ok).toBe(true)
  })
  test('SK officials are never limited', () => {
    expect(fitsAudience(forGirlsOfIlaya, secretary).ok).toBe(true)
    expect(audienceFilter(secretary)).toEqual({})
  })
  test('the member filter keeps whole-barangay events and the ones for their sitio and sex', () => {
    const f = JSON.stringify(audienceFilter(boyIbaba))
    expect(f).toContain('"sitios":"Ibaba"')
    expect(f).toContain('"openToSex":"Male"')
    expect(f).not.toContain('"openToSex":"Female"')
  })
  test('only Tawiran’s sitios and Male / Female are accepted from a form', () => {
    expect(readAudience({ sitios: ['Ilaya', 'Nowhere', 'Ilaya'], openToSex: 'Other' })).toEqual({ sitios: ['Ilaya'], openToSex: 'all' })
    expect(audienceLabel({ sitios: ['Ilaya'], openToSex: 'Female' })).toBe('For Ilaya · Female only')
  })
})

describe('enforced on attendance and RSVP', () => {
  const event = (over = {}) => ({ _id: 'm1', title: 'Girls’ volleyball clinic', date: new Date(), sitios: ['Ilaya'], openToSex: 'Female', checkedIn: [], rsvp: [], criterion: 'sk_program', save: jest.fn(), ...over })

  test('marking a member present who isn’t in the audience is refused', async () => {
    Meeting.findById = jest.fn().mockResolvedValue(event())
    User.findById = jest.fn().mockResolvedValue(boyIbaba)
    Meeting.findOneAndUpdate = jest.fn()
    const res = makeRes()
    await meetings.markPresent(makeReq({ userId: boyIbaba._id }, secretary, { id: 'm1' }), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toBe('This is for members of Sitio Ilaya only.')
    expect(Meeting.findOneAndUpdate).not.toHaveBeenCalled()
  })

  test('QR check-in by a member it isn’t for is refused', async () => {
    Meeting.findOne = jest.fn().mockResolvedValue(event({ qrActive: true, qrToken: 'tok' }))
    User.findById = jest.fn().mockResolvedValue(boyIbaba)
    Meeting.findOneAndUpdate = jest.fn()
    const res = makeRes()
    await meetings.checkIn(makeReq({ qrToken: 'tok' }, boyIbaba), res)
    expect([400, 403]).toContain(res._status)
    expect(res._json.message).toMatch(/Sitio Ilaya/)
    expect(Meeting.findOneAndUpdate).not.toHaveBeenCalled()
  })

  test('RSVP by a member it isn’t for is refused', async () => {
    const e = event()
    Meeting.findById = jest.fn().mockResolvedValue(e)
    const res = makeRes()
    await meetings.rsvpMeeting(makeReq({ status: 'going' }, boyIbaba, { id: 'm1' }), res)
    expect(res._status).toBe(403)
    expect(e.save).not.toHaveBeenCalled()
  })
})
