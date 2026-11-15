// utils/auditFields.js
// "Who created / who last changed" on every record (the panel asked for created by, created
// date/time, updated by and updated date/time on all tables; the dates come from `timestamps`).
//
// The signed-in user is kept for the length of each request (see authMiddleware → runAs), and
// this plugin stamps them on new and changed records — so no controller can forget to.
// Changes made outside a request (start-up migrations, scripts) leave the fields as they are.
const mongoose = require('mongoose')
const { AsyncLocalStorage } = require('node:async_hooks')

const requestUser = new AsyncLocalStorage()

// Run `fn` (the rest of the request) as this user
const runAs = (userId, fn) => requestUser.run({ userId }, fn)
const currentUserId = () => requestUser.getStore()?.userId || null

const UPDATE_HOOKS = ['findOneAndUpdate', 'updateOne', 'updateMany']

function auditFields(schema) {
  const ref = { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  if (!schema.path('createdBy')) schema.add({ createdBy: ref })
  if (!schema.path('updatedBy')) schema.add({ updatedBy: { ...ref } })

  schema.pre('save', function stampSave() {
    const id = currentUserId()
    if (!id) return
    if (this.isNew && !this.createdBy) this.createdBy = id
    this.updatedBy = id
  })

  schema.pre('insertMany', function stampInsertMany(docs) {
    const id = currentUserId()
    if (!id) return
    for (const d of [].concat(docs || [])) {
      if (d && typeof d === 'object') {
        if (!d.createdBy) d.createdBy = id
        if (!d.updatedBy) d.updatedBy = id
      }
    }
  })

  schema.pre(UPDATE_HOOKS, function stampUpdate() {
    const id = currentUserId()
    const u = this.getUpdate()
    if (!id || !u || Array.isArray(u)) return // aggregation-pipeline updates are left alone
    if (u.updatedBy !== undefined || u.$set?.updatedBy !== undefined) return
    this.setUpdate({ ...u, $set: { ...(u.$set || {}), updatedBy: id } })
  })
}

module.exports = { auditFields, runAs, currentUserId }
