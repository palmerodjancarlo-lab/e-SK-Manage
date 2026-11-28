// "What was bought?" — the expense's object of expenditure, from the barangay chart of accounts,
// shown in plain words (lib/accountsPlain.js). The account decides the class (PS / MOOE / CO) the
// expense is charged to in its PPA; the official account name is shown under the choice.
// Optional when recording: the Chairperson sets it before approving if it is left blank.
import { Select } from '../ui';
import { useBudgetRef, accountsByClass, accountLabel, accountOf, CLASS_PLAIN } from '../../lib/budget';
import { plainAccount, PLAIN_CLASS, CLASS_PICK_ORDER } from '../../lib/accountsPlain';

export default function ObjectSelect({ value, onChange, label = 'What was bought?', required = false, blankHint }) {
  const ref = useBudgetRef();
  const picked = accountOf(ref.data, value);
  const groups = accountsByClass(ref.data).filter((g) => g.cls)
    .sort((a, b) => CLASS_PICK_ORDER.indexOf(a.cls.key) - CLASS_PICK_ORDER.indexOf(b.cls.key));
  const hint = picked
    ? `Official account: ${accountLabel(picked)} · ${CLASS_PLAIN[picked.cls]}`
    : blankHint || 'Not sure? Leave it blank. The SK Chairperson sets it before approving.';
  return (
    <Select label={label} value={value} onChange={(e) => onChange(e.target.value)} required={required} hint={hint}>
      <option value="">{ref.isLoading ? 'Loading…' : 'Choose what was bought…'}</option>
      {groups.map(({ cls: c, accounts }) => (
        <optgroup key={c.key} label={PLAIN_CLASS[c.key] || c.label}>
          {[...accounts].sort((a, b) => plainAccount(a).localeCompare(plainAccount(b))).map((a) => <option key={a.key} value={a.key}>{plainAccount(a)}</option>)}
        </optgroup>
      ))}
    </Select>
  );
}
