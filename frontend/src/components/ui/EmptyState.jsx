import { cn } from '../../lib/utils';

// `icon` is still accepted by callers but not drawn: an empty list is said in words.
export default function EmptyState({ title, description, action, className }) {
  return (
    <div className={cn('rounded-xl border border-dashed border-border bg-surface px-5 py-8 text-center', className)}>
      <h3 className="text-base font-semibold text-fg">{title}</h3>
      {description && <p className="mx-auto mt-1 max-w-md text-sm text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
