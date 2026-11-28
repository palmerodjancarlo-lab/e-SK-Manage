// A KK member's character avatar — "Avataaars" art by Pablo Stanley (free for personal and
// commercial use), drawn by DiceBear from the member's chosen parts and colours.
// Idle animation: a gentle bob, and a blink (the same character with closed eyes shows for a
// moment). Still for people who prefer reduced motion, and when `animated` is off.
import { useMemo } from 'react';
import { createAvatar } from '@dicebear/core';
import * as avataaars from '@dicebear/avataaars';
import { toOptions } from '../../lib/character';
import { cn } from '../../lib/utils';

const cache = new Map();
const uri = (look, closedEyes, zoom = false) => {
  const key = JSON.stringify([look, closedEyes, zoom]);
  if (!cache.has(key)) {
    if (cache.size > 300) cache.clear();
    cache.set(key, createAvatar(avataaars, toOptions(look, { closedEyes, zoom })).toDataUri());
  }
  return cache.get(key);
};

export default function Character({ look, size = 96, title, className, animated = true, decorative = false, zoom = false }) {
  const open = useMemo(() => uri(look, false, zoom), [look, zoom]);
  const closed = useMemo(() => (animated ? uri(look, true, zoom) : null), [look, animated, zoom]);
  const label = decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': title || 'Avatar' };
  return (
    <span {...label} className={cn('relative inline-block shrink-0 overflow-hidden rounded-full', className)} style={{ width: size, height: size }}>
      <span className={cn('absolute inset-0', animated && 'char-bob')}>
        <img src={open} alt="" width={size} height={size} draggable={false} className="block h-full w-full" />
        {closed && <img src={closed} alt="" width={size} height={size} draggable={false} className="char-blink absolute inset-0 block h-full w-full" />}
      </span>
    </span>
  );
}
