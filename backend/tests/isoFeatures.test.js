// Test: features the ISO evaluators asked for — officials' terms and past councils, events for
// particular sitios, marking several members present at once, appointing a KK member to the SK,
// and archiving a finished year.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/CouncilTerm')
jest.mock('../models/User')
jest.mock('../models/Meeting')
jest.mock('../models/Program')
jest.mock('../models/AuditLog')
const CouncilTerm = require('../models/CouncilTerm')
const User = require('../models/User')
const Meeting = require('../models/Meeting')
const Program = require('../models/Program')
const AuditLog = require('../models/AuditLog')
const council = require('../controllers/councilController')
const meetings = require('../controllers/meetingController')
const { appointOfficial } = require('../controllers/adminController')
const { yearEnd } = require('../controllers/archiveController')

const chair = { _id: 'c1', firstName: 'Head', lastName: 'Chair', role: 'sk_chairperson' }
const makeReq = (body, user = chair, params = {}) => httpMocks.createRequest({ body, user, params, headers: {} })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const ID = '64b0000000000000000000c1'

beforeEach(() => { jest.clearAllMocks(); AuditLog.create = jest.fn().mockResolvedValue({}) })

describe('terms and past councils', () => {
  test('an official’s term years are saved; a backwards term is refused', async () => {
    const u = { _id: ID, firstName: 'Ana', lastName: 'Sec', role: 'sk_secretary', save: jest.fn() }
    User.findOne = jest.fn().mockResolvedValue(u)
    let res = makeRes()
    await council.setOfficialTerm(makeReq({ termStart: 2026, termEnd: 2023 }, chair, { id: ID }), res)
    expect(res._status).toBe(400)
    res = makeRes()
    await council.setOfficialTerm(makeReq({ termStart: 2023, termEnd: 2026 }, chair, { id: ID }), res)
    expect(u.termStart).toBe(2023); expect(u.termEnd).toBe(2026); expect(u.save).toHaveBeenCalled()
  })

  test('the current council is saved to the record, Chairperson first', async () => {
    User.find = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve([
      { firstName: 'Ben', lastName: 'Kag', role: 'sk_kagawad' }, { firstName: 'Head', lastName: 'Chair', role: 'sk_chairperson' },
    ]) }) }))
    CouncilTerm.findOne = jest.fn().mockResolvedValue(null)
    const saved = []
    CouncilTerm.mockImplementation(function (d) { Object.assign(this, d); this.save = jest.fn(() => { saved.push(this); return Promise.resolve(this) }) })
    const res = makeRes()
    await council.saveCurrentCouncil(makeReq({ startYear: 2023, endYear: 2026 }), res)
    expect(res._status).toBe(201)
    expect(saved[0].officials).toEqual([{ name: 'Head Chair', position: 'SK Chairperson' }, { name: 'Ben Kag', position: 'SK Member' }])
  })

  test('a past council needs years and at least one official', async () => {
    const res = makeRes()
    await council.createTerm(makeReq({ startYear: 2018, endYear: 2023, officials: [] }), res)
    expect(res._status).toBe(400)
  })
})

describe('events for particular sitios', () => {
  test('a member sees whole-barangay events and their own sitio’s', async () => {
    const chain = { populate: () => chain, sort: () => Promise.resolve([]) }
    Meeting.find = jest.fn(() => chain)
    const res = makeRes()
    await meetings.getMeetings(makeReq({}, { _id: 'k1', role: 'kabataan', purok: 'Ilaya' }), res)
    const q = Meeting.find.mock.calls[0][0]
    expect(JSON.stringify(q)).toContain('"sitios":"Ilaya"')
    expect(JSON.stringify(q)).toContain('$size')
  })

  test('only Tawiran’s sitios are kept on an event', async () => {
    Meeting.create = jest.fn().mockImplementation(async (d) => ({ _id: 'm1', ...d }))
    const res = makeRes()
    await meetings.createMeeting(makeReq({ title: 'Sitio clean-up', type: 'Event', date: new Date(Date.now() + 864e5).toISOString(), sitios: ['Ilaya', 'Somewhere', 'Ilaya'] }), res)
    expect(Meeting.create).toHaveBeenCalledWith(expect.objectContaining({ sitios: ['Ilaya'] }))
  })
})

test('several members are marked present at once', async () => {
  Meeting.findById = jest.fn().mockResolvedValue({ _id: 'm1', title: 'Clean-up', date: new Date(), checkedIn: [] })
  User.find = jest.fn().mockResolvedValue([])
  let res = makeRes()
  await meetings.markPresentMany(makeReq({ userIds: [] }, chair, { id: 'm1' }), res)
  expect(res._status).toBe(400)
  res = makeRes()
  await meetings.markPresentMany(makeReq({ userIds: [ID, 'bad', { $ne: 1 }] }, chair, { id: 'm1' }), res)
  expect(User.find).toHaveBeenCalledWith({ _id: { $in: [ID] } })
})

describe('appointing a KK member to the SK', () => {
  test('a verified member becomes an SK Member', async () => {
    const u = { _id: ID, firstName: 'Juan', lastName: 'Santos', role: 'kabataan', idVerified: true, save: jest.fn() }
    User.findById = jest.fn().mockResolvedValue(u)
    User.exists = jest.fn().mockResolvedValue(null)
    const res = makeRes()
    await appointOfficial(makeReq({ role: 'sk_kagawad' }, chair, { id: ID }), res)
    expect(u.role).toBe('sk_kagawad'); expect(u.save).toHaveBeenCalled()
  })
  test('not as Chairperson, and not a second Treasurer', async () => {
    const u = { _id: ID, role: 'kabataan', idVerified: true, save: jest.fn() }
    User.findById = jest.fn().mockResolvedValue(u)
    let res = makeRes()
    await appointOfficial(makeReq({ role: 'sk_chairperson' }, chair, { id: ID }), res)
    expect(res._status).toBe(400)
    User.exists = jest.fn().mockResolvedValue({ _id: 'other' })
    res = makeRes()
    await appointOfficial(makeReq({ role: 'sk_treasurer' }, chair, { id: ID }), res)
    expect(res._status).toBe(400)
    expect(u.save).not.toHaveBeenCalled()
  })
})

test('year-end archive moves past events and finished PPAs, never the current year', async () => {
  Meeting.updateMany = jest.fn().mockResolvedValue({ modifiedCount: 6 })
  Program.updateMany = jest.fn().mockResolvedValue({ modifiedCount: 8 })
  let res = makeRes()
  await yearEnd(makeReq({ year: new Date().getFullYear() }), res)
  expect(res._status).toBe(400)
  res = makeRes()
  await yearEnd(makeReq({ year: new Date().getFullYear() - 1 }), res)
  expect(Program.updateMany).toHaveBeenCalledWith(expect.objectContaining({ status: { $in: ['implemented', 'liquidated', 'cancelled', 'completed'] } }), expect.anything())
  expect(res._json.message).toMatch(/6 events and 8 finished PPAs/)
})
