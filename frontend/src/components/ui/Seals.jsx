// The four official seals, in the order the SK's own documents use: Municipality of Santa Cruz,
// Barangay Tawiran, Sangguniang Kabataan ng Tawiran, Bagong Pilipinas.
import { cn } from '../../lib/utils';

const SEALS = [
  { src: '/logos/municipality-santa-cruz.png', name: 'Municipality of Santa Cruz' },
  { src: '/logos/barangay-tawiran.png', name: 'Barangay Tawiran' },
  { src: '/logos/sk-tawiran.png', name: 'Sangguniang Kabataan ng Tawiran' },
  { src: '/logos/bagong-pilipinas.png', name: 'Bagong Pilipinas' },
];

/** size: tailwind h/w classes for each seal; `onDark` puts each seal on a white disc */
/** `eager`: above the fold (masthead, sign-in panel) — load first instead of lazily */
export default function Seals({ className, size = 'h-12 w-12', onDark = false, eager = false }) {
  return (
    <ul className={cn('flex items-center gap-2.5', className)} aria-label="Official seals">
      {SEALS.map((s) => (
        <li key={s.src} className={cn('shrink-0 overflow-hidden rounded-full', onDark && 'bg-white p-1 shadow-card')}>
          <img src={s.src} alt={s.name} title={s.name} width="96" height="96" loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : undefined} decoding="async"
            className={cn('rounded-full object-contain', size)} />
        </li>
      ))}
    </ul>
  );
}
