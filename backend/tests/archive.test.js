// ============================================================
// File:    archive.test.js
// Test:    Removing a record moves it to the Archive. Archived records are hidden from ordinary
//          reads, can be restored by whoever could remove them, and only the SK Chairperson can
//          delete them permanently; money records are never deleted (they keep their history).
// ============================================================
require('./setup')
const mongoose = require('mongoose')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Fund')
jest.mock('../models/Expense')
jest.mock('../models/User')
jest.mock('../models/Meeting')
jest.mock('../models/Announcement')
jest.mock('../models/Reward')
jest.mock('../models/AuditLog')
jest.mock('../utils/cleanupUser', () => jest.fn().mockResolvedValue(undefined))
const Fund = require('../models/Fund')
const Expense = require('../models/Expense')
const User = require('../models/User')
const AuditLog = require('../models/AuditLog')
const cleanupUser = require('../utils/cleanupUser')
const { archivable } = require('../utils/archivable')
const { listArchived, restoreArchived, purgeArchived, getSummary } = require('../controllers/archiveController')

const head = { _id: '64b0000000000000000000c1', role: 'sk_chairperson', firstName: 'Jhustin', lastName: 'Rodil' }
const secretary = { _id: '64b0000000000000000000c2', role: 'sk_secretary', firstName: 'Ana', lastName: 'Cruz' }
const ID = '64b0000000000000000000a1'
const makeRes = () => {
  const res = httpMocks.createResponse()
  res.json = jest.fn((d) => { res._json = d; return res })
  res.status = jest.fn((c) => { res._status = c; return res })
  return res
}
const req = (user, params, body = {}) => httpMocks.createRequest({ user, params, body, headers: { 'user-agent': 'jest' } })

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
})

describe('the archivable plugin', () => {
  const schema = new mongoose.Schema({ title: String })
  archivable(schema)
  const M = mongoose.model('ArchTest', schema)
  const runPre = (op, q) => schema.s.hooks._pres.get(op).forEach((h) => h.fn.call(q))

  test('ordinary reads skip archived records', () => {
    const q = M.find({ title: 'x' })
    runPre('find', q)
    expect(q.getFilter()).toEqual({ title: 'x', archivedAt: null })
  })
  test('asking for archivedAt explicitly reads the archive', () => {
    const q = M.find({ archivedAt: { $ne: null } })
    runPre('find', q)
    expect(q.getFilter()).toEqual({ archivedAt: { $ne: null } })
  })
  test('populate (lookup by a list of ids) still finds an archived record, so names do not go blank', () => {
    const ids = [new mongoose.Types.ObjectId()]
    const q = M.find({ _id: { $in: ids } })
    runPre('find', q)
    expect(q.getFilter()).toEqual({ _id: { $in: ids } })
  })
  test('withArchived reads everything', () => {
    const q = M.countDocuments({}).setOptions({ withArchived: true })
    runPre('countDocuments', q)
    expect(q.getFilter()).toEqual({})
  })
  test('aggregations start by dropping archived records', () => {
    const a = M.aggregate([{ $group: { _id: null } }])
    schema.s.hooks._pres.get('aggregate').forEach((h) => h.fn.call(a))
    expect(a.pipeline()[0]).toEqual({ $match: { archivedAt: null } })
  })
})

describe('who can do what', () => {
  test('a secretary cannot open the funds archive', async () => {
    const res = makeRes()
    await listArchived(req(secretary, { type: 'funds' }), res)
    expect(res._status).toBe(403)
  })
  test('only the Chairperson can delete permanently', async () => {
    const res = makeRes()
    await purgeArchived(req(secretary, { type: 'announcements', id: ID }), res)
    expect(res._status).toBe(403)
  })
  test('the summary lists only the archives the person may open', async () => {
    const res = makeRes()
    const count = jest.fn().mockResolvedValue(0)
    for (const m of ['Fund', 'Expense', 'User', 'Meeting', 'Announcement', 'Reward']) require(`../models/${m}`).countDocuments = count
    await getSummary(req(secretary, {}), res)
    const keys = Object.keys(res._json?.counts || {})
    expect(keys).not.toContain('funds')
    expect(keys).not.toContain('users')
    expect(res._json.canPurge).toBe(false)
  })
})

