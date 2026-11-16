// src/pages/Landing.jsx — public website of the Sangguniang Kabataan of Barangay Tawiran
// Premium Light with a night-blue hero (see DESIGN.md). The four official seals sit in the hero and
// in their own lockup band. Only what the records show
// is printed — no money figures in public (those are for registered members).
// Photos come only from the SK's own uploads (program photos, the hero photo); there are no stock pictures.
// All wording and the hero photo are editable by the SK Chairperson (Head Console → Landing Page).
// cspell:words Sangguniang Kabataan Tawiran Marinduque ABYIP CBYDP Katipunan Kabataang kaagapay kaunlaran
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Menu, X, ArrowRight, MapPin, Mail, Phone, Clock, LayoutDashboard, UsersRound, Check } from 'lucide-react';
import api from '../lib/api';
import { useAuth } from '../context/auth-store';
import { homePath } from '../lib/roles';
import { SK_NAME } from '../lib/brand';
import { cn } from '../lib/utils';
import Seals from '../components/ui/Seals';
import { useLanding, splitHighlight } from '../lib/landingContent';

const YEAR = new Date().getFullYear();

const NAV = [
  { href: '#history', label: 'History' },
  { href: '#programs', label: 'Programs' },
  { href: '#updates', label: 'Activities' },
  { href: '#council', label: 'Council' },
  { href: '#contact', label: 'Contact' },
];

const DEFAULT_CONTACT = {
  address: 'SK Office, Barangay Tawiran, Sta. Cruz, Marinduque',
  email: 'sktawiran@gmail.com',
  phone: '',
  facebook: '',
};

// Resident wording: "Liquidated" is an accounting term
const STAGE_LABEL = { ongoing: 'Ongoing', implemented: 'Carried out', liquidated: 'Accounts closed' };
const STAGE_CHIP = { ongoing: 'bg-gold text-gold-fg', implemented: 'bg-white text-fg', liquidated: 'bg-white text-fg' };
// Programs without a photo get a coloured panel instead of a borrowed picture
const PANELS = ['bg-primary text-primary-fg', 'bg-gold text-gold-fg', 'bg-brand text-white', 'bg-surface text-fg border border-border'];

const fmtDate = (d, opts = { month: 'short', day: 'numeric', year: 'numeric' }) =>
  d ? new Date(d).toLocaleDateString('en-PH', opts) : '';
const fmtRange = (a, b) => (!a ? '' : b && fmtDate(b) !== fmtDate(a) ? `${fmtDate(a)} – ${fmtDate(b)}` : fmtDate(a));
const withProtocol = (url) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);
const initials = (p) => `${p.firstName?.[0] || ''}${p.lastName?.[0] || ''}`.toUpperCase();

const mergeContact = (data = {}) => {
  const out = { ...DEFAULT_CONTACT };
  Object.entries(data).forEach(([k, v]) => { if (typeof v === 'string' && v.trim()) out[k] = v.trim(); });
  return out;
};

function FacebookIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.78-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99A10 10 0 0 0 22 12Z" />
    </svg>
  );
}

function Brand() {
  return (
    <span className="flex items-center gap-3">
      <img src="/logos/sk-tawiran.png" alt="" width="44" height="44" className="h-11 w-11 shrink-0 rounded-full bg-white object-contain p-0.5 shadow-[0_6px_16px_-6px_rgb(0_0_0/0.6)]" />
      <span className="leading-tight">
        <span className="block font-display text-base font-bold text-white">SK Tawiran</span>
        <span className="block text-xs font-medium text-white/75">Barangay Tawiran, Sta. Cruz</span>
      </span>
    </span>
  );
}

function Heading({ children, desc, className, onDark = false }) {
  return (
    <div className={cn('max-w-2xl', className)}>
      <h2 className={cn('text-balance font-display text-3xl font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-4xl lg:text-[2.75rem]', onDark ? 'text-white' : 'text-fg')}>{children}</h2>
      {desc && <p className={cn('mt-3 text-base leading-relaxed sm:text-lg', onDark ? 'text-white/80' : 'text-muted')}>{desc}</p>}
    </div>
  );
}

