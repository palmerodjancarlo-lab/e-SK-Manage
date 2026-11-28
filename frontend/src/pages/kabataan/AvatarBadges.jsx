// pages/kabataan/AvatarBadges.jsx — "My Avatar": KK members build their own character from the
// "Avataaars" illustrations (Pablo Stanley). Parts are free, bought with points (spent like
// rewards — the year total and level stay the same), or unlocked by joining SK activities.
// Colours are free. The character shows on the leaderboard and the member's pages.
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Lock, Star, Check, RotateCcw } from 'lucide-react';
import api from '../../lib/api';
import { useAuth } from '../../context/auth-store';
import { useConfirm } from '../../context/confirm-store';
import { cn } from '../../lib/utils';
import { DEFAULT_LOOK, partStyle } from '../../lib/character';
import Character from '../../components/gamify/Character';
import { Button, Card, CardContent, PageHeader, Spinner } from '../../components/ui';

// Previews of these parts zoom in on the face
const FACE_PARTS = ['hair', 'eyes', 'eyebrows', 'mouth', 'accessory', 'facialHair'];
const HEAD_WEAR = ['hat', 'hijab', 'turban', 'winterHat1', 'winterHat02', 'winterHat03', 'winterHat04'];
// Each tab: sections of parts and/or colours
const TABS = [
  { key: 'skin', label: 'Skin', sections: [{ colors: 'skin', title: 'Skin tone' }] },
  { key: 'hair', label: 'Hair', sections: [{ part: 'hair' }, { colors: 'hairColor', title: 'Hair colour' }, { colors: 'hatColor', title: 'Hat or scarf colour', when: (l) => HEAD_WEAR.includes(partStyle(l.hair)) }] },
  { key: 'face', label: 'Face', sections: [{ part: 'eyes', title: 'Eyes' }, { part: 'eyebrows', title: 'Eyebrows' }, { part: 'mouth', title: 'Mouth' }] },
  { key: 'top', label: 'Clothes', sections: [{ part: 'top' }, { colors: 'topColor', title: 'Colour' }, { part: 'graphic', title: 'Shirt print', when: (l) => partStyle(l.top) === 'graphicShirt' }] },
  { key: 'accessory', label: 'Glasses', sections: [{ part: 'accessory', none: 'No glasses' }] },
  { key: 'facialHair', label: 'Beard', sections: [{ part: 'facialHair', none: 'None' }] },
  { key: 'bg', label: 'Background', sections: [{ colors: 'bg', title: 'Background' }] },
];

function Swatches({ colors, value, onPick, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2.5">
      {colors.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={value === c} aria-label={`#${c}`} onClick={() => onPick(c)}
          className={cn('h-10 w-10 rounded-full ring-offset-2 ring-offset-surface transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
            value === c ? 'ring-2 ring-primary' : 'ring-1 ring-border')}
          style={{ background: `#${c}` }} />
      ))}
    </div>
  );
}

function Tile({ label, look, selected, onClick, badge, locked, zoom }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected}
      className={cn('flex flex-col items-center gap-1.5 rounded-2xl border p-2.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        selected ? 'border-primary bg-primary/[0.07]' : 'border-border bg-surface hover:border-primary/40')}>
      <span className={cn('relative', locked && 'opacity-40 grayscale')}>
        <Character look={look} size={80} animated={false} decorative zoom={zoom} />
        {selected && <span className="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-fg"><Check aria-hidden="true" className="h-3.5 w-3.5" /></span>}
      </span>
      <span className="text-xs font-semibold text-fg">{label}</span>
      {badge}
    </button>
  );
}

