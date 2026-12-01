// Who an event is for: the whole barangay, or particular sitios (the ISO evaluators).
// Members of other sitios don't see a sitio-only event.
import { useLists, withCurrent } from '../../lib/lists';

// "All sitios" is the whole barangay (no sitio chosen). Ticking every sitio one by one means the same.
export default function SitioPicker({ value = [], onChange }) {
  const lists = useLists(); // the SK's list (Maintenance)
  const SITIOS = withCurrent(lists.sitios, value); // a hidden sitio the event already has stays
  const all = value.length === 0;
  const toggle = (s) => {
    const next = value.includes(s) ? value.filter((x) => x !== s) : [...value, s];
    onChange(SITIOS.every((x) => next.includes(x)) ? [] : next);
  };
  const chip = (on) => `inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${on ? 'border-primary bg-primary/[0.06] text-fg' : 'border-border text-muted hover:bg-surface2/60'}`;
  return (
    <fieldset>
      <legend className="label">For which sitios?</legend>
      <p className="-mt-1 mb-2 text-xs text-muted">{all ? 'Everyone in the barangay sees this.' : `Only members of ${value.join(', ')} see this.`}</p>
      <div className="flex flex-wrap gap-2">
        <label className={`${chip(all)} font-semibold`}>
          <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--primary))]" checked={all} onChange={() => onChange([])} />
          All sitios
        </label>
        {SITIOS.map((s) => (
          <label key={s} className={chip(value.includes(s))}>
            <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--primary))]" checked={value.includes(s)} onChange={() => toggle(s)} />
            {s}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
