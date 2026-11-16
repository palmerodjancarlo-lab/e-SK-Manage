// ============================================================
// File:    stripOperators.test.js
// Test:    NoSQL-injection guard — operator and dotted keys in a request are refused.
// ============================================================
require('./setup')
const httpMocks = require('node-mocks-http')
const { stripOperators } = require('../middleware/stripOperators')

const run = (body, params = {}) => {
  const req = httpMocks.createRequest({ body, params })
  const res = httpMocks.createResponse()
  const next = jest.fn()
  stripOperators(req, res, next)
  return { req, res, next }
}

test('a normal body passes untouched', () => {
  const { req, next } = run({ email: 'ana@gmail.com', items: [{ amount: 50, description: 'Balls' }] })
  expect(next).toHaveBeenCalled()
  expect(req.body.items[0].description).toBe('Balls')
})

test.each([
  [{ email: { $ne: null }, password: 'x' }],
  [{ filter: { 'role.$': 'admin' } }],
  [{ items: [{ amount: { $gt: 0 } }] }],
  [JSON.parse('{"__proto__": {"isAdmin": true}}')],
])('operator / dotted / prototype keys are refused: %j', (body) => {
  const { res, next } = run(body)
  expect(next).not.toHaveBeenCalled()
  expect(res.statusCode).toBe(400)
})

test('route params are checked too', () => {
  const { res, next } = run({}, { id: { $ne: '' } })
  expect(next).not.toHaveBeenCalled()
  expect(res.statusCode).toBe(400)
})
