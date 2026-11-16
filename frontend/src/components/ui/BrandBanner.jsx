import { cn } from '../../lib/utils';
import Seals from './Seals';

/**
 * Welcome banner shared by the dashboards: a night-blue band with a soft blue and sun-yellow glow,
 * and (optionally) the official seals.
 */
export default function BrandBanner({ className, children, seals = false }) {
  return (
    <section className={cn('relative isolate overflow-hidden rounded-4xl bg-brand text-brand-fg', className)}>
      <div aria-hidden="true" className="absolute -left-40 -top-56 -z-10 h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(circle,rgb(47_107_255/0.35),transparent_62%)]" />
      <div aria-hidden="true" className="absolute -bottom-64 -right-32 -z-10 h-[30rem] w-[30rem] rounded-full bg-[radial-gradient(circle,rgb(252_209_22/0.18),transparent_62%)]" />
      {seals && <Seals onDark size="h-9 w-9" className="pointer-events-none absolute right-6 top-6 hidden xl:flex" />}
      <div className="relative p-6 sm:p-9">{children}</div>
    </section>
  );
}
