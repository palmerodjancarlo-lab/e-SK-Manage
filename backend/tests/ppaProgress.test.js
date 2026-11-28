// Test: PPA management (Phase 3). Status history on programs, projects and activities (F-31);
// projects/activities can't run ahead of their program's stage; physical progress from verified
// milestones only (never from money); the official responsible for a PPA can update it (F-24);
// project and activity amounts stay within their parent (F-22).
require('./setup')
const httpMocks = require('node-mocks-http')
jest.mock('../models/AuditLog')
jest.mock('../models/Notification')
const AuditLog = require('../models/AuditLog')
const Notification = require('../models/Notification')
const Program = require('../models/Program')
const Project = require('../models/Project')
const Activity = require('../models/Activity')
const Committee = require('../models/Committee')
const User = require('../models/User')
const { runAs } = require('../utils/auditFields')
const ctrl = require('../controllers/programController')

const oid = (n) => `64c00000000000000000${String(n).padStart(4, '0')}`
const chair = { _id: oid(1), firstName: 'Ana', lastName: 'Cruz', role: 'sk_chairperson' }
const sec = { _id: oid(2), firstName: 'Carla', lastName: 'Diaz', role: 'sk_secretary' }
const treas = { _id: oid(3), firstName: 'Ben', lastName: 'Lopez', role: 'sk_treasurer' }
const kag = { _id: oid(4), firstName: 'Dan', lastName: 'Reyes', role: 'sk_kagawad' }
const makeReq = (user, body = {}, params = {}) => httpMocks.createRequest({ user, body, params })
const makeRes = () => { const r = httpMocks.createResponse(); r.json = jest.fn((d) => { r._json = d; return r }); r.status = jest.fn((c) => { r._status = c; return r }); return r }

// Run the model's real save hooks without a database
const runSaveHooks = async (doc) => {
  await doc.constructor.schema.s.hooks.execPre('save', doc, [{}])
  doc.isNew = false; doc.$__reset() // what a real save does afterwards
}
// A real Program document whose save() does not touch a database
const program = (extra = {}) => {
  const p = new Program({ title: 'Liga ng Kabataan', status: 'ongoing', createdBy: chair._id, personResponsible: 'Committee on Sports', budget: { mooe: 20000 }, totalBudget: 20000, ...extra })
  p.save = jest.fn().mockResolvedValue(p)
  return p
}
const serve = (p) => {
  Program.findById = jest.fn(() => { const q = Promise.resolve(p); q.populate = () => Promise.resolve(p); q.select = () => ({ lean: () => Promise.resolve(p) }); return q })
}

beforeEach(() => {
  jest.clearAllMocks()
  AuditLog.create = jest.fn().mockResolvedValue({})
  Notification.insertMany = jest.fn().mockResolvedValue([])
  Notification.create = jest.fn().mockResolvedValue({})
  User.find = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve([{ _id: chair._id }]) }) }))
  Committee.exists = jest.fn().mockResolvedValue(null)
})

