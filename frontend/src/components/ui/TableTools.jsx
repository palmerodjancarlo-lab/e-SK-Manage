// Search box and an optional filter above a list table, laid out like the Member Registry's.
// The page filters its own rows; this only draws the controls.
import { Search } from 'lucide-react';
import Input from './Input';
import Select from './Select';
import { cn } from '../../lib/utils';

// filter: { label, value, onChange, options: [[value, text]] }
export default function TableTools({ q, onQ, placeholder = 'Search…', filter, count, className }) {
  return (
    <div className={cn('mb-3 flex flex-col gap-2 sm:flex-row sm:items-center', className)}>
      <div className="min-w-0 flex-1 sm:max-w-sm">
        <Input aria-label={placeholder.replace('…', '')} placeholder={placeholder} value={q} type="search"
          onChange={(e) => onQ(e.target.value)} leftIcon={<Search className="h-4 w-4" />} />
      </div>
      {filter && (
        <div className="sm:w-52">
          <Select aria-label={filter.label} value={filter.value} onChange={(e) => filter.onChange(e.target.value)}>
            {filter.options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </Select>
        </div>
      )}
      {count != null && <p className="text-sm text-muted sm:ml-auto">{count}</p>}
    </div>
  );
}
