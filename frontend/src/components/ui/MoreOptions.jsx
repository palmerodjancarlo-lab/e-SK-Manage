// Optional settings folded away so a form stays short; opens by itself when something is set.
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';

export default function MoreOptions({ title = 'More options', summary, defaultOpen = false, children, className }) {
  return (
    <details open={defaultOpen} className={cn('group rounded-xl border border-border', className)}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 text-sm font-semibold text-fg [&::-webkit-details-marker]:hidden">
        <span>{title}{summary && <span className="ml-2 font-normal text-muted">{summary}</span>}</span>
        <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-4 border-t border-border p-3">{children}</div>
    </details>
  );
}
