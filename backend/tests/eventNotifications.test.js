// ============================================================
// File:    eventNotifications.test.js
// Test:    Kabataan are notified when an event is posted, when its date / time / venue
//          changes, and (if they were coming) when it is cancelled. Past events don't notify.
// ============================================================

require('./setup')
const httpMocks = require('node-mocks-http')

jest.mock('../models/Meeting')
jest.mock('../models/User')
jest.mock('../models/Notification')
jest.mock('../models/AuditLog')
jest.mock('../models/Announcement')

const Meeting = require('../models/Meeting')
const User = require('../models/User')
const Notification = require('../models/Notification')
const AuditLog = require('../models/AuditLog')
const Announcement = require('../models/Announcement')
const { createMeeting, updateMeeting, deleteMeeting } = require('../controllers/meetingController')

const officer = { _id: 'o1', role: 'sk_secretary', firstName: 'Angel', lastName: 'Dela Torre' }
const makeReq = (body = {}, params = {}) => httpMocks.createRequest({ body, params, user: officer })
const makeRes = () => {
  const res = httpMocks.createResponse()
  res.json = jest.fn((d) => { res._json = d; return res })
  res.status = jest.fn((c) => { res._status = c; return res })
  return res
}
const lean = (v) => ({ select: () => ({ lean: () => Promise.resolve(v) }), lean: () => Promise.resolve(v) })
const inDays = (n) => new Date(Date.now() + n * 864e5)
const sent = () => Notification.insertMany.mock.calls.flatMap(([docs]) => docs)

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  Announcement.create = jest.fn().mockResolvedValue({})
  Announcement.updateMany = jest.fn().mockResolvedValue({})
  Announcement.deleteMany = jest.fn().mockResolvedValue({})
  Notification.insertMany = jest.fn().mockResolvedValue([])
  User.find = jest.fn(() => lean([{ _id: 'k1' }, { _id: 'k2' }]))
})

test('posting an upcoming event notifies every active kabataan', async () => {
  const m = { _id: 'm1', title: 'Table Games Tournament', type: 'Sports', date: inDays(5), time: '8:00 AM', venue: 'Covered Court' }
  Meeting.create = jest.fn().mockResolvedValue(m)
  await createMeeting(makeReq({ title: m.title, type: m.type, date: m.date }), makeRes())
  // the members it is for (here: everyone, no sitio or sex set; archived accounts left out)
  expect(User.find).toHaveBeenCalledWith({ role: 'kabataan', isActive: true, archivedAt: null })
  const docs = sent().filter((d) => d.link === '/kabataan/events')
  expect(docs.map((d) => d.user)).toEqual(['k1', 'k2'])
  expect(docs[0]).toMatchObject({ type: 'EVENT_POSTED', title: 'New sports event: Table Games Tournament', link: '/kabataan/events' })
  expect(docs[0].message).toMatch(/Covered Court/)
})

test('a past event is recorded without notifying anyone', async () => {
  Meeting.create = jest.fn().mockResolvedValue({ _id: 'm0', title: 'Old meeting', type: 'Meeting', date: inDays(-3) })
  await createMeeting(makeReq({ title: 'Old meeting', date: inDays(-3) }), makeRes())
  expect(Notification.insertMany).not.toHaveBeenCalled()
})

test('changing the venue notifies members; changing only the agenda does not', async () => {
  const date = inDays(4)
  Meeting.findById = jest.fn(() => lean({ date, time: '8:00 AM', venue: 'Covered Court' }))
  Meeting.findByIdAndUpdate = jest.fn().mockResolvedValue({ _id: 'm1', title: 'KK Assembly', type: 'Meeting', date, time: '8:00 AM', venue: 'Barangay Hall', pointsReward: 30 })
  await updateMeeting(makeReq({ venue: 'Barangay Hall' }, { id: 'm1' }), makeRes())
  expect(sent()[0]).toMatchObject({ type: 'EVENT_CHANGED', title: 'Changed: KK Assembly' })
  expect(sent()[0].message).toMatch(/venue changed.*Barangay Hall/)

  Notification.insertMany.mockClear()
  Meeting.findByIdAndUpdate = jest.fn().mockResolvedValue({ _id: 'm1', title: 'KK Assembly', type: 'Meeting', date, time: '8:00 AM', venue: 'Covered Court', agenda: 'New agenda' })
  await updateMeeting(makeReq({ agenda: 'New agenda' }, { id: 'm1' }), makeRes())
  expect(Notification.insertMany).not.toHaveBeenCalled()
})

test('cancelling tells only those who were going, maybe going, or volunteered', async () => {
  Meeting.findById = jest.fn().mockResolvedValue({ save: jest.fn().mockResolvedValue({}),
    _id: 'm1', title: 'Tree Planting', type: 'Event', date: inDays(2),
    rsvp: [{ user: 'k1', status: 'going' }, { user: 'k2', status: 'notgoing' }, { user: 'k3', status: 'maybe' }],
    volunteers: [{ user: 'k4' }, { user: 'k1' }],
  })
  const res = makeRes()
  await deleteMeeting(makeReq({}, { id: 'm1' }), res)
  expect(res._json.message).toMatch(/moved to the Archive/)
  expect(sent().map((d) => d.user).sort()).toEqual(['k1', 'k3', 'k4'])
  expect(sent()[0]).toMatchObject({ type: 'EVENT_CANCELLED', title: 'Cancelled: Tree Planting' })
})

test('deleting an event that does not exist → 404', async () => {
  Meeting.findById = jest.fn().mockResolvedValue(null)
  const res = makeRes()
  await deleteMeeting(makeReq({}, { id: 'nope' }), res)
  expect(res._status).toBe(404)
})
