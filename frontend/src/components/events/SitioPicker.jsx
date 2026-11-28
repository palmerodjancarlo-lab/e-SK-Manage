// Who an event is for: the whole barangay, or particular sitios (the ISO evaluators).
// Members of other sitios don't see a sitio-only event.
import { SITIOS } from '../../lib/barangay';

export default function SitioPicker({ value = [], onChange }) {
  const toggle = (s) => onChange(value.includes(s) ? value.filter((x) => x !== s) : [...value, s]);
  return (
    <fieldset>
      <legend className="label">For which sitios?</legend>
      <p className="-mt-1 mb-2 text-xs text-muted">{value.length ? `Only members of ${value.join(', ')} see this event.` : 'Leave all unticked for the whole barangay.'}</p>
      <div className="flex flex-wrap gap-2">
        {SITIOS.map((s) => (
          <label key={s} className={`inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${value.includes(s) ? 'border-primary bg-primary/[0.06] text-fg' : 'border-border text-muted hover:bg-surface2/60'}`}>
            <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--primary))]" checked={value.includes(s)} onChange={() => toggle(s)} />
            {s}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