describe('status history', () => {
  test('a new record starts its history; each real change is added with who and why', async () => {
    await runAs(chair._id, async () => {
      const p = new Program({ title: 'Clean-up drive', status: 'proposed', createdBy: chair._id })
      await runSaveHooks(p)
      expect(p.statusHistory.map((h) => [h.from, h.to])).toEqual([['', 'proposed']])
      p.status = 'ongoing'
      p.$locals.statusReason = 'SK Resolution No. 7 attached'
      await runSaveHooks(p)
      expect(p.statusHistory).toHaveLength(2)
      expect(p.statusHistory[1]).toMatchObject({ from: 'proposed', to: 'ongoing', reason: 'SK Resolution No. 7 attached' })
      expect(String(p.statusHistory[1].by)).toBe(chair._id)
    })
  })

  test('saving without a status change adds nothing; old words for the same stage are not a change', async () => {
    const p = new Program({ title: 'Old program', status: 'planned', createdBy: chair._id })
    await runSaveHooks(p)
    p.title = 'Old program (renamed)'
    await runSaveHooks(p)
    p.status = 'proposed' // planned and proposed are the same stage
    await runSaveHooks(p)
    expect(p.statusHistory).toHaveLength(1)
  })

  test('projects and activities keep a status history too', () => {
    expect(Project.schema.path('statusHistory')).toBeDefined()
    expect(Activity.schema.path('statusHistory')).toBeDefined()
  })

  test('removing a progress update does not remove the stage history', () => {
    // the history is a separate list; deleteProgressUpdate only touches progressUpdates
    const src = require('fs').readFileSync(require.resolve('../controllers/programController.js'), 'utf8')
    const fn = src.slice(src.indexOf('const deleteProgressUpdate'), src.indexOf('const addDocument'))
    expect(fn).not.toMatch(/statusHistory/)
  })

  test('project status changes go through save(), so the history cannot be skipped', () => {
    const src = require('fs').readFileSync(require.resolve('../controllers/programController.js'), 'utf8')
    expect(src).not.toMatch(/Project\.findByIdAndUpdate\(req\.params\.id/)
  })
})

describe('projects and activities follow their program', () => {
  test('nothing is Ongoing or Completed while the program is Proposed or Cancelled', () => {
    expect(ctrl.statusError({ title: 'X', status: 'proposed' }, 'ongoing')).toMatch(/still Proposed/)
    expect(ctrl.statusError({ title: 'X', status: 'planned' }, 'completed')).toMatch(/still Proposed/)
    expect(ctrl.statusError({ title: 'X', status: 'cancelled' }, 'completed')).toMatch(/cancelled/)
    expect(ctrl.statusError({ title: 'X', status: 'ongoing' }, 'ongoing')).toBeNull()
    expect(ctrl.statusError({ title: 'X', status: 'proposed' }, 'planned')).toBeNull()
    expect(ctrl.statusError({ title: 'X', status: 'cancelled' }, 'cancelled')).toBeNull()
  })

  test('the project form refuses it and nothing is saved', async () => {
    const proj = new Project({ program: oid(50), title: 'Elimination games', status: 'planned', createdBy: chair._id })
    proj.save = jest.fn()
    Project.findById = jest.fn().mockResolvedValue(proj)
    Program.findById = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve({ title: 'Liga', status: 'proposed' }) }) }))
    const res = makeRes()
    await ctrl.updateProject(makeReq(chair, { status: 'ongoing' }, { id: oid(60) }), res)
    expect(res._status).toBe(400)
    expect(proj.save).not.toHaveBeenCalled()
  })
})