const usePublic = () => useQuery({ queryKey: ['public-overview'], retry: false, queryFn: async () => (await api.get('/public/overview')).data });

const pillBase = 'inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-6 text-[15px] font-bold transition';

/* ---------- Hero: night blue, centred: seals, headline, the one action ---------- */
function Hero({ dashboard, c }) {
  const [before, hi, after] = splitHighlight(c.headline, c.highlight);
  return (
    <section className="relative isolate overflow-hidden bg-brand text-white">
      {c.image && (
        <>
          <img src={c.image} alt="" fetchPriority="high" className="absolute inset-0 -z-20 h-full w-full object-cover" />
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[#070D22]" style={{ opacity: Math.max(0, Math.min(90, c.overlay ?? 65)) / 100 }} />
        </>
      )}
      <div aria-hidden="true" className="absolute -left-60 -top-72 -z-10 h-[52rem] w-[52rem] rounded-full bg-[radial-gradient(circle,rgb(47_107_255/0.34),transparent_60%)]" />
      <div aria-hidden="true" className="absolute -bottom-96 -right-40 -z-10 h-[48rem] w-[48rem] rounded-full bg-[radial-gradient(circle,rgb(252_209_22/0.14),transparent_60%)]" />
      <div className="mx-auto flex max-w-3xl flex-col items-center px-4 py-16 text-center sm:px-6 lg:py-24">
        <Seals onDark eager size="h-11 w-11 sm:h-12 sm:w-12" className="gap-2" />
        <p className="mt-4 text-sm font-semibold text-white/75">Official · Barangay Tawiran, Sta. Cruz, Marinduque</p>
        <h1 className="mt-7 text-balance font-display text-[2.5rem] font-extrabold leading-[1.02] tracking-[-0.035em] sm:text-5xl lg:text-[3.5rem]">
          {before}{hi && <span className="text-gold">{hi}</span>}{after}
        </h1>
        {c.subtitle && <p className="mx-auto mt-5 max-w-xl whitespace-pre-line text-base leading-relaxed text-white/85 sm:text-lg">{c.subtitle}</p>}
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link to={dashboard || '/register'} className={cn(pillBase, 'bg-gold text-gold-fg shadow-[0_14px_30px_-12px_rgb(252_209_22/0.6)] hover:-translate-y-0.5')}>
            {dashboard ? 'Go to dashboard' : c.ctaLabel} <ArrowRight aria-hidden="true" className="h-5 w-5" />
          </Link>
          {c.secondaryLabel && <a href={c.secondaryHref} className={cn(pillBase, 'border border-white/25 text-white hover:bg-white/10')}>{c.secondaryLabel}</a>}
        </div>
      </div>
    </section>
  );
}

/* ---------- History, as the SK wrote it ---------- */
function History({ c }) {
  const [qb, qh, qa] = splitHighlight(c.quote, c.quoteHighlight);
  return (
    <section id="history" className="scroll-mt-20 bg-surface py-16 sm:py-20">
      <div className="mx-auto grid max-w-6xl gap-14 px-4 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20 lg:px-8">
        <div>
          <p className="font-serif text-3xl leading-[1.15] text-fg sm:text-4xl">
            “{qb}{qh && <span className="italic text-primary">{qh}</span>}{qa}”
          </p>
          {c.timeline.length > 0 && <ol className="mt-12 border-l-2 border-border">
            {c.timeline.map(({ year, name, note: law }) => (
              <li key={`${year}-${name}`} className="relative pb-7 pl-8 last:pb-0">
                <span aria-hidden="true" className="absolute -left-[7px] top-1.5 h-3 w-3 rounded-full bg-primary ring-4 ring-surface" />
                <p className="font-display text-2xl font-bold tracking-[-0.03em] text-fg">{year}</p>
                <p className="font-semibold text-fg">{name}</p>
                <p className="text-sm text-muted">{law}</p>
              </li>
            ))}
          </ol>}
        </div>
        <div>
          <h2 className="text-balance font-display text-3xl font-extrabold leading-[1.05] tracking-[-0.03em] text-fg sm:text-4xl">{c.title}</h2>
          {c.place && <p className="mt-3 text-lg font-semibold text-primary">{c.place}</p>}
          <div className="mt-7 max-w-[65ch] space-y-5 text-base leading-[1.8] text-fg/85 sm:text-[1.0625rem]">
            {c.paragraphs.map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}
          </div>
        </div>
      </div>
    </section>
  );
}

function MembersNote() {
  return (
    <div>
      <p className="text-white/75">Members see each program's budget and approved spending.</p>
      <Link to="/register" className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 font-bold text-gold hover:underline">Register to see it <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
    </div>
  );
}

/* ---------- Programs: a bento of the year's PPAs ---------- */
function Programs({ dashboard, c }) {
  const q = usePublic();
  const programs = (q.data?.projects || []).slice(0, 5);
  // The members tile fills whatever is left of the last row of the four-column bento
  const used = programs.reduce((n, p, i) => n + (p.photo ? (i === 0 ? 4 : i === 3 ? 2 : 1) : 1), 0);
  const rest = 4 - (used % 4);
  const restSpan = { 1: '', 2: 'md:col-span-2', 3: 'md:col-span-3', 4: 'md:col-span-4' }[rest];
  return (
    <section id="programs" className="scroll-mt-20 py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <Heading desc={c.description}>{c.title}</Heading>
        {q.isLoading ? (
          <div className="mt-12 grid gap-4 md:grid-cols-4 md:grid-rows-[16rem_16rem]">
            <div className="animate-pulse rounded-3xl bg-surface2 md:col-span-2 md:row-span-2" />
            {[0, 1, 2].map((i) => <div key={i} className="h-48 animate-pulse rounded-3xl bg-surface2 md:h-auto" />)}
          </div>
        ) : programs.length === 0 ? (
          <p className="mt-12 rounded-3xl border border-dashed border-border bg-surface px-6 py-8 text-lg text-muted">No programs are under way yet. Once the SK starts one, it appears here.</p>
        ) : (
          <ul className="mt-12 grid auto-rows-[15rem] gap-4 md:grid-cols-4 md:auto-rows-[16rem]">
            {programs.map((p, i) => {
              // The large slots are for photos; a program without one stays a compact panel
              const big = i === 0 && !!p.photo;
              const wide = i === 3 && !!p.photo;
              return (
                <li key={p._id} className={cn('relative isolate flex flex-col justify-end overflow-hidden rounded-3xl p-6',
                  big && 'md:col-span-2 md:row-span-2', wide && 'md:col-span-2',
                  p.photo ? 'text-white' : PANELS[i % PANELS.length])}>
                  {p.photo && (
                    <>
                      <img src={p.photo} alt="" loading="lazy" className="absolute inset-0 -z-10 h-full w-full object-cover" />
                      <span aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-[#070d22]/90 via-[#070d22]/25 to-transparent" />
                    </>
                  )}
                  <span className={cn('mb-3 self-start rounded-full px-3 py-1 text-xs font-bold', p.photo ? STAGE_CHIP[p.status] || 'bg-white text-fg' : 'bg-black/10 dark:bg-white/10')}>
                    {STAGE_LABEL[p.status] || 'Under way'}
                  </span>
                  <p className={cn('text-balance font-display font-bold leading-[1.08] tracking-[-0.025em]', big ? 'text-3xl sm:text-4xl' : 'text-2xl')}>{p.title}</p>
                  <p className="mt-2 text-sm font-medium opacity-85">{[p.area || p.category, fmtRange(p.startDate, p.endDate)].filter(Boolean).join(' · ')}</p>
                </li>
              );
            })}
            {!dashboard && rest < 4 && (
              <li className={cn('flex flex-col justify-between gap-4 rounded-3xl bg-fg p-6 text-white dark:bg-surface2', restSpan, rest > 1 && 'md:flex-row md:items-end md:p-8')}>
                <p className={cn('text-balance font-display font-bold leading-[1.1] tracking-[-0.025em]', rest > 1 ? 'max-w-md text-3xl' : 'text-2xl')}>Every peso is charged to a program.</p>
                <MembersNote />
              </li>
            )}
          </ul>
        )}
        {/* a full row of programs: the members note becomes a short band under the grid */}
        {!dashboard && !q.isLoading && (programs.length === 0 || rest === 4) && (
          <div className="mt-4 flex flex-col gap-4 rounded-3xl bg-fg px-6 py-7 text-white dark:bg-surface2 md:flex-row md:items-center md:justify-between md:px-8">
            <p className="text-balance font-display text-3xl font-bold leading-[1.1] tracking-[-0.025em]">Every peso is charged to a program.</p>
            <MembersNote />
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------- Activities and notices ---------- */
function Updates({ c }) {
  const q = usePublic();
  const announcements = q.data?.announcements || [];
  const events = q.data?.events || [];
  return (
    <section id="updates" className="scroll-mt-20 bg-surface py-16 sm:py-20">
      <div className="mx-auto grid max-w-6xl gap-14 px-4 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:gap-20 lg:px-8">
        <div>
          <Heading>{c.title}</Heading>
          {events.length === 0 ? (
            <p className="mt-8 text-lg text-muted">{q.isLoading ? 'Loading…' : 'No activities scheduled yet.'}</p>
          ) : (
            <ul className="mt-10 divide-y divide-border border-y border-border">
              {events.map((e) => (
                <li key={e._id} className="flex items-center gap-5 py-5">
                  <span className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-flag-red text-white">
                    <span className="font-display text-2xl font-bold leading-none">{fmtDate(e.date, { day: 'numeric' })}</span>
                    <span className="mt-0.5 text-xs font-bold uppercase">{fmtDate(e.date, { month: 'short' })}</span>
                  </span>
                  <div className="min-w-0">
                    <p className="font-display text-xl font-bold tracking-[-0.02em] text-fg">{e.title}</p>
                    <p className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-muted">
                      <span>{fmtDate(e.date, { weekday: 'long' })}{e.type ? ` · ${e.type}` : ''}</span>
                      {e.time && <span className="inline-flex items-center gap-1"><Clock aria-hidden="true" className="h-3.5 w-3.5" />{e.time}</span>}
                      {e.venue && <span className="inline-flex items-center gap-1"><MapPin aria-hidden="true" className="h-3.5 w-3.5" />{e.venue}</span>}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h3 className="font-display text-3xl font-extrabold tracking-[-0.03em] text-fg">{c.noticesTitle}</h3>
          {announcements.length === 0 ? (
            <p className="mt-6 text-muted">{q.isLoading ? 'Loading…' : 'No notices posted yet.'}</p>
          ) : (
            <ul className="mt-6 space-y-3">
              {announcements.map((a) => (
                <li key={a._id} className="rounded-3xl bg-bg p-5">
                  <p className="font-bold text-fg">{a.title}</p>
                  <p className="mt-1 text-sm text-muted">{a.category} · <time dateTime={a.createdAt}>{fmtDate(a.createdAt, { month: 'long', day: 'numeric', year: 'numeric' })}</time></p>
                  {a.body && <p className="mt-1 line-clamp-2 whitespace-pre-line text-sm leading-relaxed text-muted">{a.body}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

/* ---------- The council ---------- */
function Council({ c }) {
  const q = usePublic();
  const council = q.data?.council || [];
  if (!q.isLoading && council.length === 0) return null;
  return (
    <section id="council" className="scroll-mt-20 py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <Heading desc={c.description}>{c.title}</Heading>
        <ul className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {council.map((p, i) => (
            <li key={p._id} className={cn('rounded-3xl border p-6', i === 0 ? 'border-transparent bg-brand text-white' : 'border-border bg-surface')}>
              {p.photo
                ? <img src={p.photo} alt="" width="72" height="72" loading="lazy" className="h-[4.5rem] w-[4.5rem] rounded-full object-cover" />
                : <span className={cn('flex h-[4.5rem] w-[4.5rem] items-center justify-center rounded-full font-display text-2xl font-bold', i === 0 ? 'bg-gold text-gold-fg' : 'bg-surface2 text-primary')}>{initials(p)}</span>}
              <p className={cn('mt-5 font-display text-xl font-bold tracking-[-0.02em]', i === 0 ? 'text-white' : 'text-fg')}>{p.firstName} {p.lastName}</p>
              <p className={cn('text-sm font-semibold', i === 0 ? 'text-gold' : 'text-primary')}>{p.position}</p>
              {p.committees?.length > 0 && <p className={cn('mt-1 text-sm', i === 0 ? 'text-white/80' : 'text-muted')}>{p.committees.join(', ')}</p>}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------- Joining ---------- */
function Join({ dashboard, c }) {
  if (dashboard) return null;
  return (
    <section id="join" className="scroll-mt-20 px-4 pb-20 sm:px-6 sm:pb-28 lg:px-8">
      <div className="relative isolate mx-auto grid max-w-6xl gap-12 overflow-hidden rounded-4xl bg-brand px-6 py-14 text-white sm:px-12 sm:py-16 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:px-16 lg:py-20">
        <div aria-hidden="true" className="absolute -right-40 -top-40 -z-10 h-[30rem] w-[30rem] rounded-full bg-[radial-gradient(circle,rgb(252_209_22/0.4),transparent_65%)]" />
        <div>
          <h2 className="text-balance font-display text-3xl font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-4xl lg:text-5xl">{c.title}</h2>
          {c.text && <p className="mt-5 max-w-lg whitespace-pre-line text-lg text-white/80">{c.text}</p>}
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/register" className={cn(pillBase, 'bg-gold text-gold-fg hover:-translate-y-0.5')}>Register as a member <ArrowRight aria-hidden="true" className="h-5 w-5" /></Link>
            <Link to="/login" className={cn(pillBase, 'border border-white/25 text-white hover:bg-white/10')}>Sign in</Link>
          </div>
        </div>
        {c.perks.length > 0 && <ul className="divide-y divide-white/15 border-y border-white/15">
          {c.perks.map((t) => (
            <li key={t} className="flex items-center gap-3 py-4 font-semibold">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold text-gold-fg"><Check aria-hidden="true" className="h-4 w-4" strokeWidth={3} /></span>{t}
            </li>
          ))}
        </ul>}
      </div>
    </section>
  );
}

/**
 * The public landing page. `content` (optional) shows a draft instead of the saved content —
 * the SK Chairperson's editor uses it for the live preview; `preview` turns off the phone
 * Register bar so the preview frame stays clean.
 */
export default function Landing({ content = null, preview = false }) {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  const contactQ = useQuery({
    queryKey: ['public-settings'],
    retry: false,
    queryFn: async () => { const { data } = await api.get('/settings/public'); return data.settings || data || {}; },
  });
  const contact = mergeContact(contactQ.data);
  const dashboard = user ? homePath(user.role) : null;
  const live = useLanding();
  const c = content || live.content;
  // Menu links only for the sections that are shown
  const nav = NAV.filter((n) => ({ '#history': c.history.show, '#programs': c.programs.show, '#updates': c.updates.show, '#council': c.council.show, '#contact': c.contact.show })[n.href] !== false);
  const heroC = { ...c.hero, secondaryHref: c.programs.show ? '#programs' : c.history.show ? '#history' : '#contact' };

  const authActions = dashboard ? (
    <Link to={dashboard} className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-gold px-5 text-sm font-bold text-gold-fg hover:brightness-95">
      <LayoutDashboard aria-hidden="true" className="h-4 w-4" /> Dashboard
    </Link>
  ) : (
    <>
      <Link to="/login" className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-white/25 px-5 text-sm font-bold text-white hover:bg-white/10">Sign in</Link>
      <Link to="/register" className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-gold px-5 text-sm font-bold text-gold-fg hover:brightness-95">Register</Link>
    </>
  );

  const contactRows = [
    { icon: MapPin, label: 'Office', value: contact.address },
    contact.email && { icon: Mail, label: 'Email', value: contact.email, href: `mailto:${contact.email}` },
    contact.phone && { icon: Phone, label: 'Phone', value: contact.phone, href: `tel:${contact.phone.replace(/[^\d+]/g, '')}` },
    contact.facebook && { icon: FacebookIcon, label: 'Facebook', value: contact.facebook.replace(/^https?:\/\/(www\.)?/i, ''), href: withProtocol(contact.facebook), external: true },
  ].filter(Boolean);

  return (
    <div className="min-h-screen bg-bg text-fg">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-brand/95 backdrop-blur-md">
        <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <a href="#top" aria-label="Back to top"><Brand /></a>
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
            {nav.map((n) => <a key={n.href} href={n.href} className="rounded-full px-4 py-2 text-[15px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white">{n.label}</a>)}
          </nav>
          <div className="hidden items-center gap-2 lg:flex">{authActions}</div>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open}
            className="flex h-11 w-11 items-center justify-center rounded-full text-white hover:bg-white/10 lg:hidden">
            {open ? <X aria-hidden="true" className="h-5 w-5" /> : <Menu aria-hidden="true" className="h-5 w-5" />}
          </button>
        </div>
        {open && (
          <div className="max-h-[calc(100dvh-72px)] overflow-y-auto border-t border-white/10 px-4 pb-4 pt-2 lg:hidden">
            <nav className="flex flex-col" aria-label="Mobile">
              {nav.map((n) => <a key={n.href} href={n.href} onClick={() => setOpen(false)} className="rounded-xl px-3 py-3 font-semibold text-white hover:bg-white/10">{n.label}</a>)}
            </nav>
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-3 [&>*:only-child]:col-span-2">{authActions}</div>
          </div>
        )}
      </header>

      <main id="top">
        <Hero dashboard={dashboard} c={heroC} />
        {c.history.show && <History c={c.history} />}
        {c.programs.show && <Programs dashboard={dashboard} c={c.programs} />}
        {c.updates.show && <Updates c={c.updates} />}
        {c.council.show && <Council c={c.council} />}
        {c.join.show && <Join dashboard={dashboard} c={c.join} />}

        {c.contact.show && <section id="contact" className="scroll-mt-20 border-t border-border bg-surface py-20 sm:py-24">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-[1fr_1.1fr] lg:gap-20 lg:px-8">
            <div>
              <Heading desc={c.contact.description}>{c.contact.title}</Heading>
              {c.contact.note && <p className="mt-6 max-w-xl whitespace-pre-line leading-relaxed text-muted">{c.contact.note}</p>}
            </div>
            <ul className="grid gap-3 self-start sm:grid-cols-2">
              {contactRows.map((row) => {
                const Icon = row.icon;
                return (
                  <li key={row.label} className="rounded-3xl bg-bg p-5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-fg"><Icon aria-hidden="true" className="h-5 w-5" /></span>
                    <p className="mt-4 text-sm font-semibold text-muted">{row.label}</p>
                    {row.href
                      ? <a href={row.href} {...(row.external ? { target: '_blank', rel: 'noreferrer' } : {})} className="break-words font-bold text-fg hover:text-primary hover:underline">{row.value}</a>
                      : <p className="font-bold text-fg">{row.value}</p>}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>}
      </main>

      <footer className="bg-brand text-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-14 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <div className="space-y-6">
            <Brand />
            <Seals onDark size="h-10 w-10" className="gap-2" />
          </div>
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-white/80" aria-label="Footer">
            {nav.map((n) => <a key={n.href} href={n.href} className="hover:text-white hover:underline">{n.label}</a>)}
          </nav>
        </div>
        <div className="border-t border-white/10">
          <p className="mx-auto max-w-6xl px-4 py-6 text-sm text-white/70 sm:px-6 lg:px-8">
            © {YEAR} {SK_NAME}. Members' personal details are used only for SK records and are never shown in public.
                      </p>
        </div>
      </footer>

      {/* Phones: the one action stays in reach */}
      {!dashboard && !preview && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
          <Link to="/register" className="flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-gold font-bold text-gold-fg">
            <UsersRound aria-hidden="true" className="h-5 w-5" /> {c.hero.ctaLabel}
          </Link>
        </div>
      )}
      {!dashboard && !preview && <div aria-hidden="true" className="h-20 lg:hidden" />}
    </div>
  );
}
