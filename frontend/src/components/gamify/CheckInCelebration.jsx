// After a QR check-in: the points just earned, progress to the next award level, and any
// achievement this check-in unlocked (the ISO evaluators: feedback that makes it fun).
import { Link } from 'react-router-dom';
import { Star, Hourglass, Trophy } from 'lucide-react';
import { Button, Modal } from '../ui';
import { ACHIEVEMENT_ICONS } from '../../lib/avatarStyles';

export default function CheckInCelebration({ data, onClose }) {
  if (!data) return null;
  const { result, before, after, points } = data;
  const earnedBefore = new Set((before?.achievements || []).filter((a) => a.earned).map((a) => a.key));
  const fresh = (after?.achievements || []).filter((a) => a.earned && !earnedBefore.has(a.key));
  const gained = result?.pointsAwarded || 0;
  const held = !!result?.pointsHeld;
  const next = points?.next;
  const pct = next ? Math.min(100, Math.round(((points?.total || 0) / next.min) * 100)) : 100;
  return (
    <Modal open onClose={onClose} size="sm" title="You’re checked in!"
      footer={<>
        {fresh.length > 0 && <Link to="/kabataan/rewards?tab=badges" onClick={onClose}><Button variant="outline">See your badges</Button></Link>}
        <Button onClick={onClose}>Done</Button>
      </>}>
      <div className="space-y-5 text-center">
        <div>
          <p className="mx-auto inline-flex items-center gap-2 rounded-full bg-gold px-5 py-2 font-display text-3xl font-extrabold text-gold-fg motion-safe:animate-pop">
            <Star aria-hidden="true" className="h-7 w-7 fill-current" /> +{gained}
          </p>
          <p className="mt-2 text-sm text-muted">{result?.message}</p>
          {held && <p className="mt-2 inline-flex items-start gap-1.5 text-sm font-medium text-fg"><Hourglass aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warning" /> These points are held until the SK verifies your residency.</p>}
        </div>

        {points && !held && (
          <div className="text-left">
            <div className="mb-1.5 flex items-baseline justify-between text-sm">
              <span className="font-semibold text-fg">{points.total} points this year</span>
              <span className="text-xs text-muted">{next ? `${next.need} more to ${next.label}` : `${points.levelLabel}, the highest level`}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress to the next award level">
              <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}

        {fresh.length > 0 && (
          <div className="rounded-xl border border-gold/60 bg-gold/10 p-3 text-left">
            <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-fg"><Trophy aria-hidden="true" className="h-4 w-4" /> New achievement{fresh.length > 1 ? 's' : ''}!</p>
            <ul className="space-y-2">
              {fresh.map((a) => {
                const Icon = ACHIEVEMENT_ICONS[a.icon] || Trophy;
                return (
                  <li key={a.key} className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold text-gold-fg"><Icon aria-hidden="true" className="h-[18px] w-[18px]" /></span>
                    <span className="text-sm"><span className="font-semibold text-fg">{a.title}</span><span className="block text-xs text-muted">{a.description}</span></span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}
