// The time of an event as three dropdowns: hour, minutes, AM/PM (the SK asked for dropdowns, not typing
// or a clock picker). The value is the time text saved on the event, e.g. "9:30 AM", or '' for none.
import { parseTimeText } from '../../lib/events';

const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));
const SELECT = 'h-12 w-full rounded-xl border border-border bg-surface px-3 text-base text-fg focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 sm:text-sm disabled:cursor-not-allowed disabled:opacity-50';

// "9:30 AM" → { h: '9', m: '30', ap: 'AM' }; minutes are kept to the 5-minute steps shown
const partsOf = (text) => {
  const t = parseTimeText(text);
  if (!t) return { h: '', m: '00', ap: 'AM' };
  const m = String(Math.min(55, Math.round(t.m / 5) * 5)).padStart(2, '0');
  return { h: String(t.h % 12 || 12), m, ap: t.h >= 12 ? 'PM' : 'AM' };
};

export default function TimeSelect({ value, onChange, label = 'Time', hint = 'Optional. Without a time, it is set to 8:00 AM.', disabled = false }) {
  const p = partsOf(value);
  const set = (next) => {
    const v = { ...p, ...next };
    onChange(v.h ? `${v.h}:${v.m} ${v.ap}` : '');
  };
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="grid grid-cols-[1fr_1fr_1fr] gap-2">
        <select aria-label={`${label}: hour`} className={SELECT} value={p.h} disabled={disabled} onChange={(e) => set({ h: e.target.value })}>
          <option value="">Hour</option>
          {HOURS.map((h) => <option key={h} value={h}>{h}</option>)}
        </select>
        <select aria-label={`${label}: minutes`} className={SELECT} value={p.m} disabled={disabled || !p.h} onChange={(e) => set({ m: e.target.value })}>
          {MINUTES.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <select aria-label={`${label}: AM or PM`} className={SELECT} value={p.ap} disabled={disabled || !p.h} onChange={(e) => set({ ap: e.target.value })}>
          <option value="AM">AM</option>
          <option value="PM">PM</option>
        </select>
      </div>
      {hint && <p className="mt-1.5 text-xs text-subtle">{hint}</p>}
    </fieldset>
  );
}