describe('physical progress: milestones', () => {
  const plan = [{ title: 'Venue and referees booked', weight: 20 }, { title: 'Elimination games', weight: 50 }, { title: 'Finals and awarding', weight: 30 }]

  test('the weights must total exactly 100%', async () => {
    const p = program(); serve(p)
    const res = makeRes()
    await ctrl.saveMilestones(makeReq(chair, { milestones: [{ title: 'A', weight: 60 }, { title: 'B', weight: 30 }] }, { id: oid(9) }), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/90%/)
    expect(p.save).not.toHaveBeenCalled()
  })

  test('only the Chairperson or the Secretary plans them', async () => {
    const p = program(); serve(p)
    const res = makeRes()
    await ctrl.saveMilestones(makeReq(kag, { milestones: plan }, { id: oid(9) }), res)
    expect(res._status).toBe(403)
  })

  test('report with evidence → Chairperson verifies → progress counts only verified weights', async () => {
    const p = program(); serve(p)
    let res = makeRes()
    await ctrl.saveMilestones(makeReq(sec, { milestones: plan }, { id: oid(9) }), res)
    expect(res._status).toBeUndefined()
    expect(ctrl.physicalProgress(p)).toBe(0)
    const [m1, m2] = p.milestones

    res = makeRes() // evidence is required
    await ctrl.reportMilestone(makeReq(sec, { evidence: 'done' }, { id: oid(9), mid: String(m1._id) }), res)
    expect(res._status).toBe(400)

    res = makeRes()
    await ctrl.reportMilestone(makeReq(sec, { evidence: 'Contract with the court owner signed 3 Mar' }, { id: oid(9), mid: String(m1._id) }), res)
    expect(res._status).toBeUndefined()
    expect(ctrl.physicalProgress(p)).toBe(0) // reported, not yet verified

    res = makeRes()
    await ctrl.verifyMilestone(makeReq(chair, { decision: 'verify' }, { id: oid(9), mid: String(m1._id) }), res)
    expect(ctrl.physicalProgress(p)).toBe(20)

    res = makeRes()
    await ctrl.reportMilestone(makeReq(sec, { evidence: 'Score sheets of all 12 games attached' }, { id: oid(9), mid: String(m2._id) }), res)
    res = makeRes()
    await ctrl.verifyMilestone(makeReq(chair, { decision: 'return', reason: 'Only 8 score sheets are attached' }, { id: oid(9), mid: String(m2._id) }), res)
    expect(m2.doneAt).toBeNull()
    expect(m2.returnedReason).toMatch(/8 score sheets/)
    expect(ctrl.physicalProgress(p)).toBe(20)
    expect(AuditLog.create.mock.calls.map((c) => c[0].action)).toEqual(['PLAN_MILESTONES', 'REPORT_MILESTONE', 'VERIFY_MILESTONE', 'REPORT_MILESTONE', 'RETURN_MILESTONE'])
  })

  test('a verified milestone keeps its name and weight in later plans', async () => {
    const p = program(); serve(p)
    await ctrl.saveMilestones(makeReq(chair, { milestones: plan }, { id: oid(9) }), makeRes())
    Object.assign(p.milestones[0], { doneAt: new Date(), verifiedAt: new Date() })
    const res = makeRes()
    const changed = p.milestones.map((m, i) => ({ _id: String(m._id), title: m.title, weight: i === 0 ? 10 : i === 1 ? 60 : 30 }))
    await ctrl.saveMilestones(makeReq(chair, { milestones: changed }, { id: oid(9) }), res)
    expect(res._status).toBe(409)
  })

  test('progress is never computed from money', () => {
    const p = program({ totalProjectCost: 20000 })
    expect(ctrl.physicalProgress(p)).toBe(0)
  })

  test('milestones are reported only while the program is under way', async () => {
    const p = program({ status: 'proposed' }); serve(p)
    await ctrl.saveMilestones(makeReq(chair, { milestones: plan }, { id: oid(9) }), makeRes())
    const res = makeRes()
    await ctrl.reportMilestone(makeReq(chair, { evidence: 'Venue reserved for March' }, { id: oid(9), mid: String(p.milestones[0]._id) }), res)
    expect(res._status).toBe(400)
  })
})

describe('the official responsible for a PPA can update it (F-24)', () => {
  const post = async (user, personResponsible) => {
    const p = program({ personResponsible }); serve(p)
    const res = makeRes()
    await ctrl.addProgressUpdate(makeReq(user, { note: 'Registration of teams opened.' }, { id: oid(9) }), res)
    return res._status
  }
  test('the Treasurer, when named responsible', async () => {
    expect(await post(treas, 'SK Treasurer')).toBe(201)
    expect(await post(treas, 'Committee on Sports')).toBe(403)
  })
  test('an SK Member, when "SK Member" is responsible or they head the committee', async () => {
    expect(await post(kag, 'SK Member')).toBe(201)
    expect(await post(kag, 'Committee on Health')).toBe(403)
    Committee.exists = jest.fn().mockResolvedValue({ _id: oid(70) })
    expect(await post(kag, 'Committee on Health')).toBe(201)
  })
})

describe('project and activity amounts stay within their parent (F-22)', () => {
  test('a project cannot be allocated more than what is left of the program', async () => {
    const p = { _id: oid(9), title: 'Liga', status: 'ongoing', budget: { mooe: 20000 }, totalBudget: 20000 }
    Program.findById = jest.fn().mockResolvedValue(p)
    Project.find = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve([{ allocatedBudget: 15000 }]) }) }))
    Project.create = jest.fn()
    const res = makeRes()
    await ctrl.createProject(makeReq(chair, { title: 'Finals', allocatedBudget: 6000 }, { programId: oid(9) }), res)
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/only ₱5,000\.00 is left/)
    expect(Project.create).not.toHaveBeenCalled()
  })
})

