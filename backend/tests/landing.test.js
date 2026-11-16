// ============================================================
// File:    landing.test.js
// Test:    The SK Chairperson's landing page editor — what may be saved, how saved content
//          merges over the defaults, and that every change is audit-logged.
// ============================================================

require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/Setting')
jest.mock('../models/AuditLog')
const Setting = require('../models/Setting')
const AuditLog = require('../models/AuditLog')
const { DEFAULT_LANDING, mergeLanding, sanitizeLanding } = require('../config/landingDefaults')
const { getLanding, updateLanding, resetLanding } = require('../controllers/settingController')

const head = { _id: '64b0000000000000000000c1', role: 'sk_chairperson', firstName: 'Jhustin', lastName: 'Rodil' }
const makeRes = () => {
  const res = httpMocks.createResponse()
  res.json = jest.fn((d) => { res._json = d; return res })
  res.status = jest.fn((c) => { res._status = c; return res })
  return res
}
const doc = (landing = null) => ({ key: 'site', landing, save: jest.fn().mockResolvedValue(true), markModified: jest.fn() })

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
})

describe('sanitizeLanding', () => {
  test('keeps only known fields, trimmed and capped', () => {
    const { value } = sanitizeLanding({ hero: { headline: '  Para sa kabataan  ', subtitle: 'x'.repeat(2000), evil: '<script>' }, other: { a: 1 } })
    expect(value.hero.headline).toBe('Para sa kabataan')
    expect(value.hero.subtitle).toHaveLength(600)
    expect(value.hero.evil).toBeUndefined()
    expect(value.other).toBeUndefined()
  })

  test('the background photo must be an https link; shading is held to 0–90', () => {
    expect(sanitizeLanding({ hero: { image: 'javascript:alert(1)' } }).error).toMatch(/photo/)
    expect(sanitizeLanding({ hero: { image: 'https://res.cloudinary.com/x/hero.jpg', overlay: 140 } }).value.hero).toEqual({ image: 'https://res.cloudinary.com/x/hero.jpg', overlay: 90 })
    expect(sanitizeLanding({ hero: { image: '' } }).value.hero.image).toBe('')
  })

  test('sections can be hidden; lists are cleaned and capped', () => {
    const { value } = sanitizeLanding({
      council: { show: false },
      history: { paragraphs: ['One', '', '  Two  '], timeline: [{ year: '2026', name: 'New council', note: '' }, { year: '', name: '' }] },
      join: { perks: Array.from({ length: 12 }, (_, i) => `Perk ${i}`) },
    })
    expect(value.council.show).toBe(false)
    expect(value.history.paragraphs).toEqual(['One', 'Two'])
    expect(value.history.timeline).toEqual([{ year: '2026', name: 'New council', note: '' }])
    expect(value.join.perks).toHaveLength(8)
  })
})

describe('mergeLanding', () => {
  test('nothing saved → the defaults', () => {
    expect(mergeLanding(null)).toEqual(DEFAULT_LANDING)
  })
  test('saved parts replace the defaults; empty text falls back; the timeline may be emptied', () => {
    const m = mergeLanding({ hero: { headline: 'Bagong umaga', subtitle: '   ' }, history: { timeline: [] } })
    expect(m.hero.headline).toBe('Bagong umaga')
    expect(m.hero.subtitle).toBe(DEFAULT_LANDING.hero.subtitle)
    expect(m.history.timeline).toEqual([])
    expect(m.history.paragraphs).toEqual(DEFAULT_LANDING.history.paragraphs)
  })
})

describe('landing endpoints', () => {
  test('anyone can read the landing content', async () => {
    Setting.findOne = jest.fn().mockResolvedValue(doc({ hero: { headline: 'Hello Tawiran' } }))
    const res = makeRes()
    await getLanding(httpMocks.createRequest(), res)
    expect(res._json.landing.hero.headline).toBe('Hello Tawiran')
    expect(res._json.edited).toBe(true)
  })

  test('saving merges into what was saved before and is audit-logged', async () => {
    const d = doc({ hero: { headline: 'Old headline' } })
    Setting.findOne = jest.fn().mockResolvedValue(d)
    const res = makeRes()
    await updateLanding(httpMocks.createRequest({ user: head, body: { landing: { hero: { subtitle: 'New line' }, council: { show: false } } } }), res)
    expect(res._status).toBeUndefined()
    expect(d.landing.hero.headline).toBe('Old headline')
    expect(d.landing.hero.subtitle).toBe('New line')
    expect(d.landing.council.show).toBe(false)
    expect(d.save).toHaveBeenCalled()
    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'UPDATE_LANDING', details: expect.stringContaining('hero') }))
  })

  test('a bad photo link is refused before anything is saved', async () => {
    const d = doc()
    Setting.findOne = jest.fn().mockResolvedValue(d)
    const res = makeRes()
    await updateLanding(httpMocks.createRequest({ user: head, body: { landing: { hero: { image: 'http://insecure/x.jpg' } } } }), res)
    expect(res._status).toBe(400)
    expect(d.save).not.toHaveBeenCalled()
  })

  test('reset goes back to the defaults and is audit-logged', async () => {
    const d = doc({ hero: { headline: 'Custom' } })
    Setting.findOne = jest.fn().mockResolvedValue(d)
    const res = makeRes()
    await resetLanding(httpMocks.createRequest({ user: head }), res)
    expect(d.landing).toBeNull()
    expect(res._json.landing).toEqual(DEFAULT_LANDING)
    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'RESET_LANDING' }))
  })
})
