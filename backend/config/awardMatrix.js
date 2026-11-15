// config/awardMatrix.js
// "Aktibong Kabataan: KK Member Incentive and Reward Program" — the SK's point matrix.
// Points are earned per activity at a fixed value, they only add up (never spent), and
// the year's total places a member in a recognition level. A member must attend at
// least one KK Assembly in the year to qualify for any recognition.

// event: true = can be set on an event/activity and earned by attendance (QR or marked
// present). The rest are given by an officer with a written reason.
const CRITERIA = [
  { key: 'kk_assembly', label: 'KK Assembly Attendance', points: 30, per: 'assembly', event: true,
    description: 'Attendance in the official KK Assembly',
    verification: 'Signed attendance sheet', responsible: 'SK Secretary' },
  { key: 'sk_program', label: 'Participation in SK Programs/Projects', points: 15, per: 'activity', event: true,
    description: 'Participation in every SK-led program or activity',
    verification: 'Activity attendance sheet', responsible: 'Assigned SK Committee' },
  { key: 'volunteerism', label: 'Volunteerism and Community Service', points: 10, per: 'activity', event: true,
    description: 'Participation in clean-up drives, outreach, and community services',
    verification: 'Volunteer participation record', responsible: 'SK Committee' },
  { key: 'consultation', label: 'Youth Consultation and Engagement', points: 10, per: 'activity', event: true,
    description: 'Participation in consultations, planning sessions, and youth discussions',
    verification: 'Consultation attendance', responsible: 'SK Secretary' },
  { key: 'active_participation', label: 'Active Participation', points: 5, per: 'activity', event: false,
    description: 'Demonstrated cooperation, contribution, and active involvement',
    verification: 'Activity documentation', responsible: 'SK Officials' },
  { key: 'leadership', label: 'Leadership and Initiative', points: 10, per: 'accomplishment', event: false,
    description: 'Demonstrated leadership or initiated an activity benefiting the community',
    verification: 'Accomplishment report', responsible: 'SK Chairperson / Committee' },
]

// Highest first. `recognition` is the default wording; the SK can reword it (Setting.recognition).
const LEVELS = [
  { key: 'platinum', label: 'Platinum KK Member', min: 100, recognition: 'Major Incentive / Special Recognition' },
  { key: 'gold',     label: 'Gold KK Member',     min: 75,  recognition: 'Cash or Non-Cash Incentive' },
  { key: 'silver',   label: 'Silver KK Member',   min: 50,  recognition: 'Certificate and Token' },
  { key: 'bronze',   label: 'Bronze KK Member',   min: 30,  recognition: 'Certificate of Recognition' },
]

const ASSEMBLY = 'kk_assembly'
const DEFAULT_EVENT_CRITERION = 'sk_program'
const KEYS = CRITERIA.map((c) => c.key)
const EVENT_KEYS = CRITERIA.filter((c) => c.event).map((c) => c.key)

const criterionOf = (key) => CRITERIA.find((c) => c.key === key) || null
const pointsFor = (key) => criterionOf(key)?.points || 0
// What an event is worth: its criterion, or the default for older events without one
const eventCriterion = (key) => (EVENT_KEYS.includes(key) ? key : DEFAULT_EVENT_CRITERION)

const levelFor = (total) => LEVELS.find((l) => total >= l.min) || null
const nextLevelFor = (total) => [...LEVELS].reverse().find((l) => total < l.min) || null

// The member's standing for the period.
// qualified = has the points for a level AND attended a KK Assembly.
const classify = (total, attendedAssembly) => {
  const level = levelFor(total)
  const next = nextLevelFor(total)
  return {
    total,
    attendedAssembly: !!attendedAssembly,
    level: level ? level.key : null,
    levelLabel: level ? level.label : 'Non-Qualifying',
    qualified: !!level && !!attendedAssembly,
    next: next ? { key: next.key, label: next.label, min: next.min, need: next.min - total } : null,
  }
}

// Evaluation period = the calendar year, Philippine time
const currentYear = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', year: 'numeric' }).format(new Date()))
const periodOf = (year) => ({
  start: new Date(`${year}-01-01T00:00:00+08:00`),
  end:   new Date(`${year}-12-31T23:59:59.999+08:00`),
})
const parseYear = (v) => {
  const y = Number(v)
  return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : currentYear()
}

module.exports = {
  CRITERIA, LEVELS, KEYS, EVENT_KEYS, ASSEMBLY, DEFAULT_EVENT_CRITERION,
  criterionOf, pointsFor, eventCriterion, levelFor, nextLevelFor, classify,
  currentYear, periodOf, parseYear,
}
