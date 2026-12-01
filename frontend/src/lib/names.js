// A person's name in its parts (the pre-defense panel: compound fields), the same as the server's
// utils/personName.js
export const SUFFIXES = ['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'];
const initial = (m) => (m ? `${m.trim().charAt(0).toUpperCase()}.` : '');
// "Juan M. Dela Cruz Jr."
export const fullName = (u) => (u ? [u.firstName, initial(u.middleName), u.lastName, u.suffix].filter(Boolean).join(' ') : '');
