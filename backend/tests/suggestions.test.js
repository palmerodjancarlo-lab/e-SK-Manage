// Test: suggestions from KK members and officials, reviewed by the SK Chairperson
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Suggestion')
jest.mock('../models/Program')
jest.mock('../models/Notification')
jest.mock('../models/AuditLog')
jest.mock('../models/User')
const Suggestion = require('../models/Suggestion')
const Program = require('../models/Program')
const Notification = require('../models/Notification')
const AuditLog = require('../models/AuditLog')
const User = require('../models/User')
const { createSuggestion, reviewSuggestion } = require('../controllers/suggestionController')

const member = { _id: 'k1', firstName: 'Juan', lastName: 'Santos', role: 'kabataan', idVerified: true }
const chair = { _id: 'c1', firstName: 'Head', lastName: 'Chair', role: 'sk_chairperson' }
const makeReq = (body, user, params = {}) => httpMocks.createRequest({ body, user, params })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }
const idea = { kind: 'project', title: 'Basketball clinic', details: 'A free clinic for kids on Saturdays.', category: 'Sports', estimatedCost: '5000' }

beforeEach(() => {
  jest.clearAllMocks()
  Suggestion.KINDS = ['project', 'budget']; Suggestion.STATUSES = ['pending', 'approved', 'declined']
  AuditLog.create = jest.fn().mockResolvedValue({}); Notification.create = jest.fn().mockResolvedValue({})
  Suggestion.countDocuments = jest.fn().mockResolvedValue(0)
  Suggestion.create = jest.fn().mockImplementation(async (d) => ({ _id: 's1', ...d }))
  User.findById = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve({ role: 'kabataan' }) }) }))
})

test('a verified member sends a project idea', async () => {
  const res = makeRes()
  await createSuggestion(makeReq(idea, member), res)
  expect(res._status).toBe(201)
  expect(Suggestion.create).toHaveBeenCalledWith(expect.objectContaining({ kind: 'project', title: 'Basketball clinic', estimatedCost: 5000, suggestedBy: 'k1' }))
})

test('only project ideas can be suggested — a budget suggestion is refused', async () => {
  const res = makeRes()
  await createSuggestion(makeReq({ ...idea, kind: 'budget' }, member), res)
  expect(res._status).toBe(400)
  expect(res._json.message).toMatch(/Only project ideas/)
  expect(Suggestion.create).not.toHaveBeenCalled()
})

test('an idea sent without a kind is saved as a project idea', async () => {
  const { kind, ...noKind } = idea
  const res = makeRes()
  await createSuggestion(makeReq(noKind, member), res)
  expect(res._status).toBe(201)
  expect(Suggestion.create).toHaveBeenCalledWith(expect.objectContaining({ kind: 'project' }))
})

test('an unverified member can’t suggest yet', async () => {
  const res = makeRes()
  await createSuggestion(makeReq(idea, { ...member, idVerified: false }), res)
  expect(res._status).toBe(403)
})

test('too many waiting suggestions are refused', async () => {
  Suggestion.countDocuments = jest.fn().mockResolvedValue(5)
  const res = makeRes()
  await createSuggestion(makeReq(idea, member), res)
  expect(res._status).toBe(400)
})

const pending = (over = {}) => ({ _id: 's1', kind: 'project', title: 'Basketball clinic', details: 'A free clinic.', category: 'Sports', status: 'pending', suggestedBy: 'k1', save: jest.fn().mockResolvedValue(), ...over })
const ID = '64b0000000000000000000f1'

test('the Chairperson approves and starts a Proposed PPA; the member is told', async () => {
  const s = pending()
  Suggestion.findById = jest.fn().mockResolvedValue(s)
  Program.create = jest.fn().mockImplementation(async (d) => ({ _id: 'p9', ...d }))
  const res = makeRes()
  await reviewSuggestion(makeReq({ decision: 'approve', response: 'Thank you!', createPpa: true }, chair, { id: ID }), res)
  expect(Program.create).toHaveBeenCalledWith(expect.objectContaining({ title: 'Basketball clinic', status: 'proposed', categoryOther: 'Sports' }))
  expect(s.status).toBe('approved')
  expect(s.createdProgram).toBe('p9')
  expect(Notification.create).toHaveBeenCalledWith(expect.objectContaining({ user: 'k1', type: 'SUGGESTION_APPROVED', link: '/kabataan/suggestions' }))
})

test('declining needs a reason, and an answered suggestion can’t be answered again', async () => {
  Suggestion.findById = jest.fn().mockResolvedValue(pending())
  let res = makeRes()
  await reviewSuggestion(makeReq({ decision: 'decline', response: '' }, chair, { id: ID }), res)
  expect(res._status).toBe(400)
  Suggestion.findById = jest.fn().mockResolvedValue(pending({ status: 'approved' }))
  res = makeRes()
  await reviewSuggestion(makeReq({ decision: 'approve' }, chair, { id: ID }), res)
  expect(res._status).toBe(400)
})
