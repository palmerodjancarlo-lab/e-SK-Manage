// config/barangay.js
// Barangay Tawiran facts the forms check against. The sitio list is the SK's own list.
const SITIOS = ['Ibaba', 'Biglang Awa', 'Ilaya', 'Central 1', 'Central 2', 'Sikatuna', 'Cabatuan']

// Sex choices for new entries (the ISO evaluators asked to drop "Prefer not to say").
// Older records may still hold it; the model keeps accepting it so they still save.
const SEXES = ['Male', 'Female']

// Minimum password length (the ISO evaluators asked for 12)
const MIN_PASSWORD = 12

// The same name typed differently ("juan  dela cruz") is the same name
const nameKey = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ')
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Case-insensitive exact match on a name, for duplicate-account checks
const sameName = (s) => new RegExp(`^\\s*${escapeRe(nameKey(s)).replace(/ /g, '\\s+')}\\s*$`, 'i')

module.exports = { SITIOS, SEXES, MIN_PASSWORD, nameKey, sameName }
