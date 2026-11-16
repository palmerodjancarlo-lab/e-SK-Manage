import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import Seals from '../ui/Seals';
import { SK_NAME } from '../../lib/brand';
import { cn } from '../../lib/utils';

const YEAR = new Date().getFullYear();

function Brand({ light = false }) {
  return (
    <span className="flex items-center gap-3">
      <img src="/logos/sk-tawiran.png" alt="" width="44" height="44"
        className={cn('h-11 w-11 shrink-0 rounded-full bg-white object-contain p-0.5', light ? 'shadow-[0_6px_16px_-6px_rgb(0_0_0/0.6)]' : 'ring-1 ring-border')} />
      <span className="leading-tight">
        <span className={cn('block font-display text-base font-bold', light ? 'text-white' : 'text-fg')}>SK Tawiran</span>
        <span className={cn('block text-xs font-medium', light ? 'text-white/80' : 'text-muted')}>Barangay Tawiran, Sta. Cruz</span>
      </span>
    </span>
  );
}

/**
 * Split sign-in shell: a night-blue panel with the seals, the SK's slogan and what members can do
 * (lg+) beside the form. Below lg only the form column shows, and it scrolls naturally.
 */
export default function AuthLayout({ title, subtitle, children, footer, wide = false }) {
  return (
    <div className="min-h-dvh bg-bg lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-0 lg:p-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
      <aside className="hidden lg:block">
        <div className="sticky top-4 isolate flex h-[calc(100dvh-2rem)] flex-col justify-between overflow-hidden rounded-4xl bg-brand p-9 text-white xl:p-11">
          <div aria-hidden="true" className="absolute -left-48 -top-60 -z-10 h-[40rem] w-[40rem] rounded-full bg-[radial-gradient(circle,rgb(47_107_255/0.4),transparent_62%)]" />
          <div aria-hidden="true" className="absolute -bottom-72 -right-48 -z-10 h-[40rem] w-[40rem] rounded-full bg-[radial-gradient(circle,rgb(252_209_22/0.18),transparent_62%)]" />
          <div className="flex items-center justify-between gap-4">
            <Link to="/" aria-label="Go to homepage"><Brand light /></Link>
            <Seals onDark eager size="h-9 w-9" className="gap-1.5" />
          </div>
          <div className="max-w-md">
            <p className="font-serif text-[2.5rem] leading-[1.08]">
              Kabataang Tawiran, <span className="italic text-gold">kaagapay</span> sa kaunlaran.
            </p>
            <ul className="mt-8 space-y-3 text-white/85">
              {['Check in to SK activities with a QR code', "Earn points toward the SK's yearly recognition", "See the SK's approved budget and spending"].map((t) => (
                <li key={t} className="flex items-center gap-3">
                  <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-gold" />{t}
                </li>
              ))}
            </ul>
          </div>
          <p className="text-sm text-white/60">© {YEAR} {SK_NAME}</p>
        </div>
      </aside>

      <main className="flex min-h-dvh flex-col lg:min-h-0">
        <div className="flex items-center justify-between gap-4 px-5 py-4 sm:px-8 lg:px-12">
          <Link to="/" className="lg:invisible" aria-label="Go to homepage"><Brand /></Link>
          <Link to="/" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-muted transition hover:bg-surface2 hover:text-fg">
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            <span><span className="hidden sm:inline">Back to </span>Home</span>
          </Link>
        </div>

        <div className="flex flex-1 items-center justify-center px-5 pb-10 pt-4 sm:px-8 sm:pt-6 lg:px-12">
          <div className={cn('w-full animate-fade-up', wide ? 'max-w-xl' : 'max-w-md')}>
            <div className="mb-8">
              <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em] text-fg sm:text-4xl">{title}</h1>
              {subtitle && <p className="mt-3 text-base leading-relaxed text-muted">{subtitle}</p>}
            </div>

            {children}

            {footer && <div className="mt-8 border-t border-border pt-6 text-center text-sm text-muted">{footer}</div>}
          </div>
        </div>

        <p className="px-5 pb-6 text-center text-xs text-subtle lg:hidden">© {YEAR} {SK_NAME}</p>
      </main>
    </div>
  );
}
