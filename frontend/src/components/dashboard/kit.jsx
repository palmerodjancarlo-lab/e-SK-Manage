// components/dashboard/kit.jsx: the pieces the SK dashboards are built from. Each dashboard
// leads with the person's own work (what waits for them), then the records it comes from.
// Charts follow the dataviz method: one hue for a single series (--chart-1), the validated
// categorical slots (--series-1..3) for identity, recessive grid and axes, a tooltip on every
// mark, values printed beside the marks, and a screen-reader table behind each chart.
import { Link } from 'react-router-dom';
import { ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, PieChart, Pie, Cell } from 'recharts';
import { ChevronRight, AlertTriangle } from 'lucide-react';
import { Avatar } from '../ui';
import GameAvatar from '../gamify/GameAvatar';
import DateTile from '../events/DateTile';
import { cn, timeAgo } from '../../lib/utils';
import { peso, pesoShort, num } from './format';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ── layout ─────────────────────────────────────────────────────────────── */

// In the night-blue command view (.dark) cards are a faint glass gradient instead of a flat fill
const CARD = 'rounded-2xl border border-border bg-surface shadow-[0_1px_2px_rgb(var(--shadow)/0.04)] dark:border-white/[0.08] dark:bg-transparent dark:bg-[linear-gradient(180deg,rgb(255_255_255/0.05),rgb(255_255_255/0.018))] dark:shadow-none';

// Small trend line for a stat card (values left to right). Decorative: the card states the figure.
export function Spark({ values = [], color = 'rgb(var(--chart-1))', w = 112, h = 34 }) {
  if (values.length < 2) return null;
  const mx = Math.max(...values);
  const mn = Math.min(...values);
  const span = mx - mn || 1;
  const pts = values.map((v, i) => [(i * w) / (values.length - 1), h - 3 - ((v - mn) / span) * (h - 6)]);
  const d = `M${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' L')}`;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="shrink-0">
      <path d={`${d} L${w},${h} L0,${h} Z`} fill={color} opacity="0.16" />
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Progress ring; `label` prints the percentage inside
export function Ring({ pct = 0, size = 40, stroke = 4.5, color = 'rgb(var(--chart-1))', label = true }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--border))" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={`${((c * p) / 100).toFixed(1)} ${c.toFixed(1)}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      {label && <text x="50%" y="54%" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="rgb(var(--fg))">{pct}%</text>}
    </svg>
  );
}

