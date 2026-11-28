// components/dashboard/charts.jsx: the money charts on the officials' dashboards
// (docs/UI_VISUALIZATION_PLAN.md). Every chart takes real figures from GET /budget/flow, says what
// each percentage is of, has a loading, empty and error state, and can be switched to a table
// with the exact amounts. Colours: paid out = royal blue (--chart-1), committed = the same blue,
// lighter; not yet committed = the track; over the budget = danger. No animation.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { AlertTriangle } from 'lucide-react';
import { cn } from '../../lib/utils';
import { statusLabel, stageOf, STATUS_DOT } from '../../lib/programs';
import { peso, pesoShort, num } from './format';
import { Empty } from './kit';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const BLUE = 'rgb(var(--chart-1))';
const BLUE_LIGHT = 'rgb(var(--chart-1) / 0.45)';
const axisTick = { fontSize: 12, fill: 'rgb(var(--subtle))' };
// a round top for a money axis (₱10k, ₱25k, ₱50k, ₱100k …) so the ticks read as plain amounts
const niceTop = (v) => { if (!(v > 0)) return 1000; const p = 10 ** Math.floor(Math.log10(v)); const m = [1, 2, 2.5, 5, 10].find((x) => x * p >= v); return m * p; };
const pctOf = (part, whole) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null);

/* ── frame: states and the table view ───────────────────────────────────── */

