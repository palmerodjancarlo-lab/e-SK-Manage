// KK points at a glance (the pre-defense panel: "put the points on the admin dashboard"; SRS M7 a: a
// summary of KK Members' points on the SK Officials' dashboards): members per award level this year,
// and the top five. Data: GET /points/leaderboard.
const num = (n) => Number(n || 0).toLocaleString('en-PH');
// The award levels of the SK's matrix, lowest first, with their medal colours
const LEVELS = [['bronze', 'Bronze', '#C98A55'], ['silver', 'Silver', '#AEB6C4'], ['gold', 'Gold', '#E0B300'], ['platinum', 'Platinum', '#8FA3C8']];

export default function KkPoints({ data, loading }) {
  if (loading) return <div className="h-40 animate-pulse rounded-lg bg-surface2" />;
  const s = data?.summary;
  const top = (data?.leaderboard || []).slice(0, 5);
  return (
    <div className="flex h-full flex-col gap-4">
      <ul className="grid grid-cols-4 gap-2">
        {LEVELS.map(([k, label, colour]) => (
          <li key={k} className="rounded-lg border border-border px-2 py-2 text-center">
            <span aria-hidden="true" className="mx-auto block h-2.5 w-2.5 rounded-full" style={{ background: colour }} />
            <span className="mt-1 block font-display text-xl font-bold tabular-nums text-fg">{num(s?.levels?.[k])}</span>
            <span className="block text-[11px] text-muted">{label}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-subtle">{num(s?.withPoints)} of {num(s?.members)} members have points this year{s?.waiting ? ` · ${num(s.waiting)} still need a KK Assembly to qualify` : ''}.</p>
      {top.length === 0 ? <p className="text-sm text-muted">No member has points yet this year.</p> : (
        <ol className="divide-y divide-border">
          {top.map((m, i) => (
            <li key={m._id} className="flex items-center gap-3 py-2 text-sm">
              <span className="w-5 shrink-0 text-right font-semibold tabular-nums text-subtle">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate font-semibold text-fg">{m.firstName} {m.lastName}</span>
              <span className="shrink-0 text-xs text-muted">{m.level ? m.levelLabel.replace(' KK Member', '') : 'No level yet'}</span>
              <span className="w-14 shrink-0 text-right font-bold tabular-nums text-fg">{num(m.points)} pts</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

