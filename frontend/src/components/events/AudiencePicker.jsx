// Who an event or PPA is for (the ISO evaluators): particular sitios and/or male or female members
// only. Matched against what members gave at registration — members it isn't for don't see it
// and can't RSVP, check in or be marked present. SK officials are never limited.
import { cn } from '../../lib/utils';
import SitioPicker from './SitioPicker';
import { audienceText } from '../../lib/audience';

const OPEN_TO = [
  { value: 'all', label: 'Everyone' },
  { value: 'Male', label: 'Male only' },
  { value: 'Female', label: 'Female only' },
];


export default function AudiencePicker({ sitios = [], openToSex = 'all', onChange }) {
  return (
    <div className="space-y-3 rounded-xl border border-border p-3">
      <p className="text-sm font-semibold text-fg">Who is it for?</p>
      <SitioPicker value={sitios} onChange={(v) => onChange({ sitios: v, openToSex })} />
      <fieldset>
        <legend className="label">Open to</legend>
        <div className="inline-flex gap-1 rounded-xl bg-surface2 p-1" role="radiogroup">
          {OPEN_TO.map((o) => (
            <label key={o.value} className={cn('inline-flex min-h-[36px] cursor-pointer items-center rounded-lg px-3 text-sm font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/40',
              openToSex === o.value ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>
              <input type="radio" name="openToSex" value={o.value} checked={openToSex === o.value} onChange={() => onChange({ sitios, openToSex: o.value })} className="sr-only" />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="text-xs text-muted">
        {audienceText({ sitios, openToSex })
          ? `${audienceText({ sitios, openToSex })}. Other members don’t see it and can’t join or check in. The sitio and sex come from their registration.`
          : 'Every KK member can see and join it.'}
      </p>
    </div>
  );
}
