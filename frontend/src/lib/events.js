// Shared look for meetings & events across the Head Console, SK Console and Kabataan portal.

// Badge colours per event type (text always passes AA on its tint, light and dark)
export const EVENT_TYPE_STYLE = {
  Meeting: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300',
  Workshop: 'bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-300',
  Event: 'bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300',
  Seminar: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  Livelihood: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
  Sports: 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300',
};
export const eventTypeClass = (type) => EVENT_TYPE_STYLE[type] || 'bg-surface2 text-muted';

// An event still counts as "upcoming" for a few hours after its start time
export const EVENT_GRACE_MS = 3 * 3600e3;
export const isPastEvent = (m, now) => new Date(m.date).getTime() < now - EVENT_GRACE_MS;

// "8:00 AM – 11:00 AM" when the event has an end time
export const timeRange = (m) => (m?.time ? (m.endTime ? `${m.time} – ${m.endTime}` : m.time) : '');
export const eventTime = (m) =>
  timeRange(m) || new Date(m.date).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });

// "9:00 AM", "9am", "14:30", "2 pm" → { h, m } (24-hour), or null if it can't be read
export const parseTimeText = (text) => {
  const t = String(text || '').trim().toLowerCase().replace(/\./g, '');
  const m = t.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm|nn|n)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  const ap = m[3];
  if (min > 59 || h > 23 || (ap && (h < 1 || h > 12))) return null;
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  return { h, m: min };
};

const pad2 = (n) => String(n).padStart(2, '0');
// Saved time text ("9:00 AM") → the value a time picker understands ("09:00"), or ''
export const timeInputOf = (text) => { const t = parseTimeText(text); return t ? `${pad2(t.h)}:${pad2(t.m)}` : ''; };
// A time picker's value ("14:30") → the time text that is saved and shown ("2:30 PM"), or ''
export const timeTextOf = (value) => {
  const [h, m] = String(value || '').split(':').map(Number);
  if (!Number.isInteger(h) || !Number.isInteger(m)) return '';
  return `${h % 12 || 12}:${pad2(m)} ${h >= 12 ? 'PM' : 'AM'}`;
};

// A date input ("2026-10-15") + optional time text → ISO timestamp in the user's time zone.
// Without a time the event is placed at 8:00 AM.
export const combineDateTime = (dateStr, timeText) => {
  const [y, mo, d] = String(dateStr).split('-').map(Number);
  const t = parseTimeText(timeText) || { h: 8, m: 0 };
  return new Date(y, mo - 1, d, t.h, t.m).toISOString();
};

// QR check-in works only on the event's own day, in Philippine time (the server enforces the same):
// 'before' | 'today' | 'after', and the sentence to show when it isn't the day.
const phDay = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
export const qrDay = (m, now = Date.now()) => {
  const ev = phDay(m.date), today = phDay(now);
  const day = new Date(m.date).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  if (ev > today) return { when: 'before', text: `QR check-in opens on the day of the event, ${day}. It can’t be scanned before then.` };
  if (ev < today) return { when: 'after', text: `This event was on ${day}. QR check-in works only on that day; use “Mark present” for anyone who attended.` };
  return { when: 'today', text: '' };
};

// "today, 6:00 PM", "tomorrow, 9:00 AM", "Sat, Dec 6, 2:00 PM": when an event is, said the short way
export const whenText = (m, now = Date.now()) => {
  const day = (v) => { const d = new Date(v); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const diff = Math.round((day(m.date) - day(now)) / 864e5);
  const word = diff === 0 ? 'today' : diff === 1 ? 'tomorrow' : diff === -1 ? 'yesterday'
    : new Date(m.date).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });
  return `${word}, ${eventTime(m)}`;
};
