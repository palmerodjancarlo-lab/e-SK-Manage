// The SK's award matrix as two tables: how points are earned, and what each total means.
// Shown to members (how to earn) and to officers (the rule they apply).
import { CalendarCheck, Medal } from 'lucide-react';
import { cn } from '../../lib/utils';
import { LEVEL_STYLE } from '../../lib/awards';

export function LevelBadge({ level, label, className }) {
  if (!level) return <span className={cn('inline-flex items-center rounded-md bg-surface2 px-2 py-0.5 text-xs font-semibold text-muted', className)}>{label && label !== 'Non-Qualifying' ? label : 'No level yet'}</span>;
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold', LEVEL_STYLE[level], className)}>
      <Medal aria-hidden="true" className="h-3.5 w-3.5" />{label}
    </span>
  );
}

export function CriteriaTable({ criteria = [], showVerification = false }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[480px] text-sm">
        <thead>
          <tr className="bg-surface2 text-left text-xs font-bold uppercase tracking-wide text-muted">
            <th scope="col" className="px-3 py-2">What you do</th>
            {showVerification && <th scope="col" className="px-3 py-2">Proof · Checked by</th>}
            <th scope="col" className="px-3 py-2 text-right">Points</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {criteria.map((c) => (
            <tr key={c.key} className="align-top">
              <td className="px-3 py-2.5">
                <p className="font-semibold text-fg">{c.label}</p>
                <p className="text-xs text-muted">{c.description}</p>
              </td>
              {showVerification && <td className="px-3 py-2.5 text-xs text-muted">{c.verification}<br />{c.responsible}</td>}
              <td className="whitespace-nowrap px-3 py-2.5 text-right">
                <span className="text-base font-extrabold tabular-nums text-fg">{c.points}</span>
                <span className="block text-xs text-subtle">per {c.per}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// edit = { values, onChange } lets the SK reword the recognition column
export function LevelsTable({ levels = [], current = null, edit = null }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[440px] text-sm">
        <thead>
          <tr className="bg-surface2 text-left text-xs font-bold uppercase tracking-wide text-muted">
            <th scope="col" className="px-3 py-2">Classification</th>
            <th scope="col" className="px-3 py-2">Points in the year</th>
            <th scope="col" className="px-3 py-2">Recognition</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {levels.map((l, i) => {
            const upper = i === 0 ? null : levels[i - 1].min - 1;
            return (
              <tr key={l.key} className={cn(current === l.key && 'bg-primary/5')}>
                <td className="px-3 py-2.5">
                  <LevelBadge level={l.key} label={l.label} />
                  {current === l.key && <span className="ml-2 text-xs font-semibold text-primary">You are here</span>}
                </td>
                <td className="px-3 py-2.5 tabular-nums text-fg">{upper ? `${l.min}–${upper}` : `${l.min} and above`}</td>
                <td className="px-3 py-2.5 text-muted">
                  {edit
                    ? <input aria-label={`Recognition for ${l.label}`} value={edit.values[l.key] ?? ''} maxLength={120} onChange={(e) => edit.onChange(l.key, e.target.value)}
                        className="input min-h-[36px] w-full py-1.5 text-sm" />
                    : l.recognition}
                </td>
              </tr>
            );
          })}
          <tr>
            <td className="px-3 py-2.5"><LevelBadge label="Non-Qualifying" /></td>
            <td className="px-3 py-2.5 tabular-nums text-fg">Below {levels[levels.length - 1]?.min ?? 30}</td>
            <td className="px-3 py-2.5 text-muted">No recognition</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function AssemblyRule({ text, className }) {
  return (
    <p className={cn('flex items-start gap-2 rounded-xl border border-border bg-surface2/60 px-3 py-2.5 text-sm text-fg', className)}>
      <CalendarCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      <span><span className="font-semibold">KK Assembly rule.</span> {text}</span>
    </p>
  );
}
