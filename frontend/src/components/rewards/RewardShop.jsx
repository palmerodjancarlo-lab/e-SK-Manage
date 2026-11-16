// The member's reward catalog: what they can redeem with their points, and their requests.
// Redeeming deducts points right away and reserves the item; the member shows the code to an
// SK officer to claim it. Spending never lowers the yearly total that sets the recognition level.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Gift, Star, Package, Ticket } from 'lucide-react';
import api from '../../lib/api';
import { Button, Modal, Spinner, EmptyState } from '../ui';
import { cn } from '../../lib/utils';

const STATUS = {
  pending: { label: 'Waiting for pickup', cls: 'bg-gold/30 text-fg' },
  claimed: { label: 'Claimed', cls: 'bg-success/12 text-success' },
  rejected: { label: 'Not approved', cls: 'bg-danger/10 text-danger' },
  cancelled: { label: 'Cancelled', cls: 'bg-surface2 text-muted' },
};
const when = (d) => new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });

export default function RewardShop({ spendable = 0, verified = true }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(null);
  const rewardsQ = useQuery({ queryKey: ['rewards'], queryFn: async () => (await api.get('/rewards')).data.rewards || [] });
  const mineQ = useQuery({ queryKey: ['my-redemptions'], queryFn: async () => (await api.get('/rewards/redemptions/mine')).data.redemptions || [] });
  const refresh = () => ['rewards', 'my-redemptions', 'my-points'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  const redeem = useMutation({
    mutationFn: (id) => api.post(`/rewards/${id}/redeem`),
    onSuccess: (r) => { toast.success(r.data?.message || 'Request sent.', { duration: 6000 }); setConfirm(null); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not redeem this reward.'),
  });
  const cancel = useMutation({
    mutationFn: (id) => api.put(`/rewards/redemptions/${id}/cancel`),
    onSuccess: (r) => { toast.success(r.data?.message || 'Request cancelled.'); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not cancel the request.'),
  });

  const rewards = rewardsQ.data || [];
  const mine = mineQ.data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-3xl bg-brand p-6 text-white sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-white/70">Points you can spend</p>
          <p className="mt-1 inline-flex items-center gap-2 font-display text-4xl font-bold tracking-[-0.04em] tabular-nums"><Star aria-hidden="true" className="h-7 w-7 fill-gold text-gold" />{spendable}</p>
        </div>
        <p className="max-w-sm text-sm text-white/75">Redeeming spends points but never lowers your yearly total or your recognition level.</p>
      </div>

      {!verified && <p className="rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-fg">Rewards open once the SK Chairperson verifies your residency.</p>}

      {rewardsQ.isLoading ? <div className="flex justify-center py-12"><Spinner className="h-7 w-7 text-primary" /></div>
        : rewards.length === 0 ? <EmptyState icon={Gift} title="No rewards yet" description="The SK will add rewards you can redeem with your points." />
        : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {rewards.map((r) => {
              const out = r.stock === 0;
              const short = Math.max(0, r.pointsRequired - spendable);
              const pending = mine.some((m) => m.status === 'pending' && String(m.reward) === String(r._id));
              const can = verified && !out && !short && !pending;
              return (
                <li key={r._id} className="flex flex-col rounded-3xl border border-border bg-surface p-5 shadow-card">
                  <div className="flex items-start justify-between gap-3">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gold text-gold-fg"><Gift aria-hidden="true" className="h-5 w-5" /></span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-sm font-bold tabular-nums text-primary"><Star aria-hidden="true" className="h-3.5 w-3.5" />{r.pointsRequired} pts</span>
                  </div>
                  <p className="mt-4 font-display text-lg font-bold leading-snug text-fg">{r.title}</p>
                  {r.description && <p className="mt-1 text-sm text-muted">{r.description}</p>}
                  {r.stock !== -1 && <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-subtle"><Package aria-hidden="true" className="h-4 w-4" />{out ? 'Out of stock' : `${r.stock} left`}</p>}
                  <div className="mt-auto pt-4">
                    <Button className={cn('w-full', !can && 'bg-surface2 text-muted shadow-none disabled:opacity-100')} disabled={!can} onClick={() => setConfirm(r)}>
                      {pending ? 'Request waiting' : out ? 'Out of stock' : short ? `${short} more point${short === 1 ? '' : 's'} needed` : 'Redeem'}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

      <section>
        <h2 className="font-display text-lg font-bold text-fg">My requests</h2>
        {mine.length === 0 ? <p className="mt-2 text-sm text-muted">Rewards you redeem appear here with the code to show the SK.</p> : (
          <ul className="mt-3 divide-y divide-border rounded-3xl border border-border bg-surface shadow-card">
            {mine.map((m) => (
              <li key={m._id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <Ticket aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-fg">{m.rewardTitle}</p>
                  <p className="text-xs text-subtle">{m.code} · {m.points} pts · {when(m.createdAt)}{m.note ? ` · ${m.note}` : ''}</p>
                </div>
                <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-bold', STATUS[m.status]?.cls)}>{STATUS[m.status]?.label || m.status}</span>
                {m.status === 'pending' && (
                  <Button variant="subtle" size="sm" className="h-9" loading={cancel.isPending && cancel.variables === m._id} onClick={() => cancel.mutate(m._id)}>Cancel</Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {confirm && (
        <Modal open onClose={() => setConfirm(null)} size="sm" title={`Redeem ${confirm.title}?`}
          footer={<><Button variant="ghost" onClick={() => setConfirm(null)}>Not now</Button><Button loading={redeem.isPending} onClick={() => redeem.mutate(confirm._id)}>Redeem for {confirm.pointsRequired} pts</Button></>}>
          <p className="text-sm text-fg">{confirm.pointsRequired} points will be deducted now, leaving you {spendable - confirm.pointsRequired}. You’ll get a code to show an SK officer when you pick it up. You can cancel while it is waiting and get the points back.</p>
        </Modal>
      )}
    </div>
  );
}
