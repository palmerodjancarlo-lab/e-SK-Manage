// What attending an event or activity counts as in the SK's award matrix.
// The points come from the matrix, so officers pick the criterion instead of typing a number.
import { Select } from '../ui';
import { useMatrix, eventCriteria } from '../../lib/awards';

export default function CriterionSelect({ value, onChange, label = 'Counts as (points)', name = 'criterion' }) {
  const { data, isLoading } = useMatrix();
  const options = eventCriteria(data);
  const picked = options.find((c) => c.key === value);
  return (
    <Select label={label} name={name} value={value} onChange={onChange}
      hint={picked ? `Members who attend earn ${picked.points} points (set by the SK’s award matrix).` : undefined}>
      {isLoading && <option value={value}>Loading…</option>}
      {options.map((c) => <option key={c.key} value={c.key}>{c.label} · {c.points} pts</option>)}
    </Select>
  );
}
