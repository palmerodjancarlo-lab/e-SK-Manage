// A program's stage as a 4-step track: Proposed → Ongoing → Implemented → Liquidated.
// Each step is labelled, so the stage never depends on colour alone.
import { Check, XCircle } from 'lucide-react';
import { STAGE_FLOW, stageOf, statusLabel } from '../../lib/programs';
import { cn } from '../../lib/utils';

// `labelOf` lets the member portal use plain words (memberStageLabel) instead of the official terms
export default function StageTrack({ status, compact = false, className, labelOf = statusLabel }) {
  const stage = stageOf(status);
  if (stage === 'cancelled') {
    return (
      <p className={cn('inline-flex items-center gap-1.5 text-xs font-semibold text-danger', className)}>
        <XCircle aria-hidden="true" className="h-4 w-4" /> Cancelled
      </p>
    );
  }
  const at = STAGE_FLOW.indexOf(stage);
  return (
    <ol className={cn('flex items-start', className)} aria-label={`Stage: ${labelOf(stage)}, step ${at + 1} of ${STAGE_FLOW.length}`}>
      {STAGE_FLOW.map((s, i) => {
        const done = i < at;
        const here = i === at;
        return (
          <li key={s} className="flex min-w-0 flex-1 flex-col items-center text-center" aria-current={here ? 'step' : undefined}>
            <div className="flex w-full items-center">
              <span className={cn('h-0.5 flex-1', i === 0 ? 'invisible' : i <= at ? 'bg-primary' : 'bg-border')} />
              <span className={cn('flex shrink-0 items-center justify-center rounded-full text-xs font-bold',
                compact ? 'h-4 w-4' : 'h-5 w-5',
                done ? 'bg-primary text-primary-fg' : here ? 'bg-primary text-primary-fg ring-4 ring-primary/15' : 'border-2 border-border bg-surface text-subtle')}>
                {done ? <Check aria-hidden="true" className="h-3 w-3" /> : i + 1}
              </span>
              <span className={cn('h-0.5 flex-1', i === STAGE_FLOW.length - 1 ? 'invisible' : i < at ? 'bg-primary' : 'bg-border')} />
            </div>
            {/* each label stays inside its own step, so neighbours never run together on a narrow card */}
            <span title={labelOf(s)} className={cn('mt-1 w-full truncate px-0.5 text-xs', here ? 'font-bold text-fg' : 'text-subtle')}>{labelOf(s)}</span>
          </li>
        );
      })}
    </ol>
  );
}
