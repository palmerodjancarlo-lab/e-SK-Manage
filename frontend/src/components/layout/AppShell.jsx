// components/layout/AppShell.jsx — the one application shell shared by all portals
// (Head Console, SK Console, Kabataan). Role layouts only pass their navigation.
//
// Desktop: a sidebar that can collapse to an icon rail (remembered per browser).
// Mobile:  a slide-in navigation drawer, or — for members — a bottom tab bar
//          with a "More" sheet (<= 5 destinations, thumb-reachable).
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Menu, X, LogOut, ChevronDown, ChevronRight, PanelLeftClose, PanelLeftOpen, MoreHorizontal } from 'lucide-react';
import { cn } from '../../lib/utils';
import Avatar from '../ui/Avatar';
import ThemeToggle from './ThemeToggle';

const COLLAPSE_KEY = 'esk-sidebar-collapsed';
const GROUPS_KEY = 'esk-nav-closed-groups';
const readClosedGroups = () => { try { return JSON.parse(localStorage.getItem(GROUPS_KEY) || '[]'); } catch { return []; } };
const readCollapsed = () => { try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; } };

const isGroup = (entry) => Array.isArray(entry.items);
const flatItems = (nav) => nav.flatMap((e) => (isGroup(e) ? e.items : [e]));
const matches = (item, pathname) => (item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`));
// Pages reached from other pages rather than the menu, so the breadcrumb and tab title still name them
const EXTRA_TITLES = { suggestions: 'Suggestions', permissions: 'Who can do what', avatar: 'My Avatar', 'read-receipts': 'Receipts' };
const currentItem = (nav, pathname) =>
  flatItems(nav).filter((i) => matches(i, pathname)).sort((a, b) => b.to.length - a.to.length)[0];

/* ── Skins ───────────────────────────────────────────────────────────────── */

// The rail follows the light/dark switch with the rest of the page:
// light → white rail, royal-blue pill for the page you are on; dark → night-blue rail, sun-yellow pill.
const THEMED = {
  aside: 'border-r border-border bg-surface text-fg dark:border-white/10 dark:bg-sidebar dark:text-white',
  active: 'bg-primary font-semibold text-white dark:bg-gold dark:text-gold-fg',
  idle: 'font-medium text-muted hover:bg-surface2 hover:text-fg dark:text-white/70 dark:hover:bg-white/[0.07] dark:hover:text-white',
  iconActive: '', badge: 'bg-gold text-gold-fg', activeBadge: 'bg-white text-primary dark:bg-gold-fg dark:text-gold',
  dot: 'bg-warning dark:bg-gold', dotRing: 'ring-surface dark:ring-sidebar',
  groupActive: 'text-primary dark:text-gold', groupIdle: 'text-subtle group-hover:text-fg dark:text-white/50 dark:group-hover:text-white',
  chevron: 'text-subtle dark:text-white/50',
  divider: 'border-border dark:border-white/10', card: 'bg-surface2/70 dark:bg-white/[0.06]', cardHover: 'hover:bg-surface2 dark:hover:bg-white/[0.08]',
  name: 'text-fg dark:text-white', role: 'text-subtle dark:text-white/60', avatar: '',
  iconBtn: 'text-subtle hover:bg-surface2 hover:text-fg dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-white',
};
const SKINS = { navy: THEMED, light: THEMED };
const SkinContext = createContext(SKINS.navy);

/* ── Building blocks ─────────────────────────────────────────────────────── */


function BrandMark({ subtitle, compact }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <img src="/logos/sk-tawiran.png" alt="" width="40" height="40"
        className="h-9 w-9 shrink-0 rounded-full bg-white object-contain p-0.5 ring-1 ring-border dark:ring-0" />
      {!compact && (
        <span className="min-w-0 leading-tight">
          <span className="block truncate font-display text-base font-bold text-fg dark:text-white">SK Tawiran</span>
          <span className="block truncate text-xs text-subtle dark:text-white/60">{subtitle}</span>
        </span>
      )}
    </div>
  );
}

// tone "light" forces the light look (the phone "More" sheet sits on a white surface)
function NavItem({ item, compact, onNavigate, tone }) {
  const Icon = item.icon;
  const ctx = useContext(SkinContext);
  const k = tone === 'light' ? SKINS.light : ctx;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      title={compact ? item.label : undefined}
      className={({ isActive }) => cn(
        'group relative flex min-h-[38px] items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150',
        compact && 'justify-center px-0',
        isActive ? k.active : k.idle,
      )}
    >
      {({ isActive }) => (
        <>
          {Icon && <Icon aria-hidden="true" className={cn('h-[18px] w-[18px] shrink-0 transition-colors', isActive && k.iconActive)} />}
          {compact ? <span className="sr-only">{item.label}</span> : <span className="truncate">{item.label}</span>}
          {item.badge != null && (
            compact
              ? <span aria-hidden="true" className={cn('absolute right-2.5 top-2 h-2 w-2 rounded-full ring-2', k.dot, k.dotRing)} />
              : <span className={cn('ml-auto rounded-full px-2 py-0.5 text-xs font-bold tabular-nums', isActive ? k.activeBadge : k.badge)} title={`${item.badge} waiting for you`}>{item.badge}</span>
          )}
        </>
      )}
    </NavLink>
  );
}

function NavGroup({ group, open, onToggle, compact, onNavigate, pathname }) {
  const k = useContext(SkinContext);
  const listId = `nav-group-${group.id}`;
  const hasActive = group.items.some((i) => matches(i, pathname));
  const total = group.items.reduce((n, i) => n + (Number(i.badge) || 0), 0);

  // Icon rail: no section labels — the group's pages show directly as icons
  if (compact) {
    return (
      <div className={cn('space-y-1 border-t pt-2', k.divider)}>
        {group.items.map((item) => <NavItem key={item.to} item={item} compact onNavigate={onNavigate} />)}
      </div>
    );
  }

  return (
    <div className="pt-4">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={listId}
        className="group flex w-full items-center gap-2 rounded-md px-3 py-1 text-left"
      >
        <span className={cn('flex-1 text-[13px] font-semibold transition-colors',
          hasActive ? k.groupActive : k.groupIdle)}>{group.label}</span>
        {!open && total > 0 && <span className={cn('rounded px-1.5 text-xs font-bold', k.badge)}>{total}</span>}
        <ChevronDown aria-hidden="true" className={cn('h-3.5 w-3.5 shrink-0 transition-transform duration-200', k.chevron, !open && '-rotate-90')} />
        <span className="sr-only">{open ? '(collapse section)' : '(expand section)'}</span>
      </button>
      {open && (
        <div id={listId} className="mt-1 space-y-0.5">
          {group.items.map((item) => <NavItem key={item.to} item={item} onNavigate={onNavigate} />)}
        </div>
      )}
    </div>
  );
}

function NavList({ nav, compact, onNavigate, pathname, closedGroups, toggleGroup }) {
  // Keep the page you are on visible in a long menu (e.g. Audit Logs at the bottom)
  const navRef = useRef(null);
  useEffect(() => {
    navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
  }, [pathname, compact]);
  return (
    <nav ref={navRef} aria-label="Main" className="sidebar-scroll flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
      {nav.map((entry) => (isGroup(entry) ? (
        <NavGroup
          key={entry.id} group={entry} compact={compact} onNavigate={onNavigate} pathname={pathname}
          open={!closedGroups.includes(entry.id) || entry.items.some((i) => matches(i, pathname))}
          onToggle={() => toggleGroup(entry.id)}
        />
      ) : (
        <NavItem key={entry.to} item={entry} compact={compact} onNavigate={onNavigate} />
      )))}
    </nav>
  );
}

function UserFooter({ user, roleLabel, onLogout, compact, accountTo, onNavigate }) {
  const k = useContext(SkinContext);
  const who = (
    <>
      <Avatar src={user?.photo} name={user?.name} size="sm" className={k.avatar} />
      {!compact && (
        <span className="min-w-0 flex-1 leading-tight">
          <span className={cn('block truncate text-sm font-semibold', k.name)}>{user?.name}</span>
          <span className={cn('block truncate text-xs', k.role)}>{roleLabel}</span>
        </span>
      )}
    </>
  );
  return (
    <div className={cn('border-t p-3', k.divider, compact && 'px-2')}>
      <div className={cn('flex items-center gap-1 rounded-xl p-1.5', k.card, compact && 'flex-col bg-transparent p-0')}>
        {accountTo ? (
          <NavLink to={accountTo} onClick={onNavigate} title={compact ? `${user?.name} · account settings` : 'Account settings'}
            className={cn('flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 transition-colors', k.cardHover)}>
            {who}
            {compact && <span className="sr-only">Account settings</span>}
          </NavLink>
        ) : <span className="flex min-w-0 flex-1 items-center gap-3 p-1">{who}</span>}
        <button
          type="button"
          onClick={onLogout}
          aria-label="Log out"
          title="Log out"
          className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors', k.iconBtn)}
        >
          <LogOut aria-hidden="true" className="h-[18px] w-[18px]" />
        </button>
      </div>
    </div>
  );
}

// Phones: the top bar slides away while you scroll down and comes back the
// moment you scroll up (or reach the top). Desktop keeps it in place.
function useHideOnScroll() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        const d = y - last;
        if (y < 64) { setHidden(false); last = y; }
        else if (d > 8) { setHidden(true); last = y; }
        else if (d < -8) { setHidden(false); last = y; }
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return [hidden, setHidden];
}

// Modal panel used for the mobile drawer and the "More" sheet:
// Escape closes, focus moves inside, background stops scrolling, focus returns on close.
function useDialogBehaviour(open, onClose, panelRef) {
  // Latest onClose without re-running the open/close effect on every render
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    if (!open) return undefined;
    const returnTo = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.querySelector('a[href], button')?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      if (returnTo instanceof HTMLElement) returnTo.focus();
    };
  }, [open, panelRef]);
}

/* ── Shell ───────────────────────────────────────────────────────────────── */

/**
 * @param nav        entries: { to, label, icon, end?, badge? } or groups { id, label, icon, items: [...] }
 * @param subtitle   portal name under the brand ("Head Console", "SK Console", "Kabataan")
 * @param user       { name, photo }
 * @param roleLabel  e.g. "SK Chairperson"
 * @param mobileTabs optional bottom-tab items for phones; remaining nav goes to a "More" sheet
 * @param topbar     optional node shown on the right of the top bar (e.g. points)
 * @param accountTo  path of the user's account/settings page (sidebar footer links there)
 * @param skin       kept for the layouts; every portal now uses the same theme-aware rail
 */
export default function AppShell({ nav = [], subtitle, user, roleLabel, onLogout, mobileTabs, topbar, accountTo, skin = 'navy', children }) {
  const k = SKINS[skin] || SKINS.navy;
  const [headerHidden, setHeaderHidden] = useHideOnScroll();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [closedGroups, setClosedGroups] = useState(readClosedGroups);
  const toggleGroup = (id) => setClosedGroups((list) => {
    const next = list.includes(id) ? list.filter((g) => g !== id) : [...list, id];
    try { localStorage.setItem(GROUPS_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
    return next;
  });
  const drawerRef = useRef(null);

  // Keep the active group open as the route changes (state adjusted during render)
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    if (drawerOpen) setDrawerOpen(false);
    if (headerHidden) setHeaderHidden(false);
  }

  const current = currentItem(nav, pathname);
  const extraTitle = current ? null : EXTRA_TITLES[pathname.split('/').filter(Boolean).pop()];
  const pageTitle = current?.label || extraTitle || subtitle;
  const section = nav.find((e) => isGroup(e) && e.items.includes(current))?.label;

  useEffect(() => { document.title = `${pageTitle} · e-SK Manage`; }, [pageTitle]);
  const [today] = useState(() => new Date().toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric' }));

  const toggleCollapsed = () => setCollapsed((c) => {
    try { localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1'); } catch { /* storage unavailable */ }
    return !c;
  });

  const closeDrawer = () => setDrawerOpen(false);
  useDialogBehaviour(drawerOpen, closeDrawer, drawerRef);

  const tabPaths = new Set((mobileTabs || []).map((t) => t.to));
  const moreItems = flatItems(nav).filter((i) => !tabPaths.has(i.to));
  const moreActive = moreItems.some((i) => matches(i, pathname));

  return (
    <SkinContext.Provider value={k}>
    <div className="min-h-dvh bg-bg">
      <a href="#main" className="sr-only z-[60] rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-fg focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to main content
      </a>

      {/* Desktop sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-30 hidden flex-col transition-[width] duration-200 lg:flex', k.aside,
          collapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        <div className={cn('flex h-16 shrink-0 items-center border-b', k.divider, collapsed ? 'justify-center px-2' : 'justify-between pl-4 pr-3')}>
          <BrandMark subtitle={subtitle} compact={collapsed} />
          {!collapsed && (
            <button type="button" onClick={toggleCollapsed} aria-label="Collapse sidebar" title="Collapse sidebar"
              className={cn('flex h-9 w-9 items-center justify-center rounded-lg transition-colors', k.iconBtn)}>
              <PanelLeftClose aria-hidden="true" className="h-[18px] w-[18px]" />
            </button>
          )}
        </div>
        {collapsed && (
          <button type="button" onClick={toggleCollapsed} aria-label="Expand sidebar" title="Expand sidebar"
            className={cn('mx-auto mt-2 flex h-9 w-9 items-center justify-center rounded-lg transition-colors', k.iconBtn)}>
            <PanelLeftOpen aria-hidden="true" className="h-[18px] w-[18px]" />
          </button>
        )}
        <NavList nav={nav} compact={collapsed} pathname={pathname} closedGroups={closedGroups} toggleGroup={toggleGroup} />
        <UserFooter user={user} roleLabel={roleLabel} onLogout={onLogout} compact={collapsed} accountTo={accountTo} />
      </aside>

      {/* Mobile navigation drawer (portals without bottom tabs) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/50" onClick={closeDrawer} aria-hidden="true" />
          <div ref={drawerRef} role="dialog" aria-modal="true" aria-label="Navigation"
            className={cn('absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col animate-pop', k.aside)}>
            <div className={cn('flex h-16 shrink-0 items-center justify-between border-b pl-4 pr-3', k.divider)}>
              <BrandMark subtitle={subtitle} />
              <button type="button" onClick={closeDrawer} aria-label="Close navigation"
                className={cn('flex h-10 w-10 items-center justify-center rounded-lg', k.iconBtn)}>
                <X aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>
            <NavList nav={nav} pathname={pathname} closedGroups={closedGroups} toggleGroup={toggleGroup} onNavigate={closeDrawer} />
            <UserFooter user={user} roleLabel={roleLabel} onLogout={onLogout} accountTo={accountTo} onNavigate={closeDrawer} />
          </div>
        </div>
      )}

      {/* Main column */}
      <div className={cn('transition-[padding] duration-200', collapsed ? 'lg:pl-[72px]' : 'lg:pl-64')}>
        <header
          onFocusCapture={() => setHeaderHidden(false)}
          className={cn('sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border bg-bg px-4 transition-transform duration-200 ease-out sm:gap-3 sm:px-6 lg:translate-y-0',
            headerHidden && !drawerOpen && '-translate-y-full')}
        >
          {!mobileTabs && (
            <button type="button" onClick={() => setDrawerOpen(true)} aria-label="Open navigation" aria-expanded={drawerOpen}
              className="-ml-1 flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-surface2 hover:text-fg lg:hidden">
              <Menu aria-hidden="true" className="h-5 w-5" />
            </button>
          )}
          {mobileTabs && <span className="lg:hidden"><BrandMark compact /></span>}
          <div className="min-w-0 flex-1 leading-tight">
            {/* Phones: the page title. Desktop: where you are — the page itself shows the big title. */}
            <p className="truncate text-base font-bold text-fg lg:hidden">{pageTitle}</p>
            <nav aria-label="Breadcrumb" className="hidden lg:block">
              <ol className="flex min-w-0 items-center gap-1.5 text-sm">
                <li className="shrink-0 text-subtle">{subtitle}</li>
                {section && (
                  <>
                    <li aria-hidden="true" className="text-subtle/60"><ChevronRight className="h-4 w-4" /></li>
                    <li className="truncate text-subtle">{section}</li>
                  </>
                )}
                {(current || extraTitle) && (
                  <>
                    <li aria-hidden="true" className="text-subtle/60"><ChevronRight className="h-4 w-4" /></li>
                    <li aria-current="page" className="truncate font-bold text-fg">{pageTitle}</li>
                  </>
                )}
              </ol>
            </nav>
          </div>
          <span className="hidden text-sm text-subtle xl:block">{today}</span>
          {topbar}
          <ThemeToggle />
          {mobileTabs && (
            accountTo
              ? <NavLink to={accountTo} aria-label="Your account" className="rounded-full lg:hidden"><Avatar src={user?.photo} name={user?.name} size="sm" /></NavLink>
              : <span className="lg:hidden"><Avatar src={user?.photo} name={user?.name} size="sm" /></span>
          )}
        </header>

        <main id="main" tabIndex={-1} className={cn('mx-auto w-full max-w-7xl px-4 py-5 focus:outline-none sm:px-6 lg:px-8 lg:py-6', mobileTabs && 'pb-28 lg:pb-8')}>
          {/* keyed by route so every page eases in */}
          <div key={pathname} className="animate-page-in">{children}</div>
        </main>
      </div>

      {mobileTabs && (
        <MobileTabs tabs={mobileTabs} moreItems={moreItems} moreActive={moreActive} onLogout={onLogout} pathname={pathname} />
      )}
    </div>
    </SkinContext.Provider>
  );
}

function MobileTabs({ tabs, moreItems, moreActive, onLogout, pathname }) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheetRef = useRef(null);
  const close = () => setSheetOpen(false);

  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) { setLastPath(pathname); if (sheetOpen) setSheetOpen(false); }

  useDialogBehaviour(sheetOpen, close, sheetRef);

  const tabClass = (active) => cn('flex h-8 w-14 items-center justify-center rounded-full transition-colors', active ? 'bg-primary/10 text-primary' : 'text-subtle');
  const labelClass = (active) => cn('mt-0.5 text-xs font-semibold', active ? 'text-primary' : 'text-muted');

  return (
    <>
      {sheetOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/40" onClick={close} aria-hidden="true" />
          <div ref={sheetRef} role="dialog" aria-modal="true" aria-label="More pages"
            className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-border bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border" aria-hidden="true" />
            <nav aria-label="More" className="space-y-1">
              {moreItems.map((item) => <NavItem key={item.to} item={item} tone="light" onNavigate={close} />)}
              <button type="button" onClick={() => { close(); onLogout(); }}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-danger transition-colors hover:bg-danger/10">
                <LogOut aria-hidden="true" className="h-[18px] w-[18px]" /> Log out
              </button>
            </nav>
          </div>
        </div>
      )}

      <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <NavLink key={t.to} to={t.to} end={t.end} className="flex min-h-[56px] flex-1 flex-col items-center justify-center">
              {({ isActive }) => (
                <>
                  <span className={tabClass(isActive)}><Icon aria-hidden="true" className="h-5 w-5" /></span>
                  <span className={labelClass(isActive)}>{t.short || t.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
        <button type="button" onClick={() => setSheetOpen(true)} aria-expanded={sheetOpen} aria-haspopup="dialog"
          className="flex min-h-[56px] flex-1 flex-col items-center justify-center">
          <span className={tabClass(moreActive || sheetOpen)}><MoreHorizontal aria-hidden="true" className="h-5 w-5" /></span>
          <span className={labelClass(moreActive || sheetOpen)}>More</span>
        </button>
      </nav>
    </>
  );
}
