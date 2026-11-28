// "To Do": the top of every SK dashboard. Only what is waiting on this person, each with one
// clear action. When nothing is waiting it says so, so an empty list never looks broken.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/utils';

// items: [{ key, text, detail, action, to, show }]; rows with show === false are left out.
// extra: rows the caller renders itself (e.g. PPA stages due), counted so the empty state is right.
// limit: show only the first rows, with "Show all" for the rest
export default function ToDo({ items = [], extra = null, extraCount = 0, loading = false, className, limit, title = 'To Do', bare = false }) {
  const [all, setAll] = useState(false);
  const every = items.filter((i) => i.show !== false);
  const rows = limit && !all ? every.slice(0, limit) : every;
  const empty = !loading && rows.length === 0 && extraCount === 0;
  return (
    <section aria-labelledby="todo-title" className={cn('flex min-w-0 flex-col', bare ? '' : 'rounded-3xl border border-border bg-surface p-5 shadow-card', className)}>
      <h2 id="todo-title" className={cn('flex items-center gap-2 text-base font-bold text-fg', bare && 'sr-only')}>
        {title}
        {!loading && every.length + extraCount > 0 && <span className="min-w-[1.5rem] rounded-md bg-gold px-1.5 py-0.5 text-center text-xs font-bold tabular-nums text-gold-fg">{every.length + extraCount}</span>}
      </h2>
      {loading ? <div className="mt-4 h-24 animate-pulse rounded-xl bg-surface2" />
        : empty ? (
          <p className="mt-3 text-sm text-muted">Nothing needs your action right now.</p>
        ) : (
          <ul className="-mx-2 mt-2 divide-y divide-border">
            {rows.map((i) => {
              return (
                <li key={i.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-2 py-3">
                  <span className="min-w-0 flex-1 basis-40">
                    <span className="block text-sm font-semibold text-fg">{i.text}</span>
                    {i.detail && <span className="block text-xs text-muted">{i.detail}</span>}
                  </span>
                  <Link to={i.to} className="inline-flex h-10 shrink-0 items-center rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-primary transition-colors hover:border-primary/40 hover:bg-primary/5">{i.action}</Link>
                </li>
              );
            })}
            {extra}
          </ul>
        )}
      {!loading && limit && every.length > limit && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 inline-flex min-h-[40px] items-center self-start text-sm font-semibold text-primary hover:underline">
          {all ? 'Show fewer' : `Show all ${every.length}`}
        </button>
      )}
    </section>
  );
}
