import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Seals from '../ui/Seals';
import api from '../../lib/api';
import { SK_NAME } from '../../lib/brand';
import { cn } from '../../lib/utils';

const YEAR = new Date().getFullYear();

/**
 * Sign-in, registration and recovery: laid out like the SK office's own portal. A night-blue band
 * carries the SK's name, its four official seals and the slogan; the form sits alone on the warm
 * ground underneath; the office's published contact details close the page (from the SK's settings,
 * never typed here).
 */
export default function AuthLayout({ title, subtitle, children, footer, wide = false }) {
  const contact = useQuery({ queryKey: ['public-settings'], staleTime: 300000, retry: false,
    queryFn: async () => { const { data } = await api.get('/settings/public'); return data.settings || data || {}; } });
  const c = contact.data || {};
  const office = [c.address, c.email, c.phone].filter(Boolean);

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="bg-brand text-white">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-5 py-5 sm:px-8 sm:py-7">
          <div className="flex items-center justify-between gap-4">
            <Link to="/" className="flex min-w-0 items-center gap-3" aria-label="Go to the SK Tawiran homepage">
              <img src="/logos/sk-tawiran.png" alt="" width="48" height="48" className="h-11 w-11 shrink-0 rounded-full bg-white object-contain p-0.5 sm:h-12 sm:w-12" />
              <span className="min-w-0 leading-tight">
                <span className="block truncate font-display text-base font-bold sm:text-lg"><span className="sm:hidden">SK Tawiran</span><span className="hidden sm:inline">{SK_NAME}</span></span>
                <span className="block text-xs text-white/75 sm:text-sm">Sta. Cruz, Marinduque</span>
              </span>
            </Link>
            <Link to="/" className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-white/80 transition hover:bg-white/10 hover:text-white">
              <ArrowLeft aria-hidden="true" className="h-4 w-4" /><span><span className="hidden sm:inline">Back to </span>Home</span>
            </Link>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-t border-white/10 pt-4">
            <p className="font-serif text-2xl leading-tight sm:text-[1.75rem]">Kabataang Tawiran, <span className="italic text-gold">kaagapay</span> sa kaunlaran.</p>
            <Seals onDark eager size="h-8 w-8 sm:h-9 sm:w-9" className="gap-1.5" />
          </div>
        </div>
      </header>

      <main className="flex flex-1 justify-center px-5 pb-12 pt-10 sm:px-8 sm:pt-14">
        <div className={cn('w-full animate-fade-up', wide ? 'max-w-xl' : 'max-w-md')}>
          <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em] text-fg sm:text-4xl">{title}</h1>
          {subtitle && <p className="mt-2 text-base leading-relaxed text-muted">{subtitle}</p>}
          <div className="mt-7">{children}</div>
          {footer && <div className="mt-8 border-t border-border pt-6 text-center text-sm text-muted">{footer}</div>}
        </div>
      </main>

      <footer className="border-t border-border px-5 py-5 text-center text-xs leading-relaxed text-subtle sm:px-8">
        {office.length > 0 && <p>{office.join(" · ")}</p>}
        <p>© {YEAR} {SK_NAME}</p>
      </footer>
    </div>
  );
}
