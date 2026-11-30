import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, MapPin, Mail, Phone } from 'lucide-react';
import Seals from '../ui/Seals';
import api from '../../lib/api';
import { SK_NAME } from '../../lib/brand';
import { cn } from '../../lib/utils';

const YEAR = new Date().getFullYear();

/**
 * Sign-in, registration and recovery, laid out like an official government portal (chosen by the
 * team, 2026-11-29): the whole page is night blue; the four official seals and the SK's full name
 * stand over one white sheet that holds the form; the slogan and the office's published contact
 * details (from the SK's settings, never typed here) close the page.
 */
export default function AuthLayout({ title, subtitle, children, footer, wide = false }) {
  const contact = useQuery({ queryKey: ['public-settings'], staleTime: 300000, retry: false,
    queryFn: async () => { const { data } = await api.get('/settings/public'); return data.settings || data || {}; } });
  const c = contact.data || {};
  const office = [[MapPin, c.address], [Mail, c.email], [Phone, c.phone]].filter((r) => r[1]);

  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-brand selection:bg-gold selection:text-gold-fg">
      {/* the brand band's two glows: royal blue top-left, sun-yellow bottom-right */}
      <div aria-hidden="true" className="pointer-events-none absolute -left-40 -top-40 -z-10 h-[36rem] w-[36rem] rounded-full bg-[radial-gradient(closest-side,rgb(47_107_255/0.35),transparent)]" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-52 -right-40 -z-10 h-[36rem] w-[36rem] rounded-full bg-[radial-gradient(closest-side,rgb(252_209_22/0.16),transparent)]" />

      <header className="mx-auto flex w-full max-w-6xl justify-end px-4 pt-3 sm:px-8 sm:pt-5">
        <Link to="/" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-white/80 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
          <ArrowLeft aria-hidden="true" className="h-4 w-4" /><span><span className="hidden sm:inline">Back to </span>Home</span>
        </Link>
      </header>

      <main className="flex flex-1 flex-col items-center px-4 pb-10 sm:px-8 sm:pb-14">
        <Link to="/" className="group flex flex-col items-center text-center text-white" aria-label="Go to the SK Tawiran homepage">
          <Seals onDark eager size="h-10 w-10 sm:h-12 sm:w-12" className="justify-center gap-2 sm:gap-3" />
          <span className="mt-5 text-balance font-display text-xl font-bold tracking-[-0.02em] sm:text-2xl">{SK_NAME}</span>
          <span className="mt-1 text-sm text-white/70">Municipality of Santa Cruz, Province of Marinduque</span>
        </Link>

        <div className={cn('mt-8 w-full animate-fade-up rounded-[22px] bg-surface p-6 shadow-pop ring-1 ring-white/10 sm:p-9', wide ? 'max-w-xl' : 'max-w-md')}>
          <h1 className="text-balance font-display text-[2rem] font-extrabold leading-[1.05] tracking-[-0.035em] text-fg sm:text-[2.5rem]">{title}</h1>
          {subtitle && <p className="mt-2 text-base leading-relaxed text-muted">{subtitle}</p>}
          <div className="mt-7">{children}</div>
          {footer && <div className="mt-7 border-t border-border pt-5 text-center text-sm text-muted">{footer}</div>}
        </div>

        <p className="mt-10 text-balance text-center font-serif text-2xl leading-[1.1] text-white sm:text-[1.75rem]">
          Kabataang Tawiran, <span className="italic text-gold">kaagapay</span> sa kaunlaran.
        </p>
        {office.length > 0 && (
          <ul className="mt-4 flex flex-col items-center gap-1.5 text-center text-sm text-white/75 sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-6">
            {office.map((row) => { const [Icon, v] = row; return (
              <li key={v} className="inline-flex items-center gap-2"><Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-white/50" /><span className="break-words">{v}</span></li>
            ); })}
          </ul>
        )}
        <p className="mt-6 text-xs text-white/50">© {YEAR} {SK_NAME}</p>
      </main>
    </div>
  );
}
