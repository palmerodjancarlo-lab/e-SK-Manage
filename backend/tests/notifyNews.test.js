// Notifications for events, announcements and programs (utils/notify.js): members get what is meant
// for them (their sitio and sex), the other officials hear what someone else posted, never the one
// who posted it, and each link opens their own console.
require('./setup')
jest.mock('../models/Notification')
jest.mock('../models/User')
const Notification = require('../models/Notification')
const User = require('../models/User')
const notify = require('../utils/notify')

const ACTOR = { _id: 'u-sec', firstName: 'Carla', lastName: 'Diaz', role: 'sk_secretary' }
let calls
beforeEach(() => {
  calls = []
  Notification.insertMany = jest.fn(async (docs) => { calls.push(...docs); return docs })
  // members and officials, filtered the way Mongo would for the queries these helpers send
  const people = [
    { _id: 'k1', role: 'kabataan', purok: 'Ilaya', sex: 'Female' },
    { _id: 'k2', role: 'kabataan', purok: 'Bukal', sex: 'Male' },
    { _id: 'u-chair', role: 'sk_chairperson' },
    { _id: 'u-sec', role: 'sk_secretary' },
    { _id: 'u-kag', role: 'sk_kagawad' },
    { _id: 'u-treas', role: 'sk_treasurer' },
  ]
  const match = (q) => people.filter((p) => {
    if (q.role?.$in ? !q.role.$in.includes(p.role) : q.role && q.role !== p.role) return false
    if (q._id?.$ne && p._id === q._id.$ne) return false
    if (q.purok?.$in && !q.purok.$in.includes(p.purok)) return false
    if (q.sex && q.sex !== p.sex) return false
    return true
  })
  User.find = jest.fn((q) => ({ select: () => ({ lean: async () => match(q) }) }))
})
const to = (type) => calls.filter((c) => c.type === type)
const users = (list) => list.map((c) => String(c.user)).sort()

test('a new announcement: every member and the other officials who post, not the one who posted it', async () => {
  await notify.notifyAnnouncementPosted({ _id: 'a1', title: 'Clean-up drive', content: 'Meet at Ilaya Chapel at 8:00 AM.', sourceType: 'manual' }, ACTOR)
  const list = to('ANNOUNCEMENT_POSTED')
  expect(users(list)).toEqual(['k1', 'k2', 'u-chair', 'u-kag'])
  expect(list.find((c) => c.user === 'k1')).toMatchObject({ title: 'New announcement: Clean-up drive', link: '/kabataan/events?tab=news', message: 'Meet at Ilaya Chapel at 8:00 AM.' })
  expect(list.find((c) => c.user === 'u-chair').link).toBe('/admin/announcements')
  expect(list.find((c) => c.user === 'u-kag').link).toBe('/sk/announcements')
})

test('posts the system copies from events and programs do not notify again', async () => {
  await notify.notifyAnnouncementPosted({ title: 'KK Assembly', sourceType: 'meeting' }, ACTOR)
  await notify.notifyAnnouncementPosted({ title: 'Liga', sourceType: 'program' }, ACTOR)
  expect(calls).toEqual([])
})

test('a new event: only the members it is for, and the other officials who run events', async () => {
  await notify.notifyEventPosted({ _id: 'm1', title: 'Volleyball', type: 'Sports', date: new Date('2026-12-07T14:00:00+08:00'), time: '2:00 PM', venue: 'Court', sitios: ['Ilaya'], openToSex: 'Female' }, ACTOR)
  const list = to('EVENT_POSTED')
  expect(users(list)).toEqual(['k1', 'u-chair', 'u-kag']) // k2 is in Bukal; the Treasurer doesn't run events
  expect(list.find((c) => c.user === 'k1')).toMatchObject({ title: 'New sports event: Volleyball', link: '/kabataan/events' })
  expect(list.find((c) => c.user === 'u-chair').message).toMatch(/^Added by Carla Diaz/)
})

test('a program going public: the members it is for, linking to its page', async () => {
  await notify.notifyProgramPublic({ _id: 'p1', title: 'Liga', description: 'A basketball league.', sitios: ['Bukal'] })
  expect(to('PROGRAM_PUBLIC')).toEqual([expect.objectContaining({ user: 'k2', title: 'New program: Liga', link: '/kabataan/programs/p1', message: 'A basketball league.' })])
})

test('a progress update: the members it is for', async () => {
  await notify.notifyProgramUpdate({ _id: 'p1', title: 'Liga', sitios: [] }, 'Elimination games are done.')
  expect(users(to('PROGRAM_UPDATE'))).toEqual(['k1', 'k2'])
  expect(to('PROGRAM_UPDATE')[0]).toMatchObject({ title: 'Update on Liga', message: 'Elimination games are done.' })
})

test('a new program: every other official, including the Treasurer', async () => {
  await notify.notifyProgramProposed({ _id: 'p2', title: 'Coding camp' }, { _id: 'u-chair', firstName: 'Ana', lastName: 'Cruz' })
  const list = to('PROGRAM_PROPOSED')
  expect(users(list)).toEqual(['u-kag', 'u-sec', 'u-treas'])
  expect(list.find((c) => c.user === 'u-treas').link).toBe('/sk/programs/p2')
})

test('a problem saving notifications never breaks the action that caused it', async () => {
  Notification.insertMany = jest.fn().mockRejectedValue(new Error('db down'))
  jest.spyOn(console, 'error').mockImplementation(() => {})
  await expect(notify.notifyAnnouncementPosted({ title: 'X', content: '', sourceType: 'manual' }, ACTOR)).resolves.toBeUndefined()
  console.error.mockRestore()
})
