// The funds at a glance for KK members (the group's sketch: "Funds — fund allocation" as a pie,
// the utilized (spent) part split by program 1, 2, 3 …, then each program below).
// With a published budget the pie is the whole budget: one slice per program's spending and the
// rest "Not yet used". Without it, the pie is only what was spent, shared among the programs —
// no fund total is shown until the SK Chairperson publishes one.
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { peso } from '../../lib/utils';
import { PIE_COLORS as COLORS, MAX_PIE_PROGRAMS as MAX_PROGRAMS, markText } from '../../lib/fundsPie';

const OTHER = 'rgb(var(--subtle))';
const LEFT = 'rgb(var(--surface2))';

// programs: [{ _id, title, spent }] (largest first); notCharged: approved spending not tied to a program
// budget: the published budget figure, or 0 when none is published; onPick(programId) opens a program
export default function FundsPie({ programs = [], notCharged = 0, budget = 0, onPick }) {
  const top = programs.slice(0, MAX_PROGRAMS);
  const rest = programs.slice(MAX_PROGRAMS).reduce((s, p) => s + p.spent, 0);
  const spentSlices = [
    ...top.map((p, i) => ({ key: p._id, name: p.title, value: p.spent, color: COLORS[i], n: i + 1, program: true })),
    ...(rest > 0 ? [{ key: 'rest', name: `${programs.length - MAX_PROGRAMS} other programs`, value: rest, color: OTHER }] : []),
    ...(notCharged > 0 ? [{ key: 'none', name: 'Not yet charged to a program', value: notCharged, color: OTHER }] : []),
  ];
  const spent = spentSlices.reduce((s, x) => s + x.value, 0);
  const remaining = budget > 0 ? Math.max(0, budget - spent) : 0;
  const slices = [...spentSlices, ...(remaining > 0 ? [{ key: 'left', name: 'Not yet committed', value: remaining, color: LEFT, left: true }] : [])];
  const whole = budget > 0 ? Math.max(budget, spent) : spent;
  const pct = (v) => (whole ? Math.round((v / whole) * 100) : 0);

  if (!spent && !budget) return null;
  return (
    <div className="grid items-center gap-5 sm:grid-cols-[200px_minmax(0,1fr)]">
      <div className="relative mx-auto h-[200px] w-[200px]" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart accessibilityLayer={false}>
            <Pie data={slices} dataKey="value" nameKey="name" innerRadius={62} outerRadius={96} startAngle={90} endAngle={-270}
              paddingAngle={slices.length > 1 ? 1.5 : 0} stroke="rgb(var(--surface))" strokeWidth={2} isAnimationActive={false}>
              {slices.map((s) => <Cell key={s.key} fill={s.color} />)}
            </Pie>
            <Tooltip content={({ active, payload }) => (active && payload?.length
              ? <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-pop"><b className="text-fg">{payload[0].name}</b> <span className="tabular-nums text-muted">{peso(payload[0].value)} · {pct(payload[0].value)}%</span></div>
              : null)} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          {budget > 0 ? (
            <><span className="font-display text-2xl font-bold tabular-nums text-fg">{pct(spent)}%</span><span className="text-xs text-subtle">of the budget committed</span></>
          ) : (
            <><span className="text-xs text-subtle">Committed</span><span className="font-display text-lg font-bold tabular-nums text-fg">{peso(spent)}</span></>
          )}
        </div>
      </div>

      <div className="min-w-0">
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-subtle">{budget > 0 ? 'Committed, by program' : 'Committed spending, by program'}</p>
        <ol className="space-y-1">
          {slices.map((s) => {
            const row = (
              <>
                <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                  style={{ background: s.color, color: s.left ? 'rgb(var(--muted))' : s.color.startsWith('rgb(var(--subtle') ? 'white' : markText(s.color), boxShadow: s.left ? 'inset 0 0 0 1px rgb(var(--border))' : undefined }}>{s.n || ''}</span>
                <span className={s.left ? 'min-w-0 flex-1 truncate text-muted' : 'min-w-0 flex-1 truncate font-semibold text-fg'}>{s.name}</span>
                <span className="shrink-0 font-semibold tabular-nums text-fg">{peso(s.value)}</span>
                <span className="w-10 shrink-0 text-right text-xs tabular-nums text-subtle">{pct(s.value)}%</span>
              </>
            );
            return (
              <li key={s.key}>
                {s.program && onPick
                  ? <button type="button" onClick={() => onPick(s.key)} className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2 text-left text-sm hover:bg-surface2/70" aria-label={`${s.name}: ${peso(s.value)}, ${pct(s.value)}%. Show what it paid for`}>{row}</button>
                  : <div className="flex min-h-[40px] items-center gap-2.5 px-2 text-sm">{row}</div>}
              </li>
            );
          })}
        </ol>
        <p className="mt-2 px-2 text-xs text-subtle">Percentages are shares of {budget > 0 ? `the ${peso(whole)} budget` : `the ${peso(whole)} committed`}.</p>
      </div>
    </div>
  );
}
