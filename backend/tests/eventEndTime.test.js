// Test: an event may have an end time (groupmate review, 2026-11-29). It needs a start time, must
// come after it, and shows as a range wherever the time is written.
require('./setup')
const { endTimeError, timeRange } = require('../controllers/meetingController')

test('the end time is optional, but needs a start and must come after it', () => {
  expect(endTimeError('8:00 AM', '')).toBeNull()
  expect(endTimeError('8:00 AM', '11:30 AM')).toBeNull()
  expect(endTimeError('11:00 AM', '1:00 PM')).toBeNull()
  expect(endTimeError('', '11:00 AM')).toMatch(/start time/)
  expect(endTimeError('2:00 PM', '1:00 PM')).toMatch(/after the start/)
  expect(endTimeError('2:00 PM', '2:00 PM')).toMatch(/after the start/)
  expect(endTimeError('12:00 AM', '12:30 AM')).toBeNull() // just after midnight
})

test('the time shows as a range when there is an end time', () => {
  expect(timeRange({ time: '8:00 AM', endTime: '11:00 AM' })).toBe('8:00 AM – 11:00 AM')
  expect(timeRange({ time: '8:00 AM' })).toBe('8:00 AM')
  expect(timeRange({})).toBe('')
})
