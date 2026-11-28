import { cn } from '../../lib/utils';

// Title on the left, actions on the right. The action group never shrinks (so its buttons stay
// side by side); below `lg` it moves under the title instead of squeezing beside it.
export default function PageHeader({ title, description, actions, className }) {
  return (
    <div
      className={cn(
        'mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between',
        className
      )}
    >
      <div className="min-w-0 lg:flex-1">
        <h1 className="text-balance font-display text-2xl font-bold text-fg sm:text-[1.75rem]">{title}</h1>
        {description && <p className="mt-1.5 text-sm text-muted sm:text-base">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-nowrap lg:justify-end">{actions}</div>}
    </div>
  );
}
