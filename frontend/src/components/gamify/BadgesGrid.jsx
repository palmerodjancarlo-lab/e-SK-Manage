// A member's badges (achievements): earned ones in colour, the rest with their progress.
// They come from what members already do and never add points.
import { useQuery } from '@tanstack/react-query';
import { Check, Trophy } from 'lucide-react';
import api from '../../lib/api';
import { cn } from '../../lib/utils';
import { ACHIEVEMENT_ICONS } from '../../lib/avatarStyles';
import { Spinner } from '../ui';

export default function BadgesGrid() {
  const q = useQuery({ queryKey: ['gamification'], queryFn: async () => (await api.get('/gamification/me')).data });
  if (q.isLoading) return <div className="grid place-items-center py-12"><Spinner /></div>;
  const list = q.data?.achievements || [];
  const earned = list.filter((a) => a.earned).length;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted"><span className="font-semibold text-fg">{earned} of {list.length}</span> badges earned. Some also unlock parts for your avatar.</p>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((a) => {
          const Icon = ACHIEVEMENT_ICONS[a.icon] || Trophy;
          return (
            <li key={a.key} className={cn('flex items-start gap-3 rounded-xl border p-3', a.earned ? 'border-gold/60 bg-gold/10' : 'border-border bg-surface')}>
              <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', a.earned ? 'bg-gold text-gold-fg' : 'bg-surface2 text-subtle')}>
                <Icon aria-hidden="true" className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-fg">{a.title}{a.earned && <Check aria-label="Earned" className="h-4 w-4 text-success" />}</p>
                <p className="text-xs text-muted">{a.description}</p>
                {!a.earned && a.need > 1 && (
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={a.have} aria-valuemin={0} aria-valuemax={a.need} aria-label={`${a.title} progress`}>
                      <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((a.have / a.need) * 100)}%` }} />
                    </div>
                    <span className="text-[11px] tabular-nums text-muted">{a.have}/{a.need}</span>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
