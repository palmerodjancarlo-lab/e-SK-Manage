// Event and program announcements are titled with their own name (no "Meeting:" / "Event:" /
// "New Program:" in front).
// Older ones saved with the word are sent without it; stored records are left as they are.
jest.mock('../models/Announcement')
jest.mock('../models/Registration')

const Announcement = require('../models/Announcement')
const Registration = require('../models/Registration')
const { cleanTitle } = require('../utils/announcementTitle')
const { getAnnouncements } = require('../controllers/announcementController')

const makeRes = () => { const r = {}; r.status = jest.fn(() => r); r.json = jest.fn((b) => { r.body = b; return r }); return r }

describe('cleanTitle', () => {
  test('drops the event type in front of an event’s announcement', () => {
    for (const t of ['Meeting', 'Workshop', 'Event', 'Seminar', 'Livelihood', 'Sports']) {
      expect(cleanTitle({ sourceType: 'meeting', title: `${t}: KK Assembly` }).title).toBe('KK Assembly')
    }
  })

  test('drops "New Program:" in front of a program’s announcement', () => {
    expect(cleanTitle({ sourceType: 'program', title: 'New Program: Liga ng Kabataan 2026' }).title).toBe('Liga ng Kabataan 2026')
    // a program's post never loses an event word, nor an event's post "New Program:"
    expect(cleanTitle({ sourceType: 'program', title: 'Sports: Liga' }).title).toBe('Sports: Liga')
    expect(cleanTitle({ sourceType: 'meeting', title: 'New Program: Liga' }).title).toBe('New Program: Liga')
  })

  test('leaves posts written by hand alone, even if they start with the same word', () => {
    expect(cleanTitle({ sourceType: 'manual', title: 'Event: bring your own water' }).title).toBe('Event: bring your own water')
    expect(cleanTitle({ sourceType: 'manual', title: 'New Program: ask us at the SK office' }).title).toBe('New Program: ask us at the SK office')
  })

  test('only the word at the very start is removed', () => {
    expect(cleanTitle({ sourceType: 'meeting', title: 'Sitio Meeting: Ilaya' }).title).toBe('Sitio Meeting: Ilaya')
    expect(cleanTitle({ sourceType: 'meeting', title: 'KK Assembly' }).title).toBe('KK Assembly')
  })
})

describe('getAnnouncements', () => {
  test('sends older event announcements without the prefix and does not save anything', async () => {
    const rows = [
      { _id: 'a1', title: 'Meeting: KK Assembly', sourceType: 'meeting', category: 'Events' },
      { _id: 'a2', title: 'Clean-up drive this Saturday', sourceType: 'manual', category: 'General' },
    ]
    const chain = { populate: () => chain, sort: () => chain, lean: () => Promise.resolve(rows) }
    Announcement.find = jest.fn(() => chain)
    Announcement.updateMany = jest.fn()
    Registration.aggregate = jest.fn().mockResolvedValue([])
    Registration.find = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve([]) }) }))

    const res = makeRes()
    await getAnnouncements({ query: {}, user: { _id: 'u1', role: 'kabataan' } }, res)

    expect(res.body.announcements.map((a) => a.title)).toEqual(['KK Assembly', 'Clean-up drive this Saturday'])
    expect(Announcement.updateMany).not.toHaveBeenCalled()
  })
})
