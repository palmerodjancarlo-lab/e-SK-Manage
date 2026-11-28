import { cn } from '../../lib/utils';
import Seals from './Seals';

/**
 * Welcome banner shared by the dashboards: a flat night-blue band and (optionally) the official seals.
 */
export default function BrandBanner({ className, children, seals = false }) {
  return (
    <section className={cn('relative isolate overflow-hidden rounded-4xl bg-brand text-brand-fg', className)}>
      {seals && <Seals onDark size="h-9 w-9" className="pointer-events-none absolute right-6 top-6 hidden xl:flex" />}
      <div className="relative p-6 sm:p-9">{children}</div>
    </section>
  );
}
