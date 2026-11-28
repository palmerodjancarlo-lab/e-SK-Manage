// SK: the character avatar parts KK members can use — change a price (0 = free), or take one out.
// Parts unlocked by an achievement have no price.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../lib/api';
import Character from './Character';
import { Button, Card, CardContent, Input, Spinner } from '../ui';

const KIND = { hair: 'Hair', eyes: 'Eyes', eyebrows: 'Eyebrows', mouth: 'Mouth', top: 'Clothes', graphic: 'Shirt print', accessory: 'Glasses', facialHair: 'Beard' };

function Row({ item, onSaved }) {
  const [cost, setCost] = useState(String(item.cost));
  const m = useMutation({
    mutationFn: (body) => api.put(`/gamification/items/${item.key}`, body),
    onSuccess: () => { toast.success('Saved.'); onSaved(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });
  return (
    <li className="flex flex-wrap items-center gap-3 py-2.5">
      <Character look={{ [item.kind]: item.key, ...(item.kind === 'graphic' ? { top: 'top-graphicShirt' } : {}) }} size={44} animated={false} decorative />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-fg">{item.name}</p>
        <p className="text-xs text-muted">{KIND[item.kind]}{item.unlock ? ' · unlocked by an achievement' : item.cost ? '' : ' · free'}{item.isActive ? '' : ' · taken out'}</p>
      </div>
      {!item.unlock && (
        <div className="flex items-center gap-2">
          <Input aria-label={`${item.name} price in points`} type="number" min="0" max="1000" value={cost} onChange={(e) => setCost(e.target.value)} className="w-24" />
          <Button size="sm" variant="outline" disabled={String(item.cost) === cost || m.isPending} onClick={() => m.mutate({ cost: Number(cost) })}>Save</Button>
        </div>
      )}
      <Button size="sm" variant="ghost" disabled={m.isPending} onClick={() => m.mutate({ isActive: !item.isActive })}>{item.isActive ? 'Take out' : 'Put back'}</Button>
    </li>
  );
}

export default function AvatarItemsAdmin() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['avatar-items'], queryFn: async () => (await api.get('/gamification/items')).data.items || [] });
  return (
    <Card>
      <CardContent>
        <h2 className="font-bold text-fg">Avatar parts</h2>
        <p className="mt-0.5 text-sm text-muted">Parts members build their character from. A price above 0 is spent like a reward; their year total and award level stay the same.</p>
        {q.isLoading ? <div className="grid place-items-center py-8"><Spinner /></div> : (
          <ul className="mt-2 divide-y divide-border">
            {(q.data || []).map((i) => <Row key={`${i.key}-${i.cost}-${i.isActive}`} item={i} onSaved={() => qc.invalidateQueries({ queryKey: ['avatar-items'] })} />)}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
