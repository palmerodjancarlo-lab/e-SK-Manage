// utils/announcementTitle.js
// Announcements an event or a program posted before 2026-11-28 were saved as "Meeting: KK Assembly",
// "Event: …" or "New Program: Liga …". The category and the tile already say what it is, so the title
// is sent without that word.
// Stored records are not changed; this only cleans what is sent to the pages.
const PREFIX = {
  meeting: /^(Meeting|Workshop|Event|Seminar|Livelihood|Sports):\s+/,
  program: /^New Program:\s+/,
}

const cleanTitle = (a) => {
  const rx = a && PREFIX[a.sourceType]
  if (rx && typeof a.title === 'string') a.title = a.title.replace(rx, '')
  return a
}

module.exports = { cleanTitle, PREFIX }
