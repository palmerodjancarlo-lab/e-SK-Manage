// config/lists.js
// The lists the SK keeps itself in Administration → Maintenance (the pre-defense panel: "is it in a
// maintenance by the admin? … so it can be added to"). Each list starts with these items.
//   locked — items the system itself relies on (auto-made announcements, the default category);
//            they can't be renamed, hidden or removed
//   uses   — where the names are stored: [model, field, isArray]. A rename carries over to these
//            records, and an item still in use can only be hidden, not removed.
const { SITIOS } = require('./barangay')
const { BENEFICIARY_GROUPS } = require('./budget')

const LISTS = {
  beneficiaryGroups: {
    label: 'Beneficiary groups',
    help: 'Who a program or project is for. Shown as checkboxes on the program and project forms and to KK members.',
    defaults: BENEFICIARY_GROUPS,
    locked: [],
    uses: [['Program', 'beneficiaryGroups', true], ['Project', 'beneficiaryGroups', true]],
  },
  programCategories: {
    label: 'Program categories',
    help: 'The category of a program (PPA). Used on the program form, the filters, the reports and the members’ pages.',
    defaults: ['Youth Development', 'Health', 'Livelihood', 'Education', 'Environment', 'Sports', 'Peace and Order', 'Other'],
    locked: ['Other'], // "Other" lets the SK type its own wording
    uses: [['Program', 'category']],
  },
  activityTypes: {
    label: 'Activity types',
    help: 'The type of an activity inside a project.',
    defaults: ['Meeting', 'Workshop', 'Community Service', 'Training', 'Sports', 'Health', 'Livelihood', 'Other'],
    locked: ['Other'],
    uses: [['Activity', 'type']],
  },
  eventTypes: {
    label: 'Event types',
    help: 'The type of a meeting or event in Meetings & Events.',
    defaults: ['Meeting', 'Workshop', 'Event', 'Seminar', 'Livelihood', 'Sports'],
    locked: ['Meeting'], // the default type
    uses: [['Meeting', 'type']],
  },
  announcementCategories: {
    label: 'Announcement categories',
    help: 'The category of an announcement. Events, Programs and History are made by the system itself.',
    defaults: ['General', 'Sports', 'Suggestion', 'Events', 'Programs', 'Opportunities', 'Reminder', 'History'],
    locked: ['General', 'Events', 'Programs', 'History'],
    uses: [['Announcement', 'category']],
  },
  sitios: {
    label: 'Sitios',
    help: 'The sitios of Barangay Tawiran: registration, members’ addresses, and who can join an event or program.',
    defaults: SITIOS,
    locked: [],
    uses: [['User', 'purok'], ['Meeting', 'sitios', true], ['Program', 'sitios', true]],
  },
}

// Announcement categories officers choose when posting (the others are made by the system)
const SYSTEM_ANNOUNCEMENT_CATEGORIES = ['Programs', 'History']

module.exports = { LISTS, SYSTEM_ANNOUNCEMENT_CATEGORIES }