// The panel: a status only moves forward — never back to an earlier one
describe('statuses only move forward', () => {
  const { backwardStage, backwardStatus } = require('../controllers/programController')
  test('programs: Proposed → Ongoing → Completed → Liquidated, skipping ahead allowed', () => {
    expect(backwardStage('proposed', 'ongoing')).toBeNull()
    expect(backwardStage('ongoing', 'liquidated')).toBeNull()
    expect(backwardStage('ongoing', 'ongoing')).toBeNull()
    expect(backwardStage('ongoing', 'proposed')).toMatch(/can’t go back to Proposed/)
    expect(backwardStage('implemented', 'ongoing')).toMatch(/already Completed/)
    expect(backwardStage('liquidated', 'implemented')).toMatch(/can’t go back/)
  })
  test('programs: cancelled only while Proposed or Ongoing, and it stays cancelled', () => {
    expect(backwardStage('proposed', 'cancelled')).toBeNull()
    expect(backwardStage('ongoing', 'cancelled')).toBeNull()
    expect(backwardStage('implemented', 'cancelled')).toMatch(/can’t be cancelled/)
    expect(backwardStage('cancelled', 'ongoing')).toMatch(/cancelled/)
  })
  test('projects and activities: the same, with their own words', () => {
    expect(backwardStatus('planned', 'completed')).toBeNull()
    expect(backwardStatus('completed', 'ongoing')).toMatch(/already Completed/)
    expect(backwardStatus('ongoing', 'planned')).toMatch(/can’t go back to Proposed/)
    expect(backwardStatus('completed', 'cancelled')).toMatch(/can’t be cancelled/)
    expect(backwardStatus('cancelled', 'planned')).toMatch(/can’t change/)
  })
})

// The Chairperson corrects a stage set by mistake, with a reason; no one else can move it back
describe('correcting a stage set by mistake', () => {
  beforeEach(() => {
    const Announcement = require('../models/Announcement')
    Announcement.exists = jest.fn().mockResolvedValue(true)
    Announcement.create = jest.fn().mockResolvedValue({})
    Announcement.updateMany = jest.fn().mockResolvedValue({})
  })
  const back = async (user, body) => {
    const p = program({ status: 'implemented' }); await runSaveHooks(p); serve(p) // an existing, saved program
    const res = makeRes()
    await ctrl.addProgressUpdate(makeReq(user, { status: 'ongoing', ...body }, { id: oid(9) }), res)
    return { res, p }
  }
  test('without “correction” even the Chairperson can’t move it back', async () => {
    const { res, p } = await back(chair, { note: 'Back to ongoing please.' })
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/can correct it, with a reason/)
    expect(p.status).toBe('implemented')
  })
  test('the Chairperson’s correction needs a reason of 10 characters', async () => {
    const { res } = await back(chair, { note: 'oops', correction: true })
    expect(res._status).toBe(400)
    expect(res._json.message).toMatch(/at least 10 characters/)
  })
  test('with a reason it moves back, kept as a correction in the history and the Audit Logs', async () => {
    const { res, p } = await back(chair, { note: 'Marked Completed by mistake; the finals are next week.', correction: true })
    expect(res._status).toBe(201)
    expect(p.status).toBe('ongoing')
    await runSaveHooks(p)
    expect(p.statusHistory.at(-1)).toMatchObject({ from: 'implemented', to: 'ongoing' })
    expect(p.statusHistory.at(-1).reason).toMatch(/^Correction: Marked Completed by mistake/)
    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'CORRECT_PROGRAM_STAGE' }))
  })
  test('an officer can’t correct, even when asking with “correction”', async () => {
    const { res, p } = await back(sec, { note: 'Marked Completed by mistake; the finals are next week.', correction: true })
    expect(res._status).toBe(400)
    expect(p.stageRequest?.to).toBeFalsy()
  })
})
