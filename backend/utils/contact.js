// utils/contact.js
// A contact number: a PH mobile number (09171234567, +639171234567) or a landline (7 to 10 digits).
// Spaces, dashes, dots and brackets are dropped. Returns '' when blank, the cleaned number, or null
// when it isn't a number at all (e.g. "abc").
const readContact = (v) => {
  if (v === undefined) return undefined
  const s = String(v ?? '').trim()
  if (!s) return ''
  const d = s.replace(/[\s\-().]/g, '')
  if (/^(\+?63|0)9\d{9}$/.test(d)) return d.replace(/^\+?63/, '0')
  if (/^\d{7,10}$/.test(d)) return d
  return null
}
const CONTACT_MESSAGE = 'Enter a valid contact number, such as 09171234567.'
module.exports = { readContact, CONTACT_MESSAGE }
