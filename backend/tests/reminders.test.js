// The officials' To Do in the notification bell (utils/reminders.js): each official gets what their
// dashboard shows, with the same words and links, told once, then only when it grows or comes back.
require('./setup')
const { itemsFor, decide, moneyItems } = require('../utils/reminders')

const NOW = new Date('2026-11-28T10:00:00+08:00').getTime()
const ctx = (over = {}) => ({
  now: NOW, year: 2026, budget: true, funds: 2, programs: 5, ids: 0, pickups: 0, ideas: 0, stages: [],
  soon: [], needMinutes: [], noReceipt: 0, ...over,
})
const meeting = (id, hoursFromNow, extra = {}) => ({ _id: id, title: `Event ${id}`, date: new Date(NOW + hoursFromNow * 3600e3), time: '2:00 PM', venue: 'Barangay Hall', ...extra })
const keys = (items) => items.map((i) => i.key)
const CHAIR = { _id: 'c', role: 'sk_chairperson' }
const SEC = { _id: 's', role: 'sk_secretary' }
const TREAS = { _id: 't', role: 'sk_treasurer' }
const KAG = { _id: 'k', role: 'sk_kagawad' }

describe('who is told what', () => {
  test('the Chairperson: IDs to verify, suggestions, stages due, pickups and events, with Head Console links', () => {
    const items = itemsFor(CHAIR, ctx({ ids: 7, ideas: 2, pickups: 1, soon: [meeting('m1', 20)],
      stages: [{ _id: 'p1', title: 'Liga', to: 'ongoing', toLabel: 'Ongoing', reason: 'Its supporting document is attached.' }] }), { donationsToAccept: 1 })
    const byKey = Object.fromEntries(items.map((i) => [i.key, i]))
    expect(byKey.ids).toMatchObject({ value: 7, title: 'Verify 7 residency IDs', link: '/admin/users?tab=pending' })
    expect(byKey['money:donations']).toMatchObject({ link: '/admin/donations' })
    expect(Object.keys(byKey).some((k) => k.startsWith('money:quarter'))).toBe(false) // no quarterly statements any more
    expect(byKey['stage:p1:ongoing']).toMatchObject({ title: 'Ready for Ongoing: Liga', link: '/admin/programs/p1' })
    expect(byKey.ideas.title).toBe('Review 2 suggestions')
    expect(byKey.pickups.link).toBe('/admin/rewards?tab=pickups')
    expect(byKey['soon:m1'].title).toBe('Tomorrow, 2:00 PM: Event m1')
  })

  test('the Chairperson is reminded to set up the year only while a step is missing', () => {
    expect(keys(itemsFor(CHAIR, ctx({ budget: false, programs: 0 })))).toEqual(expect.arrayContaining(['setup:budget:2026', 'setup:programs:2026']))
    expect(keys(itemsFor(CHAIR, ctx({ budget: true, funds: 0 })))).toContain('setup:fund:2026')
    expect(keys(itemsFor(CHAIR, ctx())).filter((k) => k.startsWith('setup:'))).toEqual([])
  })

  test('the Secretary: minutes to write for each finished meeting, with SK Console links; no ID verification', () => {
    const items = itemsFor(SEC, ctx({ ids: 3, needMinutes: [meeting('old', -48)] }))
    expect(keys(items)).toContain('minutes:old')
    expect(items.find((i) => i.key === 'minutes:old').link).toBe('/sk/meetings?minutes=old')
    expect(keys(items)).not.toContain('ids')
  })

  test('the Treasurer: receipts to attach, but not events or rewards (and no payments to record)', () => {
    const items = itemsFor(TREAS, ctx({ noReceipt: 2, pickups: 4, soon: [meeting('m1', 2)] }), { unpaid: 1 })
    expect(keys(items)).toEqual(['receipts'])
    expect(keys(items)).not.toContain('pickups')
    expect(keys(items).some((k) => k.startsWith('soon:'))).toBe(false)
  })

  test('an SK Member: rewards to hand over and events coming up; no money steps', () => {
    const items = itemsFor(KAG, ctx({ pickups: 2, soon: [meeting('m1', 3)] }), { unpaid: 5 })
    expect(keys(items)).toEqual(['pickups', 'soon:m1'])
    expect(items[1].title).toBe('Today, 2:00 PM: Event m1')
  })

  test('money steps use the dashboard words; checks that notify on their own are left out', () => {
    const items = moneyItems({ fundsToVerify: 3, expensesToApprove: 2, questionsOpen: 1, unpaid: 1, donationsToAccept: 2 }, '/sk')
    expect(keys(items)).toEqual(['money:donations'])
    expect(items[0]).toMatchObject({ title: 'Accept or decline 2 donations', link: '/sk/donations' })
  })
})

describe('told once, again only when it grows or comes back', () => {
  const item = (key, value = 1) => ({ key, value, title: key })
  test('new items are told and remembered', () => {
    const r = decide([item('ids', 2), item('minutes:a')], [])
    expect(keys(r.notify)).toEqual(['ids', 'minutes:a'])
    expect(r.set).toEqual([{ key: 'ids', value: 2 }, { key: 'minutes:a', value: 1 }])
  })
  test('nothing new: nothing told', () => {
    const r = decide([item('ids', 2)], [{ key: 'ids', value: 2 }])
    expect(r).toEqual({ notify: [], set: [], drop: [] })
  })
  test('a count that grows is told again; one that shrinks is only remembered', () => {
    expect(keys(decide([item('ids', 3)], [{ key: 'ids', value: 2 }]).notify)).toEqual(['ids'])
    const down = decide([item('ids', 1)], [{ key: 'ids', value: 2 }])
    expect(down.notify).toEqual([])
    expect(down.set).toEqual([{ key: 'ids', value: 1 }])
  })
  test('an item that is done is forgotten, so it is told again if it comes back', () => {
    expect(decide([], [{ key: 'minutes:a', value: 1 }]).drop).toEqual(['minutes:a'])
    expect(keys(decide([item('minutes:a')], []).notify)).toEqual(['minutes:a'])
  })
})
