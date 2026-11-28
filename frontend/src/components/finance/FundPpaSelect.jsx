// Which PPA a fund receipt is for (a donation, grant or sponsor given for a program), so the
// money can be traced to it and acknowledged (the ISO evaluators). Optional: the SK Fund itself
// is for the whole year.
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { Select } from '../ui';

export default function FundPpaSelect({ value, onChange }) {
  const q = useQuery({ queryKey: ['budget', 'overview'], queryFn: async () => (await api.get('/budget/overview')).data.programs || [] });
  return (
    <Select label="For which PPA? (optional)" value={value || ''} onChange={(e) => onChange(e.target.value)}
      hint="For a donation, grant or sponsor given for one program. It shows on that PPA’s Budget & funding and thanks the giver on the members’ Programs page.">
      <option value="">Not for one PPA (e.g. the yearly SK Fund)</option>
      {(q.data || []).map((p) => <option key={p._id} value={p._id}>{p.title}{p.fiscalYear ? ` (FY ${p.fiscalYear})` : ''}</option>)}
    </Select>
  );
}
