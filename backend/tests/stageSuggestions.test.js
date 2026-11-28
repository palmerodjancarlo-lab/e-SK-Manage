// The system tracks each PPA's stage and suggests the next one; the Chairperson confirms.
const { suggestStage } = require('../utils/stageSuggestions')

const day = (offset) => new Date(Date.now() + offset * 864e5)
const doc = [{ name: 'SK Resolution No. 3', url: 'https://example.invalid/r.pdf' }]

describe('stage suggestions', () => {
  test('a Proposed PPA with its supporting document is ready to approve (Ongoing)', () => {
    expect(suggestStage({ status: 'proposed', documents: doc })).toEqual(expect.objectContaining({ to: 'ongoing' }))
    expect(suggestStage({ status: 'planned', documents: doc })).toEqual(expect.objectContaining({ to: 'ongoing' })) // older word
  })

  test('a Proposed PPA without a document is not suggested, unless its start date passed (attention only)', () => {
    expect(suggestStage({ status: 'proposed', startDate: day(5) })).toBeNull()
    const s = suggestStage({ status: 'proposed', startDate: day(-2) })
    expect(s.to).toBe('')
    expect(s.reason).toMatch(/start date .* has passed/)
  })

  test('an Ongoing PPA is suggested Completed only after its end date', () => {
    expect(suggestStage({ status: 'ongoing', endDate: day(3) })).toBeNull()
    expect(suggestStage({ status: 'ongoing', endDate: day(0) })).toBeNull() // the last day itself is still on
    expect(suggestStage({ status: 'ongoing' })).toBeNull()                  // no end date: never guessed
    const s = suggestStage({ status: 'ongoing', endDate: day(-1) })
    expect(s.to).toBe('implemented')
    expect(s.note).toMatch(/Marked Completed: its end date/)
  })

  test('a Completed PPA is suggested Liquidated only when no expense is waiting', () => {
    expect(suggestStage({ status: 'implemented' }, 2)).toBeNull()
    expect(suggestStage({ status: 'implemented' }, 0)).toEqual(expect.objectContaining({ to: 'liquidated' }))
    expect(suggestStage({ status: 'completed' }, 0)).toEqual(expect.objectContaining({ to: 'liquidated' })) // older word
  })

  test('Liquidated and Cancelled PPAs need nothing', () => {
    expect(suggestStage({ status: 'liquidated', endDate: day(-30) })).toBeNull()
    expect(suggestStage({ status: 'cancelled', documents: doc, endDate: day(-30) })).toBeNull()
  })
})
