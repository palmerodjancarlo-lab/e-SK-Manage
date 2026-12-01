// The SK's lists (Administration → Maintenance; the pre-defense panel: kept in a maintenance, not
// hard-coded). Without a database the starting items are used, so nothing breaks before they load.
const lists = require('../utils/lists')
const { LISTS } = require('../config/lists')

test('every list starts with its items, and the locked ones are among them', () => {
  for (const [key, def] of Object.entries(LISTS)) {
    expect(lists.names(key).length).toBeGreaterThan(0)
    for (const l of def.locked) expect(lists.names(key)).toContain(l)
  }
})

test('the system’s own items are locked: “Other” category, auto-made announcement categories', () => {
  expect(LISTS.programCategories.locked).toContain('Other')
  expect(LISTS.announcementCategories.locked).toEqual(expect.arrayContaining(['Events', 'Programs', 'History']))
})

test('a name must be on the list; a record keeps the value it already has', () => {
  expect(lists.has('sitios', 'Ilaya')).toBe(true)
  expect(lists.has('sitios', 'Nowhere')).toBe(false)
  expect(lists.has('sitios', undefined)).toBe(false)
  expect(lists.choosable('eventTypes', 'Seminar')).toBe(true)
  expect(lists.choosable('eventTypes', 'Old type', 'Old type')).toBe(true) // unchanged
  expect(lists.choosable('eventTypes', 'Old type', 'Seminar')).toBe(false)
})

test('every list says where its names are stored, so a rename carries over', () => {
  for (const def of Object.values(LISTS)) {
    expect(def.uses.length).toBeGreaterThan(0)
    for (const [model] of def.uses) expect(() => require(`../models/${model}`)).not.toThrow()
  }
})
