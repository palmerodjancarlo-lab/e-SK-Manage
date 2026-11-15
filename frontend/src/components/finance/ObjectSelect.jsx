// "Object of expenditure" — what the money was spent on, from the barangay chart of accounts.
// The account decides the class (PS / MOOE / CO) the expense is charged to in its PPA.
import { Select } from '../ui';
import { useBudgetRef, accountsByClass, accountLabel, accountOf, CLASS_SHORT } from '../../lib/budget';

export default function ObjectSelect({ value, onChange, label = 'Object of expenditure', required = true }) {
  const ref = useBudgetRef();
  const picked = accountOf(ref.data, value);
  const cls = picked && (ref.data?.classes || []).find((c) => c.key === picked.cls);
  return (
    <Select label={label} value={value} onChange={(e) => onChange(e.target.value)} required={required}
      hint={cls ? `Charged to the PPA’s ${cls.label}. ${cls.definition}` : 'What the money was spent on. It decides whether this is PS, MOOE or Capital Outlay.'}>
      <option value="">{ref.isLoading ? 'Loading…' : 'Choose…'}</option>
      {accountsByClass(ref.data).map(({ cls: c, accounts }) => c && (
        <optgroup key={c.key} label={c.label}>
          {accounts.map((a) => <option key={a.key} value={a.key}>{accountLabel(a)} ({CLASS_SHORT[a.cls]})</option>)}
        </optgroup>
      ))}
    </Select>
  );
}
