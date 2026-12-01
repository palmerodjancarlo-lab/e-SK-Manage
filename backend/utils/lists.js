// utils/lists.js
// The SK's lists (config/lists.js), read from the database once and kept in memory, so every check
// can use them without waiting. Until they are loaded (or without a database, as in the unit tests)
// the starting items are used. `load()` runs when the database connects and after every change.
const mongoose = require('mongoose')
const { LISTS } = require('../config/lists')

let cache = null // { key: [{ _id, name, active, order, locked }] }

const defaultsOf = (key) => LISTS[key].defaults.map((name, i) => ({ name, active: true, order: i, locked: LISTS[key].locked.includes(name) }))
const items = (key) => (cache?.[key] || defaultsOf(key))
// the names of a list: shown ones only, or all (hidden ones too, which old records may still use)
const names = (key, { all = false } = {}) => items(key).filter((i) => all || i.active).map((i) => i.name)
// a name the records may hold (shown or hidden)
const has = (key, v) => typeof v === 'string' && names(key, { all: true }).includes(v)
// a name that may be chosen now (shown), or the value the record already has
const choosable = (key, v, current) => typeof v === 'string' && (names(key).includes(v) || (current !== undefined && v === current))

const load = async () => {
  if (mongoose.connection.readyState !== 1) return cache
  const ListItem = require('../models/ListItem')
  const next = {}
  for (const key of Object.keys(LISTS)) {
    let docs = await ListItem.find({ list: key }).sort({ order: 1, createdAt: 1 }).lean()
    if (!docs.length) {
      // first run: the starting items
      await ListItem.insertMany(defaultsOf(key).map(({ name, active, order }) => ({ list: key, name, active, order })))
      docs = await ListItem.find({ list: key }).sort({ order: 1, createdAt: 1 }).lean()
    }
    next[key] = docs.map((d) => ({ _id: d._id, name: d.name, active: d.active !== false, order: d.order, locked: LISTS[key].locked.includes(d.name), updatedAt: d.updatedAt }))
  }
  cache = next
  return cache
}
const ensureLoaded = async () => (cache || load())

module.exports = { load, ensureLoaded, items, names, has, choosable, defaultsOf, LISTS }
