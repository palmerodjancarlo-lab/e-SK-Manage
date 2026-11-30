// Physical progress is worked out from the records (utils/progress.js), never typed in
jest.mock('../models/Project')
jest.mock('../models/Activity')
const { projectProgress, programProgress } = require('../utils/progress')
const { itemsFor } = require('../utils/reminders')

const acts = (...statuses) => statuses.map((status) => ({ status }))

describe('a project: completed activities ÷ its activities that are not cancelled', () => {
  test('2 of 4 completed is 50%, with the counts by status', () => {
    expect(projectProgress({ status: 'ongoing' }, acts('completed', 'completed', 'ongoing', 'planned')))
      .toEqual({ total: 4, completed: 2, ongoing: 1, upcoming: 1, cancelled: 0, drafts: 0, pct: 50 })
  })

  test('drafts waiting for the Chairperson are not counted yet', () => {
    const g = projectProgress({ status: 'ongoing' }, [{ status: 'completed' }, { status: 'planned', review: { state: 'pending' } }, { status: 'planned', review: { state: 'returned' } }])
    expect(g).toMatchObject({ total: 1, completed: 1, drafts: 2, pct: 100 })
  })

  test('cancelled activities are left out of the count', () => {
    const g = projectProgress({ status: 'ongoing' }, acts('completed', 'cancelled', 'planned'))
    expect(g).toMatchObject({ total: 2, completed: 1, cancelled: 1, pct: 50 })
  })

  test('one decimal place: 1 of 3 is 33.3%', () => {
    expect(projectProgress({}, acts('completed', 'ongoing', 'planned')).pct).toBe(33.3)
  })

  test('no activities: 100% only when the project was marked Completed', () => {
    expect(projectProgress({ status: 'planned' }, []).pct).toBe(0)
    expect(projectProgress({ status: 'completed' }, []).pct).toBe(100)
  })
})

describe('a program: its projects weighted by their allocated budget', () => {
  const proj = (status, allocatedBudget, pct) => ({ status, allocatedBudget, progress: { pct } })

  test('a ₱35,000 project at 50% and a ₱15,000 one at 100% make 65%, not the plain average 75%', () => {
    expect(programProgress({}, [proj('ongoing', 35000, 50), proj('completed', 15000, 100)]))
      .toMatchObject({ pct: 65, basis: 'budget', projects: 2, completedProjects: 1 })
  })

  test('cancelled projects are left out', () => {
    expect(programProgress({}, [proj('ongoing', 10000, 40), proj('cancelled', 90000, 0)]).pct).toBe(40)
  })

  test('no budgets yet: each project counts the same', () => {
    expect(programProgress({}, [proj('ongoing', 0, 20), proj('ongoing', 0, 60)])).toMatchObject({ pct: 40, basis: 'equal' })
  })

  test('no projects: verified milestones are used, else nothing to measure', () => {
    const milestones = [{ weight: 30, verifiedAt: new Date() }, { weight: 70, doneAt: new Date() }]
    expect(programProgress({ milestones }, [])).toMatchObject({ pct: 30, basis: 'milestones' })
    expect(programProgress({}, [])).toMatchObject({ pct: null, basis: 'none' })
  })
})

describe('the Chairperson is reminded of work that is behind', () => {
  const ctx = (late) => ({ now: Date.now(), year: 2026, budget: true, funds: 1, programs: 1, ids: 0, pickups: 0, ideas: 0, stages: [], soon: [], needMinutes: [], noReceipt: 0, late })

  test('a project past its end date, and activities that ended but are not marked', () => {
    const items = itemsFor({ role: 'sk_chairperson' }, ctx([
      { _id: 'j1', title: 'Basketball League', program: 'p1', programTitle: 'Sports', pastEnd: true, end: '2026-11-20', lateActivities: 2 },
      { _id: 'j2', title: 'Volleyball', program: 'p1', programTitle: 'Sports', pastEnd: false, lateActivities: 1 },
    ]))
    const a = items.find((i) => i.key === 'late:j1')
    expect(a).toMatchObject({ title: 'Past its end date: Basketball League', value: 3, link: '/admin/programs/p1/projects/j1' })
    expect(a.message).toMatch(/2 activities ended but are not marked Completed or cancelled/)
    expect(items.find((i) => i.key === 'late:j2')).toMatchObject({ title: 'Update the activities of Volleyball', value: 1 })
  })

  test('only the Chairperson, who sets their status', () => {
    const late = [{ _id: 'j1', title: 'X', program: 'p1', programTitle: 'P', pastEnd: true, end: '2026-11-20', lateActivities: 0 }]
    expect(itemsFor({ role: 'sk_secretary' }, ctx(late)).some((i) => i.key.startsWith('late:'))).toBe(false)
  })
})
