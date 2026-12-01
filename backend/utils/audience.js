// utils/audience.js — who an event or PPA is for (the ISO evaluators): particular sitios and/or
// male or female members only. Decided from what members gave at registration (sitio and sex),
// never asked again. SK officials are not limited (they run the activities).
const { SITIOS, SEXES } = require('../config/barangay')

const OPEN_TO = ['all', ...SEXES] // 'all' | 'Male' | 'Female'
const OFFICIAL_ROLES = ['admin', 'sk_chairperson', 'sk_secretary', 'sk_treasurer', 'sk_kagawad']

// Clean the audience fields from a form: { sitios, openToSex } (only what was sent)
const readAudience = (b = {}) => {
  const out = {}
  if (Array.isArray(b.sitios)) out.sitios = [...new Set(b.sitios.filter((s) => require('./lists').has('sitios', s)))]
  if (b.openToSex !== undefined) out.openToSex = OPEN_TO.includes(b.openToSex) ? b.openToSex : 'all'
  return out
}

// Does this member fit? Returns { ok, reason }
const fitsAudience = (doc, user) => {
  if (!user || OFFICIAL_ROLES.includes(user.role)) return { ok: true, reason: '' }
  const sitios = doc?.sitios || []
  if (sitios.length && !sitios.includes(user.purok)) {
    return { ok: false, reason: `This is for members of ${sitios.length === 1 ? `Sitio ${sitios[0]}` : `Sitios ${sitios.join(', ')}`} only.` }
  }
  const sex = doc?.openToSex || 'all'
  if (sex !== 'all' && user.sex !== sex) {
    return { ok: false, reason: `This is for ${sex === 'Male' ? 'male' : 'female'} members only.` }
  }
  return { ok: true, reason: '' }
}

// MongoDB filter: what a member may see (officials see everything)
const audienceFilter = (user) => {
  if (!user || OFFICIAL_ROLES.includes(user.role)) return {}
  return {
    $and: [
      { $or: [{ sitios: { $size: 0 } }, { sitios: { $exists: false } }, { sitios: user.purok || '__none__' }] },
      { $or: [{ openToSex: { $in: ['all', null] } }, { openToSex: { $exists: false } }, ...(SEXES.includes(user.sex) ? [{ openToSex: user.sex }] : [])] },
    ],
  }
}

// "For Ilaya · Female only" — for messages and notes
const audienceLabel = (doc) => [
  (doc?.sitios || []).length ? `For ${doc.sitios.join(', ')}` : '',
  doc?.openToSex && doc.openToSex !== 'all' ? `${doc.openToSex} only` : '',
].filter(Boolean).join(' · ')

module.exports = { OPEN_TO, readAudience, fitsAudience, audienceFilter, audienceLabel }
