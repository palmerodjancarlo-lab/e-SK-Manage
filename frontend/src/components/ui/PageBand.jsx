// A page's header band: the SK night blue with the page title, a line of
// real facts from the page's own records (never a slogan), and the page's main actions.
import { cn } from '../../lib/utils';

export default function PageBand({ title, facts = [], actions, className }) {
  const shown = facts.filter(Boolean);
  return (
    <section
      className={cn('relative isolate mb-5 overflow-hidden rounded-3xl bg-brand text-brand-fg', className)}
      style={{ backgroundImage: 'radial-gradient(55% 140% at 100% 0%, rgb(0 56 168 / 0.55), transparent 70%), radial-gradient(35% 90% at 0% 100%, rgb(252 209 22 / 0.10), transparent 70%)' }}
    >
      <div className="flex flex-col gap-5 p-4 sm:p-7 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <div className="min-w-0">
            <h1 className="text-balance font-display text-2xl font-bold leading-tight sm:text-[1.875rem]">{title}</h1>
            {/* phones: one fact per line; wider: on one line with dots between */}
            {shown.length > 0 && (
              <ul className="mt-1.5 flex flex-col gap-0.5 text-sm text-brand-fg/75 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2.5 sm:gap-y-1">
                {shown.map((f, i) => (
                  <li key={i} className="flex items-center gap-2.5">
                    {i > 0 && <span aria-hidden="true" className="hidden h-1 w-1 rounded-full bg-brand-fg/40 sm:block" />}
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        {/* phones: two buttons a row, the last (the main action) across the full width */}
        {actions && <div className="grid shrink-0 grid-cols-2 gap-2 [&>*:last-child]:col-span-2 [&>*]:justify-center [&>*]:whitespace-nowrap max-sm:[&>*]:px-2.5 sm:flex sm:flex-wrap sm:items-center sm:[&>*]:justify-start">{actions}</div>}
      </div>
    </section>
  );
}
