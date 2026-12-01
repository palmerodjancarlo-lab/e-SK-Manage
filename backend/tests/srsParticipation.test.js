// Test: the SRS 4.2.1 items closed on Dec 1, 2026 —
//  M6 a: a program activity's attendance is kept by the SK Chairperson and SK Secretary, or an SK Member
//        they assign; the others only view it. KK Members can check in to an activity with its QR code.
//  M5 a: members are notified when an announcement's title or text is edited.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Activity')
jest.mock('../models/Program')
jest.mock('../models/Points')
jest.mock('../models/User')
jest.mock('../models/AuditLog')
jest.mock('../models/Notification')
jest.mock('../models/Announcement')
jest.mock('../utils/notify', () => ({ ...jest.requireActual('../utils/notify'), notifyAnnouncementUpdated: jest.fn().mockResolvedValue() }))
const Activity = require('../models/Activity')
const Program = require('../models/Program')
const Points = require('../models/Points')
const User = require('../models/User')
const AuditLog = require('../models/AuditLog')
const Announcement = require('../models/Announcement')
const { notifyAnnouncementUpdated } = require('../utils/notify')
const { recordAttendance, activityCheckIn, generateActivityQR } = require('../controllers/programController')
const { updateAnnouncement } = require('../controllers/announcementController')
const { phDay } = require('../utils/dates')

const sec = { _id: 's1', firstName: 'Ana', lastName: 'Sec', role: 'sk_secretary' }
const treas = { _id: 't1', firstName: 'Ben', lastName: 'Treas', role: 'sk_treasurer' }
const kag = { _id: 'k1', firstName: 'Dan', lastName: 'Kag', role: 'sk_kagawad' }
const kab = { _id: '64b0000000000000000000b1', firstName: 'Juan', lastName: 'Santos', role: 'kabataan', isActive: true, idVerified: true, purok: 'Ilaya', sex: 'Male', birthDate: new Date('2004-05-14') }
const makeReq = (user, body = {}, id = '64b0000000000000000000a1') => httpMocks.createRequest({ user, body, params: { id } })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const activity = (extra = {}) => ({
  _id: '64b0000000000000000000a1', title: 'Coastal clean-up', program: 'p1', project: 'pr1', totalDays: 2, totalPoints: 10, criterion: 'sk_program',
  startDate: new Date(), endDate: new Date(Date.now() + 864e5), status: 'ongoing', review: { state: 'approved' },
  attendance: [], attendanceTakers: [], qrActive: true, qrExpiry: new Date(Date.now() + 3600e3), save: jest.fn(), ...extra,
})

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  Points.create = jest.fn().mockResolvedValue({})
  User.findByIdAndUpdate = jest.fn().mockResolvedValue({})
  Program.findById = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve({ sitios: [], openToSex: 'all' }) }) }))
})

describe('who keeps a program activity’s attendance', () => {
  test('the SK Treasurer can only view it', async () => {
    Activity.findById = jest.fn().mockResolvedValue(activity())
    const res = makeRes()
    await recordAttendance(makeReq(treas, { userId: kab._id, daysAttended: 1 }), res)
    expect(res._status).toBe(403)
    expect(res._json.message).toMatch(/SK Secretary keeps the attendance/)
  })

  test('an SK Member who was not assigned can only view it', async () => {
    Activity.findById = jest.fn().mockResolvedValue(activity())
    const res = makeRes()
    await recordAttendance(makeReq(kag, { userId: kab._id, daysAttended: 1 }), res)
    expect(res._status).toBe(403)
  })

  test('an SK Member the Secretary assigned can turn on the QR check-in', async () => {
    const a = activity({ attendanceTakers: ['k1'], qrActive: false })
    Activity.findById = jest.fn(() => ({ select: () => Promise.resolve(a) }))
    const res = makeRes()
    await generateActivityQR(makeReq(kag, { durationMinutes: 60 }), res)
    expect(res._json.message).toMatch(/activated/)
    expect(a.qrActive).toBe(true)
    expect(a.qrToken).toMatch(/^[0-9a-f]{64}$/)
  })

  test('the SK Secretary records it', async () => {
    Activity.findById = jest.fn().mockResolvedValue(activity())
    User.findById = jest.fn().mockResolvedValue(kab)
    const res = makeRes()
    await recordAttendance(makeReq(sec, { userId: kab._id, daysAttended: 1 }), res)
    expect(res._status).toBe(201)
    expect(Points.create).toHaveBeenCalledWith(expect.objectContaining({ user: kab._id, pointsEarned: 10, type: 'earned' }))
  })
})

describe('QR check-in to a program activity', () => {
  test('the first scan records the attendance and gives the points once', async () => {
    Activity.findOneAndUpdate = jest.fn().mockResolvedValueOnce({ _id: 'a1' })
    const r = await activityCheckIn(activity(), kab)
    expect(r.status).toBe(200)
    expect(Activity.findOneAndUpdate.mock.calls[0][0]).toEqual(expect.objectContaining({ 'attendance.user': { $ne: kab._id } }))
    expect(Points.create).toHaveBeenCalledWith(expect.objectContaining({ user: kab._id, pointsEarned: 10, type: 'earned' }))
    expect(User.findByIdAndUpdate).toHaveBeenCalledWith(kab._id, { $inc: { points: 10 } })
  })

  test('another scan the same day is refused; another day adds the day without new points', async () => {
    Activity.findOneAndUpdate = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(null)
    let r = await activityCheckIn(activity(), kab)
    expect(r.status).toBe(400)
    expect(r.message).toMatch(/already checked in/)
    Activity.findOneAndUpdate = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ _id: 'a1' })
    r = await activityCheckIn(activity(), kab)
    expect(r.status).toBe(200)
    const [filter, update] = Activity.findOneAndUpdate.mock.calls[1]
    expect(filter.attendance.$elemMatch.scanDays).toEqual({ $ne: phDay(Date.now()) })
    expect(update.$inc).toEqual({ 'attendance.$.daysAttended': 1 })
    expect(Points.create).not.toHaveBeenCalled()
  })

  test('a code that is off, or an official scanning, is refused', async () => {
    expect((await activityCheckIn(activity({ qrActive: false }), kab)).status).toBe(400)
    expect((await activityCheckIn(activity(), sec)).message).toMatch(/Only KK Members/)
  })
})

describe('edited announcements (M5 a: new and updated)', () => {
  const ann = (title, content) => ({ _id: '64b0000000000000000000c1', title, content, sourceType: 'manual' })
  test('members are told when the title or text changes', async () => {
    Announcement.findById = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve(ann('Liga', 'Sign up by Friday')) }) }))
    Announcement.findByIdAndUpdate = jest.fn().mockResolvedValue(ann('Liga', 'Sign up by Saturday'))
    await updateAnnouncement(makeReq(sec, { content: 'Sign up by Saturday' }), makeRes())
    expect(notifyAnnouncementUpdated).toHaveBeenCalled()
  })
  test('but not for pinning or other settings', async () => {
    Announcement.findById = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve(ann('Liga', 'Same')) }) }))
    Announcement.findByIdAndUpdate = jest.fn().mockResolvedValue(ann('Liga', 'Same'))
    await updateAnnouncement(makeReq(sec, { isPinned: true }), makeRes())
    expect(notifyAnnouncementUpdated).not.toHaveBeenCalled()
  })
})