export function DashHeader({ title, sub, actions, chip, extra }) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0">
        <h1 className="text-balance font-display text-2xl font-bold text-fg sm:text-[1.75rem]">{title}</h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
          {chip && <span className="rounded-md bg-gold px-2 py-0.5 text-xs font-bold text-gold-fg">{chip}</span>}
          {sub}
        </p>
      </div>
      {(actions?.length > 0 || extra) && (
        <div className="flex flex-wrap items-center gap-2 md:shrink-0 md:justify-end">
          {extra}
          {actions.map((a) => (
            <Link key={a.to} to={a.to}
              className={cn('inline-flex min-h-[44px] items-center rounded-lg px-4 text-sm font-semibold transition-colors',
                a.primary ? 'bg-primary text-primary-fg hover:brightness-110' : 'border border-border bg-surface text-fg hover:bg-surface2')}>
              {a.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

// A titled section of the dashboard sheet: a rule above, the heading and the link to the full page,
// then the content on the page ground. No box: the page reads as one sheet, not a stack of cards.
// `note` is for a fact the heading can't carry (a basis, a count); never a restatement of the heading.
export function Panel({ title, to, linkLabel = 'View all', className, children, note }) {
  return (
    <section className={cn('flex min-w-0 flex-col rounded-xl border border-border bg-surface p-4 shadow-card sm:p-5', className)}>
      <div className="-mt-1 mb-3 flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold tracking-[-0.02em] text-fg">{title}</h2>
          {note && <p className="mt-0.5 text-xs text-subtle">{note}</p>}
        </div>
        {to && (
          <Link to={to} className="inline-flex min-h-[40px] shrink-0 items-center px-1 text-sm font-semibold text-primary underline-offset-4 hover:underline">
            {linkLabel}
          </Link>
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
}

export function Empty({ children }) {
  return <p className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted">{children}</p>;
}

/* ── the stat cards across the top ──────────────────────────────────────── */

// items: [{ label, value, sub, to, tone, icon, spark: { values, color }, ring: { pct, color } }]
export function KpiStrip({ items }) {
  return (
    <section aria-label="Key figures" className={cn('grid divide-y divide-border border-y border-border', items.length === 3 ? 'sm:grid-cols-3 sm:divide-x sm:divide-y-0' : items.length === 2 ? 'sm:grid-cols-2 sm:divide-x sm:divide-y-0' : 'sm:grid-cols-2 xl:grid-cols-4 xl:divide-x xl:divide-y-0')}>
      {items.map((k) => {
        const body = (
          <>
            <p className="truncate text-sm font-medium text-muted">{k.label}</p>
            <p className={cn('mt-1.5 truncate font-display text-[1.625rem] font-bold leading-tight tabular-nums', k.tone || 'text-fg')}>{k.value}</p>
            <div className="mt-2 flex items-end justify-between gap-3">
              {k.sub && <p className="min-w-0 text-xs text-muted">{k.sub}</p>}
              {k.spark && <Spark values={k.spark.values} color={k.spark.color} />}
              {k.ring && <Ring pct={k.ring.pct} size={34} stroke={4} color={k.ring.color} label={false} />}
            </div>
          </>
        );
        const cls = 'block min-w-0 py-4 sm:px-5 sm:first:pl-0';
        return k.to
          ? <Link key={k.label} to={k.to} className={cn(cls, 'group transition-colors [&_p:first-child]:group-hover:text-primary')}>{body}</Link>
          : <div key={k.label} className={cls}>{body}</div>;
      })}
    </section>
  );
}

/* ── charts ─────────────────────────────────────────────────────────────── */

const axisTick = { fontSize: 12, fill: 'rgb(var(--subtle))' };

// Approved spending through the year as a running total (area), months after this one left empty.
// `otherYears` = approved spending dated outside this year. It still counts in the balance, so
// the chart says so plainly — a receipt with a misread year must never vanish from view.
// `funds`: when given, the header states the even pace that would spend the year's funds by December
// (as text, not a line: a pace in the hundreds of thousands would flatten small real spending to zero).
export function MonthlySpend({ data = [], year, otherYears = 0, checkTo, height = 'h-64', funds = 0 }) {
  const thisYear = new Date().getFullYear();
  const lastMonth = Number(year) === thisYear ? new Date().getMonth() : 11;
  const rows = data.map((d, idx) => {
    const i = d.month - 1;
    const running = data.slice(0, idx + 1).reduce((a, x) => a + x.total, 0);
    return { name: MONTHS[i], month: d.total, total: i <= lastMonth ? running : null };
  });
  const total = data.reduce((a, x) => a + x.total, 0);
  const other = otherYears > 0.005 && (
    <p role="note" className="mb-3 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-fg">
      <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
      <span><b className="tabular-nums">{peso(otherYears)}</b> of approved spending is dated outside {year}: it counts in the balance but not in this chart.{' '}
        {checkTo && <Link to={checkTo} className="font-semibold text-primary hover:underline">Check the dates</Link>}</span>
    </p>
  );
  return (
    <>
      <div className="-mt-1 mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="font-display text-[1.625rem] font-bold tabular-nums text-fg">{peso(total)}</p>
        <p className="text-xs text-muted">approved, dated in {year}</p>
      </div>
      {funds > 0 && (
        <p className="mb-3 text-xs text-muted">
          Even pace by now to use {peso(funds)} by December: <b className="tabular-nums text-fg">{peso(Math.round((funds * (lastMonth + 1)) / 12))}</b>
        </p>
      )}
      {other}
      {!total ? <Empty>No approved spending dated in {year} yet.</Empty> : (
        <>
          <div className={height} aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart accessibilityLayer={false} data={rows} margin={{ top: 6, right: 6, left: -6, bottom: 0 }}>
                <defs>
                  <linearGradient id="spendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgb(var(--chart-1))" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="rgb(var(--chart-1))" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgb(var(--border))" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} minTickGap={8} />
                <YAxis tick={axisTick} axisLine={false} tickLine={false} width={52} tickFormatter={pesoShort} allowDecimals={false} />
                <Tooltip cursor={{ stroke: 'rgb(var(--border))' }} content={({ active, payload, label }) => (active && payload?.length && payload[0].payload.total != null
                  ? (
                    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-pop">
                      <p className="font-semibold text-fg">{label} {year}</p>
                      <p className="tabular-nums text-muted">Spent this month <b className="text-fg">{peso(payload[0].payload.month)}</b></p>
                      <p className="tabular-nums text-muted">Running total <b className="text-fg">{peso(payload[0].payload.total)}</b></p>
                    </div>
                  ) : null)} />
                <Area type="monotone" dataKey="total" stroke="rgb(var(--chart-1))" strokeWidth={2} fill="url(#spendFill)" connectNulls={false}
                  dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: 'rgb(var(--surface))' }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <table className="sr-only">
            <caption>Approved spending per month, {year}</caption>
            <tbody>{rows.map((r) => <tr key={r.name}><th scope="row">{r.name}</th><td>{peso(r.month)}</td></tr>)}</tbody>
          </table>
        </>
      )}
    </>
  );
}

// Horizontal bars with the value printed beside each (HTML, so every label stays readable).
// rows: [{ label, value, sub? }]; format turns a value into its printed text.
export function HBars({ rows = [], format = num, empty = 'Nothing to show yet.', max }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  const top = max || Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate capitalize text-fg">{r.label}</span>
            <span className="shrink-0 font-semibold tabular-nums text-fg">{format(r.value)}</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface2" aria-hidden="true">
            <div className="h-full rounded-full bg-[rgb(var(--chart-1))]" style={{ width: `${Math.max(2, Math.round((r.value / top) * 100))}%` }} />
          </div>
          {r.sub && <p className="mt-1 text-xs text-subtle">{r.sub}</p>}
        </li>
      ))}
    </ul>
  );
}

// Each PPA's spending against its appropriation, as a compact table with an inline bar.
export function Appropriations({ ppas = [], empty }) {
  if (!ppas.length) return <Empty>{empty}</Empty>;
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="w-full min-w-[520px] text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted">
            <th scope="col" className="px-5 pb-2 font-medium">Program</th>
            <th scope="col" className="px-3 pb-2 text-right font-medium">Budget</th>
            <th scope="col" className="px-3 pb-2 text-right font-medium">Spent</th>
            <th scope="col" className="w-[28%] px-5 pb-2 font-medium">Used</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {ppas.map((p) => {
            const pct = p.totalBudget > 0 ? Math.round((p.spent / p.totalBudget) * 100) : 0;
            const over = p.spent > p.totalBudget;
            return (
              <tr key={p._id}>
                <td className="max-w-[16rem] truncate px-5 py-2.5 font-medium text-fg">{p.title}</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-muted">{peso(p.totalBudget)}</td>
                <td className={cn('px-3 py-2.5 text-right font-semibold tabular-nums', over ? 'text-danger' : 'text-fg')}>{peso(p.spent)}</td>
                <td className="px-5 py-2.5">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={Math.min(100, pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.title}: ${pct}% spent`}>
                      <div className={cn('h-full rounded-full', over ? 'bg-danger' : 'bg-[rgb(var(--chart-1))]')} style={{ width: `${Math.min(100, pct)}%` }} />
                    </div>
                    <span className={cn('whitespace-nowrap text-right text-xs font-semibold tabular-nums', over ? 'text-danger' : 'text-muted')}>{pct}% of budget</span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// Each PPA as a progress ring: spent against its appropriation, what is left, or how much it is over.
// PPAs with the largest budgets first: each ring is the share spent, the line under the title
// is the PPA's share of all the year's PPA budgets. `to` makes each row open the budget summary.
export function PpaRings({ ppas = [], empty, to, total }) {
  if (!ppas.length) return <Empty>{empty}</Empty>;
  const all = total ?? ppas.reduce((s, p) => s + (p.totalBudget || 0), 0);
  return (
    <ul className="divide-y divide-border">
      {ppas.map((p) => {
        const pct = p.totalBudget > 0 ? Math.round((p.spent / p.totalBudget) * 100) : 0;
        const share = all > 0 ? Math.round(((p.totalBudget || 0) / all) * 100) : 0;
        const over = p.spent > p.totalBudget;
        const body = (
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3">
              <p className="min-w-0 truncate text-sm font-semibold text-fg">{p.title}</p>
              <span className={cn('shrink-0 text-xs tabular-nums', over ? 'font-bold text-danger' : 'text-muted')}>
                {over ? `Over by ${peso(p.spent - p.totalBudget)}` : `${peso(p.totalBudget - p.spent)} left`}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface2" aria-hidden="true">
              <div className={cn('h-full rounded-full', over ? 'bg-danger' : 'bg-[rgb(var(--chart-1))]')} style={{ width: `${Math.min(100, pct)}%` }} />
            </div>
            <p className="mt-1 truncate text-xs tabular-nums text-muted">{peso(p.spent)} obligated of {peso(p.totalBudget)} · {share}% of all program budgets</p>
          </div>
        );
        return (
          <li key={p._id}>
            {to
              ? <Link to={to} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-3 hover:bg-surface2/60" aria-label={`${p.title}: ${pct}% of its budget obligated, ${share}% of all program budgets. Open the budget summary`}>{body}</Link>
              : <div className="flex items-center gap-3 py-3">{body}</div>}
          </li>
        );
      })}
    </ul>
  );
}

// Donut with a legend that names every slice and prints its count and share (never colour alone).
// slices: [{ name, value }] in fixed order; colours follow the slot, not the rank.
// The pie itself: a link to the full summary when `to` is given (the ISO evaluators)
function DonutWrap({ to, label, children }) {
  const cls = 'relative h-28 w-28 shrink-0';
  return to
    ? <Link to={to} aria-label={label} title={label} className={cn(cls, 'block rounded-full transition-transform hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50')}>{children}</Link>
    : <div className={cls} aria-hidden="true">{children}</div>;
}

export function Donut({ slices = [], centerLabel = 'total', extra = [], to, toLabel = 'Open the summary' }) {
  const shown = slices.filter((s) => s.value > 0);
  const total = shown.reduce((s, x) => s + x.value, 0);
  if (!total) return <Empty>No records yet.</Empty>;
  const color = (i) => `rgb(var(--series-${i + 1}))`;
  return (
    <div className="flex items-center gap-5">
      <DonutWrap to={to} label={toLabel}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart accessibilityLayer={false}>
            <Pie rootTabIndex={-1} data={slices} dataKey="value" nameKey="name" innerRadius={38} outerRadius={54} paddingAngle={shown.length > 1 ? 2 : 0} stroke="rgb(var(--surface))" strokeWidth={2} isAnimationActive={false}>
              {slices.map((s, i) => <Cell key={s.name} fill={color(i)} />)}
            </Pie>
            <Tooltip content={({ active, payload }) => (active && payload?.length
              ? <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-pop"><b className="text-fg">{payload[0].name}</b> <span className="tabular-nums text-muted">{num(payload[0].value)}</span></div>
              : null)} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-lg font-bold tabular-nums text-fg">{num(total)}</span>
          <span className="text-[11px] leading-none text-subtle">{centerLabel}</span>
        </div>
      </DonutWrap>
      <ul className="min-w-0 flex-1 space-y-2">
        {slices.map((s, i) => (
          <li key={s.name} className="flex items-center gap-2 text-sm">
            <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color(i) }} />
            <span className="min-w-0 flex-1 truncate text-fg">{s.name}</span>
            <span className="font-semibold tabular-nums text-fg">{num(s.value)}</span>
            <span className="w-9 text-right text-xs tabular-nums text-subtle">{total ? Math.round((s.value / total) * 100) : 0}%</span>
          </li>
        ))}
        <li className="text-[11px] text-subtle">% of all {num(total)} {centerLabel}</li>
        {extra.length > 0 && <li aria-hidden="true" className="!mt-3 border-t border-border" />}
        {extra.map((x) => (
          <li key={x.name} className="flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate text-muted">{x.name}</span>
            <span className="font-semibold tabular-nums text-fg">{num(x.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Column chart of check-ins at the most recent past events (one series).
export function AttendanceChart({ rows = [] }) {
  if (!rows.length) return <Empty>Check-ins at past events will chart here.</Empty>;
  return (
    <>
      <div className="h-60" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart accessibilityLayer={false} data={rows} margin={{ top: 18, right: 4, left: -20, bottom: 0 }} barCategoryGap="32%">
            <CartesianGrid stroke="rgb(var(--border))" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="short" tick={axisTick} axisLine={false} tickLine={false} minTickGap={6} />
            <YAxis tick={axisTick} axisLine={false} tickLine={false} allowDecimals={false} width={44} />
            <Tooltip cursor={{ fill: 'rgb(var(--surface2))' }} content={({ active, payload }) => (active && payload?.length
              ? <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-pop"><p className="font-semibold text-fg">{payload[0].payload.title}</p><p className="tabular-nums text-muted">{payload[0].value} checked in</p></div>
              : null)} />
            <Bar dataKey="count" fill="rgb(var(--chart-1))" radius={[4, 4, 0, 0]} maxBarSize={36} label={{ position: 'top', fontSize: 12, fill: 'rgb(var(--muted))' }} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Check-ins at recent events</caption>
        <tbody>{rows.map((r) => <tr key={r.id}><th scope="row">{r.title}</th><td>{r.count}</td></tr>)}</tbody>
      </table>
    </>
  );
}

/* ── lists ──────────────────────────────────────────────────────────────── */

// tasks: [{ icon, title, detail, count, to }]
export function TaskList({ tasks }) {
  return (
    <ul className="-mx-2 space-y-0.5">
      {tasks.map((t) => (
        <li key={t.title}>
          <Link to={t.to} className="group flex min-h-[52px] items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-surface2/70">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-fg">{t.title}</span>
              <span className="block truncate text-xs text-muted">{t.detail}</span>
            </span>
            <span className={cn('min-w-[1.75rem] rounded-md px-1.5 py-0.5 text-center text-xs font-bold tabular-nums', t.count ? 'bg-gold text-gold-fg' : 'text-subtle')}>{t.count || 0}</span>
            <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

const LEVEL_BADGE = {
  platinum: 'bg-indigo-200 text-indigo-950',
  gold: 'bg-gold text-gold-fg',
  silver: 'bg-slate-300 text-slate-900',
  bronze: 'bg-orange-300 text-orange-950',
};

export function Leaderboard({ rows = [], loading }) {
  if (loading) return <div className="h-40 animate-pulse rounded-lg bg-surface2" />;
  if (!rows.length) return <Empty>No points earned yet this year. Members appear here once they earn points from SK activities.</Empty>;
  return (
    <ol className="divide-y divide-border">
      {rows.map((m, i) => (
        <li key={m._id} className="flex items-center gap-3 py-2">
          <span className={cn('w-5 shrink-0 text-center text-xs font-bold tabular-nums', i === 0 ? 'text-accent' : i < 3 ? 'text-primary' : 'text-subtle')}>{i + 1}</span>
          <GameAvatar name={`${m.firstName} ${m.lastName}`} avatar={m.avatar} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-fg">{m.firstName} {m.lastName}</span>
            {m.level && <span className={cn('mt-0.5 inline-block rounded-md px-1.5 py-px text-[11px] font-bold', LEVEL_BADGE[m.level] || 'bg-surface2 text-muted')}>{(m.levelLabel || '').replace(/ KK Member$/, '')}</span>}
          </span>
          <span className="shrink-0 text-sm font-semibold tabular-nums text-fg">{num(m.points)} <span className="text-xs font-normal text-subtle">pts</span></span>
        </li>
      ))}
    </ol>
  );
}

// events: meetings sorted by date; `meta(m)` returns the small line under the title
export function EventList({ events = [], meta, empty, action }) {
  if (!events.length) return <Empty>{empty}</Empty>;
  return (
    <ul className="divide-y divide-border">
      {events.map((m) => (
        <li key={m._id} className="flex items-center gap-3 py-2.5">
          <DateTile date={m.date} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-fg">{m.title || 'Event'}</p>
            <p className="truncate text-xs text-muted">{meta(m)}</p>
          </div>
          {action && action(m)}
        </li>
      ))}
    </ul>
  );
}

// logs: audit entries; describe(l) → { name, verb, detail }
export function ActivityList({ logs = [], describe, empty = 'Actions across the console will show up here.' }) {
  if (!logs.length) return <Empty>{empty}</Empty>;
  return (
    <ol className="divide-y divide-border">
      {logs.map((l) => {
        const d = describe(l);
        return (
          <li key={l._id} className="flex items-center gap-3 py-2.5">
            <Avatar name={d.name} src={l.user?.photo} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-fg"><span className="font-semibold">{d.name}</span> <span className="text-muted">{d.verb}</span></p>
              {d.detail && <p className="truncate text-xs text-muted">{d.detail}</p>}
            </div>
            <time dateTime={l.createdAt} className="shrink-0 text-xs text-subtle">{timeAgo(l.createdAt)}</time>
          </li>
        );
      })}
    </ol>
  );
}
