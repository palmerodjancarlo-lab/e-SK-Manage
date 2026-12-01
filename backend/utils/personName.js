// utils/personName.js
// A person's name in its parts (the pre-defense panel: compound fields): first, middle, last and suffix.
const SUFFIXES = ['', 'Jr.', 'Sr.', 'II', 'III', 'IV', 'V']
const clean = (v, max = 60) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max)
// the suffix as typed, matched to the list ('jr' → 'Jr.'), or null when it isn't one
const readSuffix = (v) => {
  const s = clean(v, 10)
  if (!s) return ''
  return SUFFIXES.find((x) => x && x.replace('.', '').toLowerCase() === s.replace('.', '').toLowerCase()) ?? null
}
const initial = (m) => (m ? `${m.trim().charAt(0).toUpperCase()}.` : '')
// "Juan M. Dela Cruz Jr." — on official documents and printouts
const fullName = (u) => (u ? [u.firstName, initial(u.middleName), u.lastName, u.suffix].filter(Boolean).join(' ') : '')
// "Dela Cruz, Juan M. Jr." — sorted lists and attendance sheets
const formalName = (u) => (u ? `${u.lastName}, ${[u.firstName, initial(u.middleName), u.suffix].filter(Boolean).join(' ')}` : '')
module.exports = { SUFFIXES, readSuffix, clean, fullName, formalName }
