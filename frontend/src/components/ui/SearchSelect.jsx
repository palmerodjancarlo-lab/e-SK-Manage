// A dropdown you can type in to search (the SK asked to "type in" the program and project).
// Typing only filters the list — it never creates a new choice, so every expense still
// belongs to a program that exists. Keyboard: ↓/↑ to move, Enter to pick, Esc to cancel.
import { useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { cn } from '../../lib/utils';

// lower-case, without accents, so "pagsasanay" finds "Pagsasanáy" and "liga kabataan" finds "Liga ng Kabataan"
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export default function SearchSelect({ label, hint, value, onChange, options = [], emptyLabel = 'None', placeholder = 'Type to search…', loading = false, noneText = 'Nothing found' }) {
  const id = useId();
  const listId = `${id}-list`;
  const inputRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const picked = options.find((o) => o.value === value);
  const shown = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    const hits = words.length ? options.filter((o) => words.every((w) => fold(o.label).includes(w))) : options;
    return [{ value: '', label: emptyLabel }, ...hits];
  }, [options, query, emptyLabel]);

  const openList = () => { setOpen(true); setQuery(''); setActive(Math.max(0, shown.findIndex((o) => o.value === value))); };
  const close = () => { setOpen(false); setQuery(''); };
  const choose = (o) => { if (o.value !== value) onChange(o.value); close(); inputRef.current?.blur(); };

  const onKey = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return openList();
      setActive((i) => (e.key === 'ArrowDown' ? Math.min(shown.length - 1, i + 1) : Math.max(0, i - 1)));
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      if (shown[active]) choose(shown[active]);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault(); e.stopPropagation(); close();
    }
  };

  const optId = (i) => `${id}-opt-${i}`;
  return (
    <div className="w-full">
      {label && <label htmlFor={id} className="label">{label}</label>}
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
        <input
          ref={inputRef} id={id} type="text" role="combobox" autoComplete="off" spellCheck={false}
          aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={open && shown[active] ? optId(active) : undefined}
          className="input cursor-pointer pl-9 pr-10"
          placeholder={loading ? 'Loading…' : open ? placeholder : emptyLabel}
          value={open ? query : picked?.label || ''}
          onFocus={openList}
          onClick={() => { if (!open) openList(); }}
          onChange={(e) => { setQuery(e.target.value); setActive(e.target.value ? 1 : 0); if (!open) setOpen(true); }}
          onKeyDown={onKey}
          onBlur={close}
        />
        <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
      </div>
      {open && (
        <ul id={listId} role="listbox" aria-label={label} className="mt-1 max-h-60 overflow-auto rounded-xl border border-border bg-surface p-1 shadow-lg">
          {shown.map((o, i) => (
            <li key={o.value || '__none'} id={optId(i)} role="option" aria-selected={o.value === value}
              onMouseDown={(e) => e.preventDefault()} onClick={() => choose(o)} onMouseEnter={() => setActive(i)}
              className={cn('flex min-h-11 cursor-pointer items-center rounded-lg px-3 py-2 text-sm',
                i === active && 'bg-primary/10', o.value === value ? 'font-semibold text-primary' : o.value ? 'text-fg' : 'text-muted')}>
              {o.label}
            </li>
          ))}
          {shown.length === 1 && query && <li role="presentation" className="px-3 py-2 text-sm text-subtle">{noneText} for “{query}”.</li>}
        </ul>
      )}
      {hint && <p className="mt-1.5 text-xs text-subtle">{hint}</p>}
    </div>
  );
}