describe('money records', () => {
  test('money records are never deleted permanently, even by the Chairperson with a reason (audit F-02)', async () => {
    for (const type of ['funds', 'expenses']) {
      const res = makeRes()
      await purgeArchived(req(head, { type, id: ID }, { reason: 'Duplicate entry' }), res)
      expect(res._status).toBe(400)
      expect(res._json.message).toMatch(/never deleted/)
    }
    expect(Fund.findOne).not.toHaveBeenCalled()
    expect(Expense.findOne).not.toHaveBeenCalled()
    expect(AuditLog.create).not.toHaveBeenCalled()
  })

  test('the money archive offers no permanent delete', async () => {
    Fund.find = jest.fn(() => ({ sort: () => ({ limit: () => ({ populate: () => Promise.resolve([]) }) }) }))
    const res = makeRes()
    await listArchived(req(head, { type: 'funds' }), res)
    expect(res._json).toMatchObject({ money: true, canPurge: false })
  })

  test('restoring keeps the void in the record history and adds the restore (audit F-03)', async () => {
    const voided = { action: 'voided', by: head._id, at: new Date(), reason: 'Wrong amount', detail: '' }
    const doc = { title: 'Snacks', amount: 500, isVoided: true, status: 'voided', approvedBy: head._id, approvedAt: new Date(), rejectedBy: null,
      statusHistory: [{ action: 'recorded' }, { action: 'approved' }, voided], save: jest.fn().mockResolvedValue({}) }
    Expense.findOne = jest.fn().mockResolvedValue(doc)
    const res = makeRes()
    await restoreArchived(req(head, { type: 'expenses', id: ID }), res)
    expect(doc.statusHistory.map((h) => h.action)).toEqual(['recorded', 'approved', 'voided', 'restored'])
    expect(doc.statusHistory[2].reason).toBe('Wrong amount')
    expect(String(doc.statusHistory[3].by)).toBe(head._id)
  })

  test('a restored approved expense goes back to Pending so it is checked again', async () => {
    const doc = { title: 'Snacks', amount: 500, isVoided: true, status: 'voided', approvedBy: head._id, approvedAt: new Date(), rejectedBy: null, save: jest.fn().mockResolvedValue({}) }
    Expense.findOne = jest.fn().mockResolvedValue(doc)
    const res = makeRes()
    await restoreArchived(req(head, { type: 'expenses', id: ID }), res)
    expect(doc.isVoided).toBe(false)
    expect(doc.status).toBe('pending')
    expect(doc.approvedBy).toBeNull()
    expect(res._json.message).toMatch(/Pending/)
  })
})

describe('accounts', () => {
  test('restoring an account lets the person sign in again', async () => {
    const doc = { firstName: 'Juan', lastName: 'Dela Cruz', role: 'kabataan', isActive: false, archivedWasActive: true, archivedAt: new Date(), save: jest.fn().mockResolvedValue({}) }
    User.findOne = jest.fn().mockResolvedValue(doc)
    const res = makeRes()
    await restoreArchived(req(head, { type: 'users', id: ID }), res)
    expect(doc.isActive).toBe(true)
    expect(doc.archivedAt).toBeNull()
  })

  test('deleting an account for good cleans up after it and keeps no password in the log', async () => {
    const doc = { _id: ID, firstName: 'Juan', lastName: 'Dela Cruz', role: 'kabataan', deleteOne: jest.fn().mockResolvedValue({}), toObject: () => ({ _id: ID, firstName: 'Juan', password: 'hash', resetToken: 't' }) }
    User.findOne = jest.fn().mockResolvedValue(doc)
    const res = makeRes()
    await purgeArchived(req(head, { type: 'users', id: ID }), res)
    expect(cleanupUser).toHaveBeenCalledWith(ID)
    expect(doc.deleteOne).toHaveBeenCalled()
    const details = AuditLog.create.mock.calls[0][0].details
    expect(details).not.toMatch(/hash|resetToken/)
  })
})
