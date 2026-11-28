// lib/audience.js — "For Ilaya · Female only": who an event or PPA is for.
// Same wording as backend/utils/audience.js (audienceLabel).
export const audienceText = (x) => [
  (x?.sitios || []).length ? `For ${x.sitios.join(', ')}` : '',
  x?.openToSex && x.openToSex !== 'all' ? `${x.openToSex} only` : '',
].filter(Boolean).join(' · ');
