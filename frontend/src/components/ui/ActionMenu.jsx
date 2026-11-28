// "More" menu: the less-used actions of a card or page header, folded behind one button.
// items: [{ label, icon?, onClick? | to?, danger?, hidden? }]. Escape, a click outside, or choosing closes it.
// The list is placed with fixed coordinates so a card's rounded/overflow edges never clip it.
import { useEffect, useLayoutEffect, useRef, useState, useId } from 'react';
import { Link } from 'react-router-dom';
import { MoreHorizontal } from 'lucide-react';
import { cn } from '../../lib/utils';

// label names the menu for screen readers (e.g. More for “KK Assembly”); the button itself reads `text`
export default function ActionMenu({ items = [], label = 'More', text = 'More', showLabel = true, size = 'md', align = 'end', className }) {
  const list = items.filter((i) => i && !i.hidden);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btn = useRef(null);
  const menu = useRef(null);
  const id = useId();

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const place = () => {
      const r = btn.current.getBoundingClientRect();
      const w = 224;
      const left = align === 'end' ? Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)) : Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
      const below = window.innerHeight - r.bottom;
      const h = menu.current?.offsetHeight || list.length * 44 + 12;
      setPos(below < h + 12 && r.top > h + 12 ? { left, top: r.top - h - 6, w } : { left, top: r.bottom + 6, w });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open, align, list.length]);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector('[role="menuitem"]')?.focus();
    const onDown = (e) => { if (!menu.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); btn.current?.focus(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const els = [...(menu.current?.querySelectorAll('[role="menuitem"]') || [])];
      const i = els.indexOf(document.activeElement);
      els[(i + (e.key === 'ArrowDown' ? 1 : -1) + els.length) % els.length]?.focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey, true); };
  }, [open]);

  if (!list.length) return null;
  const close = () => { setOpen(false); };
  const itemCls = (danger) => cn('flex min-h-[44px] w-full items-center gap-2.5 px-3.5 text-left text-sm font-medium transition-colors focus-visible:outline-none',
    danger ? 'text-danger hover:bg-danger/10 focus-visible:bg-danger/10' : 'text-fg hover:bg-surface2 focus-visible:bg-surface2');

  return (
    <>
      <button ref={btn} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        aria-label={showLabel && label === text ? undefined : label} title={showLabel ? undefined : label}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        className={cn('inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-surface text-sm font-semibold text-fg transition-colors hover:bg-surface2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
          size === 'sm' ? 'h-9 px-2.5' : 'h-11 px-3.5', !showLabel && (size === 'sm' ? 'w-9 px-0' : 'w-11 px-0'), className)}>
        <MoreHorizontal aria-hidden="true" className="h-4 w-4" />{showLabel && <span>{text}</span>}
      </button>
      {open && (
        <div ref={menu} id={id} role="menu" aria-label={label}
          style={{ position: 'fixed', left: pos?.left ?? -9999, top: pos?.top ?? -9999, width: pos?.w ?? 224 }}
          className="z-50 overflow-hidden rounded-xl border border-border bg-surface py-1.5 shadow-lg"
          onClick={(e) => e.stopPropagation()}>
          {list.map((it) => {
            const Icon = it.icon;
            const inner = <>{Icon && <Icon aria-hidden="true" className="h-4 w-4 shrink-0 opacity-80" />}<span className="min-w-0 flex-1">{it.label}</span></>;
            return it.to
              ? <Link key={it.label} to={it.to} role="menuitem" tabIndex={-1} className={itemCls(it.danger)} onClick={close}>{inner}</Link>
              : <button key={it.label} type="button" role="menuitem" tabIndex={-1} className={itemCls(it.danger)} onClick={() => { close(); it.onClick?.(); }}>{inner}</button>;
          })}
        </div>
      )}
    </>
  );
}
