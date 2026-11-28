// A member's avatar: their character (when `avatar` holds a look), else their photo or initials.
// Public lists (leaderboards) pass only the look — never the photo.
import { useState } from 'react';
import { cn } from '../../lib/utils';
import Character from './Character';

const PX = { sm: 32, md: 40, lg: 56, xl: 96, '2xl': 128 };
const TEXT = { sm: 'text-[11px]', md: 'text-sm', lg: 'text-base', xl: 'text-2xl', '2xl': 'text-4xl' };
const initials = (name = '') => {
  const p = name.trim().split(/\s+/).filter(Boolean);
  return !p.length ? '?' : p.length === 1 ? p[0][0].toUpperCase() : (p[0][0] + p[p.length - 1][0]).toUpperCase();
};

export default function GameAvatar({ name, photo, avatar, size = 'md', className }) {
  const [broken, setBroken] = useState(false);
  const px = PX[size] || PX.md;
  if (avatar && typeof avatar === 'object') {
    return <Character look={avatar} size={px} title={name ? `${name}’s avatar` : 'Avatar'} className={cn('shrink-0 rounded-full ring-2 ring-surface', className)} />;
  }
  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/15 font-bold text-primary ring-2 ring-surface', TEXT[size], className)} style={{ width: px, height: px }}>
      {photo && !broken ? <img src={photo} alt="" className="h-full w-full object-cover" onError={() => setBroken(true)} /> : initials(name)}
    </span>
  );
}
