// "What members see" (team, 2026-12-01): the KK members' Budget and Programs pages, exactly as members
// see them, inside the officers' console, so the SK can check its transparency without switching
// accounts. Nothing here can be changed.
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Eye } from 'lucide-react';
import { cn } from '../../lib/utils';
import KabBudget from '../kabataan/Budget';
import KabPrograms from '../kabataan/Programs';

const TABS = [['budget', 'Budget'], ['programs', 'Programs']];

export function PreviewNote() {
  return (
    <p className="mb-4 flex items-start gap-2 rounded-xl border border-primary/25 bg-primary/5 px-4 py-3 text-sm text-fg">
      <Eye aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      <span>This is what KK members see, read-only. Programs show once they are Ongoing; Proposed ones stay hidden.</span>
    </p>
  );
}

export default function Transparency() {
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const tab = params.get('tab') === 'programs' ? 'programs' : 'budget';
  return (
    <>
      <PreviewNote />
      <div className="mb-5 inline-flex rounded-xl border border-border bg-surface p-1" role="tablist" aria-label="Member pages">
        {TABS.map(([k, label]) => (
          <Link key={k} to={`${pathname}?tab=${k}`} role="tab" aria-selected={tab === k}
            className={cn('inline-flex min-h-[40px] items-center rounded-lg px-4 text-sm font-semibold transition', tab === k ? 'bg-primary text-primary-fg' : 'text-muted hover:text-fg')}>
            {label}
          </Link>
        ))}
      </div>
      {tab === 'budget' ? <KabBudget /> : <KabPrograms />}
    </>
  );
}