export default function AvatarBadges() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [tab, setTab] = useState('hair');
  const q = useQuery({ queryKey: ['gamification'], queryFn: async () => (await api.get('/gamification/me')).data });
  // What the member is trying on; until they change something it is their saved look
  const [edit, setEdit] = useState(null);
  const saved = q.data?.look;
  const draft = edit ?? saved;
  const setDraft = (fn) => setEdit((x) => (typeof fn === 'function' ? fn(x ?? saved) : fn));

  const refresh = () => ['gamification', 'my-points', 'leaderboard', 'profile'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const save = useMutation({
    mutationFn: () => api.put('/gamification/look', draft),
    onSuccess: async () => { toast.success('Avatar saved!'); await qc.invalidateQueries({ queryKey: ['gamification'] }); setEdit(null); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save.'),
  });
  const buy = useMutation({
    mutationFn: (item) => api.post(`/gamification/items/${item.key}/get`),
    onSuccess: (r, item) => { toast.success(r.data.message); setDraft((d) => ({ ...d, [item.kind]: item.key })); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not get it.'),
  });
  const changed = useMemo(() => !!draft && !!saved && Object.keys(DEFAULT_LOOK).some((k) => (draft[k] || '') !== (saved[k] || '')), [draft, saved]);

  if (q.isLoading || !draft) return <div className="grid place-items-center py-20"><Spinner /></div>;
  if (q.isError) return <p className="text-sm text-danger">{q.error.response?.data?.message || 'Could not load your avatar.'}</p>;
  const d = q.data;
  const t = TABS.find((x) => x.key === tab);

  const pick = async (item) => {
    if (item.usable) { setDraft((x) => ({ ...x, [item.kind]: item.key })); return; }
    if (item.unlock) { toast(`Unlock “${item.name}” with the “${item.unlockTitle}” badge.`); return; }
    if (item.cost > d.spendable) { toast.error(`You need ${item.cost - d.spendable} more points for ${item.name}.`); return; }
    if (await confirm({ title: `Get ${item.name}?`, message: `It costs ${item.cost} of your ${d.spendable} points. Your points for the year and your award level stay the same.`, confirmLabel: `Get it for ${item.cost} points` })) buy.mutate(item);
  };
  const badgeFor = (i) => (i.usable ? null : i.unlock
    ? <span className="inline-flex items-center gap-1 text-[11px] text-muted"><Lock aria-hidden="true" className="h-3 w-3" />{i.unlockTitle}</span>
    : <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold', i.cost <= d.spendable ? 'bg-gold text-gold-fg' : 'bg-surface2 text-muted')}><Star aria-hidden="true" className="h-3 w-3 fill-current" />{i.cost}</span>);

  return (
    <div className="space-y-6">
      <PageHeader title="My Avatar" description="Build your own character. Join SK activities to unlock more." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <Card className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <CardContent className="flex flex-col items-center gap-4 text-center">
            <Character look={draft} size={220} title="Your avatar" className="shadow-card" />
            <div>
              <p className="font-display text-xl font-bold text-fg">{user?.firstName} {user?.lastName}</p>
              <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-gold px-3 py-1 text-sm font-bold text-gold-fg"><Star aria-hidden="true" className="h-4 w-4 fill-current" /> {d.spendable} points to spend</p>
            </div>
            <div className="flex w-full gap-2">
              <Button variant="outline" className="flex-1" disabled={!changed || save.isPending} onClick={() => setEdit(null)}><RotateCcw className="h-4 w-4" /> Undo</Button>
              <Button className="flex-1" disabled={!changed} loading={save.isPending} onClick={() => save.mutate()}>Save</Button>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardContent className="space-y-5">
            <div className="flex gap-1 overflow-x-auto rounded-xl bg-surface2 p-1" role="tablist" aria-label="Avatar parts">
              {TABS.map((x) => (
                <button key={x.key} type="button" role="tab" aria-selected={tab === x.key} onClick={() => setTab(x.key)}
                  className={cn('min-h-[38px] shrink-0 rounded-lg px-3.5 text-sm font-semibold', tab === x.key ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>{x.label}</button>
              ))}
            </div>

            {t.sections.filter((s) => !s.when || s.when(draft)).map((s) => (
              <section key={s.part || s.colors}>
                {s.title && <p className="mb-2 text-sm font-semibold text-fg">{s.title}</p>}
                {s.colors ? (
                  <Swatches colors={d.colors[s.colors]} value={draft[s.colors]} label={s.title} onPick={(c) => setDraft((x) => ({ ...x, [s.colors]: c }))} />
                ) : (
                  <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 xl:grid-cols-5">
                    {s.none && <Tile zoom={FACE_PARTS.includes(s.part)} label={s.none} look={{ ...draft, [s.part]: '' }} selected={!draft[s.part]} onClick={() => setDraft((x) => ({ ...x, [s.part]: '' }))} />}
                    {d.items.filter((i) => i.kind === s.part).map((i) => (
                      <Tile key={i.key} zoom={FACE_PARTS.includes(s.part)} label={i.name} look={{ ...draft, [i.kind]: i.key, ...(i.kind === 'graphic' ? { top: 'top-graphicShirt' } : {}) }}
                        selected={draft[s.part] === i.key} locked={!i.usable && !!i.unlock} badge={badgeFor(i)} onClick={() => pick(i)} />
                    ))}
                  </div>
                )}
              </section>
            ))}
            <p className="border-t border-border pt-3 text-[11px] text-subtle">Avatar art: “Avataaars” by Pablo Stanley, drawn with DiceBear.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
