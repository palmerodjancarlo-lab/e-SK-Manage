// Test: KK members' questions about the budget (Phase 7, audit F-29): submitted → under review →
// responded → resolved, reopened by a follow-up; answered by the Chairperson or Treasurer; members see
// only their own; project-idea suggestions are not mixed in.
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/AuditLog')
jest.mock('../models/Notification')
jest.mock('../models/User')
const AuditLog = require('../models/AuditLog')
const Notification = require('../models/Notification')
const User = require('../models/User')
const Suggestion = require('../models/Suggestion')
const ctrl = require('../controllers/suggestionController')

const KAB = { _id: '64f2000000000000000000a1', role: 'kabataan', firstName: 'Juan', lastName: 'Santos', idVerified: true }
const TREAS = { _id: '64f2000000000000000000a2', role: 'sk_treasurer', firstName: 'Ben', lastName: 'Lopez' }
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const run = async (fn, user, body = {}, id) => { const res = makeRes(); await fn(httpMocks.createRequest({ user, body, params: { id: id && String(id) } }), res); return res }
const chain = (v) => ({ sort() { return this }, limit() { return this }, populate() { return this }, select() { return this }, lean: async () => v })

let q
beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  Notification.create = jest.fn().mockResolvedValue({})
  Notification.insertMany = jest.fn().mockResolvedValue([])
  User.find = jest.fn(() => chain([{ _id: TREAS._id, role: 'sk_treasurer' }]))
  q = new Suggestion({ _id: '64f2000000000000000000b1', kind: 'question', title: 'Why ₱3,000 on jerseys?', details: 'The Q1 statement shows ₱3,000 for supplies.', suggestedBy: KAB._id, status: 'submitted', thread: [{ by: KAB._id, from: 'member', text: 'The Q1 statement shows ₱3,000 for supplies.' }] })
  q.save = jest.fn().mockResolvedValue(q)
  jest.spyOn(Suggestion, 'findOne').mockResolvedValue(q)
})
afterEach(() => jest.restoreAllMocks())

test('a verified member asks; the Chairperson and Treasurer are told', async () => {
  jest.spyOn(Suggestion, 'countDocuments').mockResolvedValue(0)
  const create = jest.spyOn(Suggestion, 'create').mockImplementation(async (d) => d)
  expect((await run(ctrl.askQuestion, { ...KAB, idVerified: false }, { title: 'Jerseys', details: 'Why so much for jerseys?' }))._status).toBe(403)
  const res = await run(ctrl.askQuestion, KAB, { title: 'Jerseys', details: 'Why so much for jerseys?' })
  expect(res._status).toBe(201)
  expect(create.mock.calls[0][0]).toMatchObject({ kind: 'question', status: 'submitted' })
  expect(Notification.insertMany.mock.calls[0][0][0]).toMatchObject({ type: 'BUDGET_QUESTION' })
})

test('under review → responded (the member is notified) → resolved', async () => {
  await run(ctrl.answerQuestion, TREAS, { action: 'review' }, q._id)
  expect(q.status).toBe('under_review')
  expect((await run(ctrl.answerQuestion, TREAS, { action: 'respond', text: 'ok' }, q._id))._status).toBe(400)
  await run(ctrl.answerQuestion, TREAS, { action: 'respond', text: 'It paid for 12 jerseys for the Liga, DV No. 2026-03-001; the receipt is on the Budget page.' }, q._id)
  expect(q.status).toBe('responded')
  expect(q.thread.at(-1)).toMatchObject({ from: 'sk' })
  expect(Notification.create.mock.calls[0][0]).toMatchObject({ type: 'BUDGET_ANSWER' })
  expect(String(Notification.create.mock.calls[0][0].user)).toBe(KAB._id)
  await run(ctrl.answerQuestion, TREAS, { action: 'resolve' }, q._id)
  expect(q.status).toBe('resolved')
})

test('the member can say it is answered, or follow up (which reopens it)', async () => {
  q.status = 'responded'
  await run(ctrl.followUp, KAB, { text: 'Which supplier was it?' }, q._id)
  expect(q.status).toBe('under_review')
  expect(q.thread.at(-1)).toMatchObject({ from: 'member', text: 'Which supplier was it?' })
  q.status = 'responded'
  await run(ctrl.followUp, KAB, { resolved: true }, q._id)
  expect(q.status).toBe('resolved')
})

test('another member cannot touch the question', async () => {
  q.status = 'responded'
  const res = await run(ctrl.followUp, { ...KAB, _id: '64f2000000000000000000ff' }, { resolved: true }, q._id)
  expect(res._status).toBe(404)
  expect(q.status).toBe('responded')
})

test('members list only their own questions; the ideas list leaves questions out', async () => {
  const find = jest.spyOn(Suggestion, 'find').mockReturnValue(chain([]))
  await run(ctrl.listQuestions, KAB)
  expect(find.mock.calls[0][0]).toEqual({ kind: 'question', suggestedBy: KAB._id })
  jest.spyOn(Suggestion, 'aggregate').mockResolvedValue([])
  await run(ctrl.listSuggestions, TREAS)
  expect(find.mock.calls[1][0]).toMatchObject({ kind: { $ne: 'question' } })
})

test('only the Chairperson and Treasurer answer; only KK members ask', () => {
  const { PERMISSIONS } = require('../config/permissions')
  expect(PERMISSIONS['questions.answer']).toEqual(['admin', 'sk_chairperson', 'sk_treasurer'])
  expect(PERMISSIONS['questions.ask']).toEqual(['kabataan'])
})