// table: { caption, head: [..], rows: [[..]], foot?: [..], right?: [colIndex…] }
export function ChartFrame({ loading, error, empty, emptyText, table, children, skeleton = 'h-48' }) {
  const [asTable, setAsTable] = useState(false);
  if (loading) return <div className={cn('animate-pulse rounded-lg bg-surface2', skeleton)} role="status"><span className="sr-only">Loading…</span></div>;
  if (error) return <Empty>Could not load these figures. Refresh the page to try again.</Empty>;
  if (empty) return <Empty>{emptyText}</Empty>;
  const right = new Set(table?.right || []);
  return (
    <div className="flex flex-1 flex-col">
      {asTable && table ? (
        <div className="-mx-1 overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <caption className="sr-only">{table.caption}</caption>
            <thead><tr className="border-b border-border text-left text-xs text-muted">{table.head.map((h, i) => <th key={h} scope="col" className={cn('px-1 pb-2 font-medium', right.has(i) && 'text-right')}>{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-border">
              {table.rows.map((r, j) => <tr key={j}>{r.map((c, i) => (i === 0 ? <th key={i} scope="row" className="max-w-[14rem] truncate px-1 py-2 text-left font-medium text-fg">{c}</th> : <td key={i} className={cn('px-1 py-2 tabular-nums text-fg', right.has(i) && 'text-right')}>{c}</td>))}</tr>)}
            </tbody>
            {table.foot && <tfoot><tr className="border-t border-border font-semibold">{table.foot.map((c, i) => <td key={i} className={cn('px-1 pt-2 tabular-nums text-fg', right.has(i) && 'text-right')}>{c}</td>)}</tr></tfoot>}
          </table>
        </div>
      ) : children}
      {table && (
        <button type="button" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}
          className="mt-3 inline-flex min-h-[36px] items-center self-start text-xs font-semibold text-primary underline-offset-4 hover:underline">
          {asTable ? 'Show as chart' : 'Show as table'}
        </button>
      )}
    </div>
  );
}

const Swatch = ({ light }) => <span aria-hidden="true" className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm align-[-1px]" style={{ background: light ? BLUE_LIGHT : BLUE }} />;

/* ── year picker: the fiscal years of the SK term in office ─────────────── */

export function YearPicker({ value, onChange, years, term }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <label htmlFor="fy-pick" className="text-muted">Figures for</label>
      <select id="fy-pick" value={value} onChange={(e) => onChange(Number(e.target.value))}
        className="min-h-[36px] rounded-lg border border-border bg-surface px-2.5 font-semibold text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
        {years.map((y) => <option key={y} value={y}>FY {y}</option>)}
      </select>
      {term && <span className="text-xs text-subtle">SK term {term}</span>}
    </div>
  );
}

/* ── ledger of figures ──────────────────────────────────────────────────── */

// items: [{ label, value, note, to, tone }]. A ruled grid of figures, each with a plain definition.
// cols: force columns on wide screens (e.g. 3 in a narrower main column)
export function Ledger({ items, label = 'Key figures', cols }) {
  return (
    <section aria-label={label} className={cn('grid grid-cols-2 gap-px overflow-hidden border-y border-border bg-border', cols === 3 ? 'sm:grid-cols-3' : items.length % 4 === 0 && items.length > 4 ? 'sm:grid-cols-4' : 'sm:grid-cols-3 xl:grid-cols-[repeat(var(--n),minmax(0,1fr))]')} style={{ '--n': items.length }}>
      {items.map((k, i) => {
        // a figure left alone in the last row fills it, so no empty grey cell shows
        const last = i === items.length - 1;
        const span = last && !(items.length % 4 === 0 && items.length > 4) ? cn(items.length % 2 === 1 && 'col-span-2', items.length % 3 === 1 ? 'sm:col-span-3' : items.length % 3 === 2 ? 'sm:col-span-2' : 'sm:col-span-1', 'xl:col-span-1') : '';
        const body = (
          <>
            <p className="text-xs font-medium text-muted group-hover:text-primary">{k.label}</p>
            <p className={cn('mt-1 truncate font-display text-xl font-bold leading-tight tabular-nums', k.tone || 'text-fg')}>{k.value}</p>
            {k.note && <p className="mt-1 text-[11px] leading-snug text-subtle">{k.note}</p>}
          </>
        );
        const cls = cn('group block min-w-0 bg-bg px-3 py-3.5 sm:px-4', span);
        return k.to ? <Link key={k.label} to={k.to} className={cn(cls, 'hover:bg-surface2/60')}>{body}</Link> : <div key={k.label} className={cls}>{body}</div>;
      })}
    </section>
  );
}

/* ── budget use: one ring ───────────────────────────────────────────────── */

export function BudgetUse({ flow, loading, error }) {
  const b = flow?.budget;
  const t = flow?.total || {};
  const approved = b?.approved;
  const size = 132, stroke = 14, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const arc = (v) => `${((c * Math.min(100, Math.max(0, v || 0))) / 100).toFixed(1)} ${c.toFixed(1)}`;
  const ob = pctOf(t?.obligated, approved), dis = pctOf(t?.disbursed, approved);
  return (
    <ChartFrame loading={loading} error={error} skeleton="h-40"
      empty={!loading && approved == null} emptyText={`The ${flow?.fiscalYear || ''} Annual Budget is not approved yet, so there is no approved budget to measure against.`}
      table={approved != null && { caption: 'Budget use', head: ['Measure', 'Amount', 'Share of the approved budget'], right: [1, 2],
        rows: [['Approved budget', peso(approved), '100%'], ['Obligated (committed)', peso(t.obligated), `${ob ?? 0}%`], ['Disbursed (paid out)', peso(t.disbursed), `${dis ?? 0}%`], ['Not yet obligated', peso(approved - t.obligated), `${pctOf(approved - t.obligated, approved) ?? 0}%`]] }}>
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
        <div className="relative shrink-0" style={{ width: size, height: size }}>
          <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Of the ${peso(approved)} approved budget, ${ob}% is obligated and ${dis}% is paid out`}>
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--surface2))" strokeWidth={stroke} />
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={BLUE_LIGHT} strokeWidth={stroke} strokeDasharray={arc(ob)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={BLUE} strokeWidth={stroke} strokeDasharray={arc(dis)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-display text-2xl font-bold tabular-nums text-fg">{dis ?? 0}%</span>
            <span className="text-[11px] leading-tight text-subtle">paid out</span>
          </div>
        </div>
        <dl className="w-full min-w-0 space-y-2 text-sm">
          <div className="flex items-baseline justify-between gap-3"><dt className="text-muted"><Swatch />Paid out</dt><dd className="font-semibold tabular-nums text-fg">{peso(t.disbursed)}</dd></div>
          <div className="flex items-baseline justify-between gap-3"><dt className="text-muted"><Swatch light />Obligated, incl. paid</dt><dd className="font-semibold tabular-nums text-fg">{peso(t.obligated)} <span className="font-normal text-subtle">· {ob ?? 0}%</span></dd></div>
          <div className="flex items-baseline justify-between gap-3"><dt className="text-muted"><span aria-hidden="true" className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-surface2 align-[-1px]" />Not yet obligated</dt><dd className="font-semibold tabular-nums text-fg">{peso(approved - t.obligated)}</dd></div>
          <p className="border-t border-border pt-2 text-[11px] leading-snug text-subtle">Percentages are of the {peso(approved)} approved budget. Of what is obligated, {t.disbursedPct?.value ?? 0}% is paid.</p>
        </dl>
      </div>
    </ChartFrame>
  );
}

/* ── each program's budget: allocated, with obligated and paid inside ──── */

export function ProgramBudgets({ flow, loading, error, limit = 6, to }) {
  const list = flow?.programs || [];
  const top = Math.max(1, ...list.map((p) => Math.max(p.allocated, p.obligated)));
  const shown = list.slice(0, limit);
  return (
    <ChartFrame loading={loading} error={error} empty={!list.length} emptyText="No programs for this year yet. Add them in Programs & Projects."
      table={{ caption: 'Budget by program', head: ['Program', 'Allocated', 'Obligated', 'Paid out', 'Not yet obligated'], right: [1, 2, 3, 4],
        rows: list.map((p) => [p.title, peso(p.allocated), peso(p.obligated), peso(p.disbursed), peso(p.uncommitted)]),
        foot: ['Total', peso(flow?.total?.allocated), peso(flow?.total?.obligated), peso(flow?.total?.disbursed), peso(flow?.total?.uncommitted)] }}>
      <ul className="space-y-3.5">
        {shown.map((p) => (
          <li key={p._id}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-semibold text-fg">{p.title}</span>
              <span className="shrink-0 tabular-nums text-fg">{peso(p.allocated)}</span>
            </div>
            <div className="relative mt-1.5 h-2.5 overflow-hidden rounded-full bg-surface2" role="img"
              aria-label={`${p.title}: ${peso(p.allocated)} allocated, ${peso(p.obligated)} obligated, ${peso(p.disbursed)} paid`}>
              <span className="absolute inset-y-0 left-0 rounded-full bg-[rgb(var(--chart-1)/0.12)]" style={{ width: `${(p.allocated / top) * 100}%` }} />
              <span className={cn('absolute inset-y-0 left-0 rounded-full', p.over ? 'bg-danger/50' : 'bg-[rgb(var(--chart-1)/0.45)]')} style={{ width: `${(p.obligated / top) * 100}%` }} />
              <span className={cn('absolute inset-y-0 left-0 rounded-full', p.over ? 'bg-danger' : 'bg-[rgb(var(--chart-1))]')} style={{ width: `${(p.disbursed / top) * 100}%` }} />
            </div>
            <p className={cn('mt-1 text-xs tabular-nums', p.over ? 'font-semibold text-danger' : 'text-subtle')}>
              {p.over ? `Over its budget by ${peso(p.obligated - p.allocated)} · ` : ''}{peso(p.obligated)} obligated · {peso(p.disbursed)} paid
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-subtle"><span><Swatch />Paid out</span><span><Swatch light />Obligated</span><span><span aria-hidden="true" className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-[rgb(var(--chart-1)/0.12)] align-[-1px]" />Allocated</span>
        {list.length > limit && to && <Link to={to} className="font-semibold text-primary hover:underline">{list.length - limit} more programs</Link>}</p>
    </ChartFrame>
  );
}

/* ── obligations vs disbursements, grouped bars ─────────────────────────── */

const MoneyTip = ({ active, payload, label }) => (active && payload?.length ? (
  <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-pop">
    <p className="mb-1 font-semibold text-fg">{label}</p>
    {payload.map((x) => <p key={x.dataKey} className="tabular-nums text-muted">{x.name} <b className="text-fg">{peso(x.value)}</b></p>)}
  </div>
) : null);

export function ObligatedVsPaid({ flow, loading, error }) {
  const all = flow?.programs || [];
  const list = all.filter((p) => p.obligated > 0);
  const idle = all.length - list.length;
  const rows = list.map((p) => ({ name: p.title.length > 24 ? `${p.title.slice(0, 23)}…` : p.title, full: p.title, obligated: p.obligated, disbursed: p.disbursed }));
  const top = niceTop(Math.max(0, ...list.map((p) => p.obligated)));
  return (
    <ChartFrame loading={loading} error={error} empty={!list.some((p) => p.obligated > 0)} emptyText="Nothing obligated yet this year. Approved expenses appear here."
      table={{ caption: 'Obligations and disbursements by program', head: ['Program', 'Obligated', 'Paid out', 'Unpaid'], right: [1, 2, 3],
        rows: all.map((p) => [p.title, peso(p.obligated), peso(p.disbursed), peso(p.unpaid)]),
        foot: ['Total', peso(flow?.total?.obligated), peso(flow?.total?.disbursed), peso(flow?.total?.unpaid)] }}>
      <div aria-hidden="true" style={{ height: Math.max(150, rows.length * 56 + 48) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart accessibilityLayer={false} data={rows} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }} barCategoryGap="22%" barGap={3}>
            <CartesianGrid stroke="rgb(var(--border))" strokeDasharray="3 3" horizontal={false} />
            <XAxis type="number" domain={[0, top]} tickCount={5} tick={axisTick} axisLine={false} tickLine={false} tickFormatter={pesoShort} />
            <YAxis type="category" dataKey="name" tick={axisTick} axisLine={false} tickLine={false} width={150} />
            <Tooltip cursor={{ fill: 'rgb(var(--surface2))' }} content={<MoneyTip />} />
            <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12, color: 'rgb(var(--muted))' }} />
            <Bar name="Obligated" dataKey="obligated" fill={BLUE_LIGHT} radius={[0, 3, 3, 0]} maxBarSize={16} isAnimationActive={false} />
            <Bar name="Paid out" dataKey="disbursed" fill={BLUE} radius={[0, 3, 3, 0]} maxBarSize={16} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {idle > 0 && <p className="mt-1 text-[11px] text-subtle">{idle} program{idle === 1 ? ' has' : 's have'} nothing obligated yet and {idle === 1 ? 'is' : 'are'} not drawn; see the table.</p>}
    </ChartFrame>
  );
}

/* ── monthly trend: obligated and paid out per month ────────────────────── */

export function MonthlyTrend({ flow, loading, error, checkTo }) {
  const year = flow?.fiscalYear;
  const thisYear = new Date().getFullYear();
  const last = Number(year) === thisYear ? new Date().getMonth() : 11;
  const rows = (flow?.monthly || []).map((m) => ({ name: MONTHS[m.month - 1], obligated: m.month - 1 <= last ? m.obligated : null, disbursed: m.month - 1 <= last ? m.disbursed : null, raw: m }));
  const any = (flow?.monthly || []).some((m) => m.obligated > 0 || m.disbursed > 0);
  const top = niceTop(Math.max(0, ...(flow?.monthly || []).flatMap((m) => [m.obligated, m.disbursed])));
  return (
    <ChartFrame loading={loading} error={error} empty={!any && !(flow?.outsideYear > 0)} emptyText={`No obligations or payments dated in ${year || 'this year'} yet.`}
      table={{ caption: `Obligated and paid out per month, ${year}`, head: ['Month', 'Obligated', 'Paid out'], right: [1, 2],
        rows: (flow?.monthly || []).map((m) => [`${MONTHS[m.month - 1]} ${year}`, peso(m.obligated), peso(m.disbursed)]) }}>
      {flow?.outsideYear > 0 && (
        <p role="note" className="mb-3 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-fg">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
          <span><b className="tabular-nums">{peso(flow.outsideYear)}</b> for {year} programs is dated in another year, so it is not in this chart. {checkTo && <Link to={checkTo} className="font-semibold text-primary hover:underline">Check the dates</Link>}</span>
        </p>
      )}
      <div className="h-60" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart accessibilityLayer={false} data={rows} margin={{ top: 6, right: 8, left: -4, bottom: 0 }}>
            <CartesianGrid stroke="rgb(var(--border))" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} minTickGap={8} />
            <YAxis domain={[0, top]} tickCount={5} tick={axisTick} axisLine={false} tickLine={false} width={52} tickFormatter={pesoShort} allowDecimals={false} />
            <Tooltip cursor={{ stroke: 'rgb(var(--border))' }} content={({ active, payload, label }) => (active && payload?.length && payload[0].payload.obligated != null ? <MoneyTip active payload={payload} label={`${label} ${year}`} /> : null)} />
            <Legend iconType="plainline" wrapperStyle={{ fontSize: 12, color: 'rgb(var(--muted))' }} />
            <Line name="Obligated" type="linear" dataKey="obligated" stroke={BLUE_LIGHT} strokeWidth={2} strokeDasharray="5 4" dot={false} connectNulls={false} isAnimationActive={false} />
            <Line name="Paid out" type="linear" dataKey="disbursed" stroke={BLUE} strokeWidth={2.25} dot={{ r: 2.5, fill: BLUE, strokeWidth: 0 }} connectNulls={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}

/* ── programs by stage ──────────────────────────────────────────────────── */

const STAGE_ORDER = ['proposed', 'ongoing', 'implemented', 'liquidated', 'cancelled'];
// programs: the year's programs with `status` (all of them, cancelled included)
export function StageBreakdown({ programs = [], loading, error }) {
  const counts = STAGE_ORDER.map((s) => ({ s, n: programs.filter((p) => stageOf(p.status) === s).length }));
  const top = Math.max(1, ...counts.map((c) => c.n));
  return (
    <ChartFrame loading={loading} error={error} empty={!programs.length} emptyText="No programs for this year yet."
      table={{ caption: 'Programs by stage', head: ['Stage', 'Programs'], right: [1], rows: counts.map((c) => [statusLabel(c.s), num(c.n)]), foot: ['Total', num(programs.length)] }}>
      <ul className="space-y-2.5">
        {counts.map((c) => (
          <li key={c.s} className="grid grid-cols-[6.5rem_minmax(0,1fr)_2rem] items-center gap-3 text-sm">
            <span className="flex items-center gap-2 text-fg"><span aria-hidden="true" className={cn('h-2 w-2 rounded-full', STATUS_DOT[c.s])} />{statusLabel(c.s)}</span>
            <span className="h-2 overflow-hidden rounded-full bg-surface2" aria-hidden="true"><span className="block h-full rounded-full bg-[rgb(var(--chart-1))]" style={{ width: `${(c.n / top) * 100}%` }} /></span>
            <span className="text-right font-semibold tabular-nums text-fg">{c.n}</span>
          </li>
        ))}
      </ul>
    </ChartFrame>
  );
}

/* ── physical accomplishment (milestones), never from money ─────────────── */

export function PhysicalProgress({ flow, loading, error, to }) {
  const list = (flow?.programs || []).filter((p) => p.progress != null);
  const none = (flow?.programs || []).length - list.length;
  return (
    <ChartFrame loading={loading} error={error} empty={!list.length}
      emptyText={(flow?.programs || []).length ? 'No program has milestones yet. Add them in a program to track the work done.' : 'No programs for this year yet.'}
      table={{ caption: 'Physical accomplishment by program', head: ['Program', 'Work done (verified)'], right: [1], rows: list.map((p) => [p.title, `${p.progress}%`]) }}>
      <ul className="space-y-3">
        {list.map((p) => (
          <li key={p._id}>
            <div className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate text-fg">{p.title}</span><span className="shrink-0 font-semibold tabular-nums text-fg">{p.progress}%</span></div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={p.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.title}: ${p.progress}% of the work verified done`}>
              <div className="h-full rounded-full bg-success" style={{ width: `${p.progress}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] text-subtle">Verified milestones, by their weight. Separate from money spent.{none > 0 ? ` ${none} program${none === 1 ? ' has' : 's have'} no milestones.` : ''}{to && <> <Link to={to} className="font-semibold text-primary hover:underline">Programs</Link></>}</p>
    </ChartFrame>
  );
}

/* ── what needs the Chairperson's attention ─────────────────────────────── */

// suggestions: the stage reminders (rendered by the caller with their Confirm button); a program
// listed there is not listed again here as "past its end date"
export function NeedsAttention({ flow, loading, error, base, now, suggestions = [], renderSuggestion }) {
  const list = flow?.programs || [];
  const suggested = new Set(suggestions.map((x) => String(x._id)));
  const items = [
    ...(flow?.mismatches > 0 ? [{ k: 'mm', text: `${flow.mismatches} saved total${flow.mismatches === 1 ? '' : 's'} don’t match the records`, detail: 'Open Funds & Expenses to recalculate', to: `${base}/finance`, tone: 'warning' }] : []),
    ...list.filter((p) => p.over).map((p) => ({ k: `o${p._id}`, text: `${p.title} is over its budget`, detail: `${peso(p.obligated)} obligated of ${peso(p.allocated)} allocated`, to: `${base}/budget`, tone: 'danger' })),
    ...list.filter((p) => p.endDate && new Date(p.endDate).getTime() < now && !['implemented', 'liquidated'].includes(p.stage) && !suggested.has(String(p._id)))
      .map((p) => ({ k: `d${p._id}`, text: `${p.title} is past its end date`, detail: `Ended ${new Date(p.endDate).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}, still ${statusLabel(p.stage)}`, to: `${base}/programs?open=${p._id}`, tone: 'warning' })),
    ...list.filter((p) => p.stage === 'ongoing' && p.allocated > 0 && p.obligated === 0)
      .map((p) => ({ k: `z${p._id}`, text: `${p.title} has nothing obligated yet`, detail: `Ongoing, with ${peso(p.allocated)} allocated`, to: `${base}/programs?open=${p._id}`, tone: 'info' })),
  ];
  return (
    <ChartFrame loading={loading} error={error} empty={!items.length && !suggestions.length} emptyText="Nothing needs attention. Programs are within budget and on schedule.">
      <ul className="divide-y divide-border">
        {renderSuggestion && suggestions.map((x) => <li key={`s${x._id}`} className="py-1">{renderSuggestion(x)}</li>)}
        {items.slice(0, 6).map((x) => (
          <li key={x.k}>
            <Link to={x.to} className="-mx-2 flex items-start gap-2.5 rounded-lg px-2 py-2.5 hover:bg-surface2/60">
              <span aria-hidden="true" className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', x.tone === 'danger' ? 'bg-danger' : x.tone === 'warning' ? 'bg-warning' : 'bg-info')} />
              <span className="min-w-0"><span className="block text-sm font-semibold text-fg">{x.text}</span><span className="block text-xs text-muted">{x.detail}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </ChartFrame>
  );
}

/* ── exact figures per program (Treasurer) ──────────────────────────────── */

export function ProgramFinanceTable({ flow, loading, error }) {
  const list = flow?.programs || [];
  const t = flow?.total || {};
  const H = ['Program', 'Allocated', 'Obligated', 'Paid out', 'Unpaid', 'Not yet obligated'];
  if (loading) return <div className="h-40 animate-pulse rounded-lg bg-surface2" role="status"><span className="sr-only">Loading…</span></div>;
  if (error) return <Empty>Could not load these figures. Refresh the page to try again.</Empty>;
  if (!list.length) return <Empty>No programs for this year yet.</Empty>;
  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <caption className="sr-only">Money per program, {flow.fiscalYear}</caption>
        <thead><tr className="border-b border-border text-xs text-muted">{H.map((h, i) => <th key={h} scope="col" className={cn('px-2 pb-2 font-medium', i ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-border">
          {list.map((p) => (
            <tr key={p._id}>
              <th scope="row" className="max-w-[14rem] truncate px-2 py-2.5 text-left font-semibold text-fg">{p.title}</th>
              <td className="px-2 py-2.5 text-right tabular-nums text-fg">{peso(p.allocated)}</td>
              <td className={cn('px-2 py-2.5 text-right tabular-nums', p.over ? 'font-semibold text-danger' : 'text-fg')}>{peso(p.obligated)}</td>
              <td className="px-2 py-2.5 text-right tabular-nums text-fg">{peso(p.disbursed)}</td>
              <td className={cn('px-2 py-2.5 text-right tabular-nums', p.unpaid > 0 ? 'text-warning' : 'text-fg')}>{peso(p.unpaid)}</td>
              <td className={cn('px-2 py-2.5 text-right tabular-nums', p.uncommitted < 0 ? 'text-danger' : 'text-fg')}>{peso(p.uncommitted)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="border-t-2 border-border font-bold text-fg">
          <th scope="row" className="px-2 pt-2.5 text-left">Total</th>
          {[t.allocated, t.obligated, t.disbursed, t.unpaid, t.uncommitted].map((v, i) => <td key={i} className="px-2 pt-2.5 text-right tabular-nums">{peso(v)}</td>)}
        </tr></tfoot>
      </table>
      <p className="mt-2 px-2 text-[11px] text-subtle">Totals add the programs once; projects and activities sit inside their program and are not added again.</p>
    </div>
  );
}
