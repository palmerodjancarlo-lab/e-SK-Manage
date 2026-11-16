// config/landingDefaults.js — what the public landing page says when the SK Chairperson has not
// changed it, and the rules for what he may save (Head Console → Landing Page).
// The frontend keeps the same defaults in src/lib/landingContent.js as an offline fallback;
// change both together.

const DEFAULT_LANDING = {
  hero: {
    image: '',          // background photo URL (uploaded through /upload/landing-hero); '' = night-blue only
    overlay: 65,        // how dark the photo is shaded (0–90 %) so the white text stays readable
    headline: 'Kabataang Tawiran, kaagapay sa kaunlaran.',
    highlight: 'kaagapay', // a word or phrase in the headline shown in sun-yellow
    subtitle: 'The Sangguniang Kabataan of Barangay Tawiran. Join SK activities, follow every program, and see how the youth fund is spent.',
    ctaLabel: 'Register as a member',
    secondaryLabel: 'See the programs',
  },
  history: {
    show: true,
    quote: 'Providing opportunities for young people to participate in local governance and community development.',
    quoteHighlight: 'local governance',
    title: 'History of the Sangguniang Kabataan',
    place: 'Barangay Tawiran, Santa Cruz, Marinduque',
    paragraphs: [
      'The Sangguniang Kabataan (SK) of Barangay Tawiran, Santa Cruz, Marinduque, serves as the representative body of the youth, providing opportunities for young people to participate in local governance and community development.',
      'Established under the Local Government Code of 1991 and strengthened through Republic Act No. 10742, as amended by Republic Act No. 11768, the SK continues to promote youth empowerment, leadership, volunteerism, and active participation.',
      'Through its various programs and activities, the SK of Barangay Tawiran remains committed to addressing the needs of the Katipunan ng Kabataan and developing responsible young leaders who contribute to the progress and development of the barangay.',
    ],
    timeline: [
      { year: '1991', name: 'Local Government Code', note: 'Republic Act No. 7160' },
      { year: '2016', name: 'SK Reform Act', note: 'Republic Act No. 10742' },
      { year: '2022', name: 'Amendments to the SK Reform Act', note: 'Republic Act No. 11768' },
    ],
  },
  programs: {
    show: true,
    title: 'What the SK is doing for the youth',
    description: 'Programs the SK is carrying out for the kabataan of Tawiran. Members can open each one to see its updates, photos and spending.',
  },
  updates: { show: true, title: 'Coming up', noticesTitle: 'Notices' },
  council: { show: true, title: 'Serving Barangay Tawiran', description: 'Elected by the Katipunan ng Kabataan to serve the youth of Tawiran.' },
  join: {
    show: true,
    title: 'Aged 15 to 30 and living in Tawiran?',
    text: 'Register online from any phone. Have an email address you can open and a photo of a valid ID or residency document ready.',
    perks: [
      'Check in to activities with a QR code',
      "Earn points toward the SK's yearly recognition",
      "See the SK's approved budget and spending",
      'Follow every program from plan to completion',
    ],
  },
  contact: {
    show: true,
    title: 'Reach the SK office',
    description: 'For questions about programs, membership or other SK concerns.',
    note: "The SK's yearly work follows the Comprehensive Barangay Youth Development Plan (CBYDP) and the Annual Barangay Youth Investment Program (ABYIP).",
  },
}

// Limits for each kind of field
const LIMITS = { short: 80, line: 160, text: 600, para: 1500 }
const FIELDS = {
  hero: { headline: 'line', highlight: 'short', subtitle: 'text', ctaLabel: 'short', secondaryLabel: 'short' },
  history: { quote: 'text', quoteHighlight: 'short', title: 'line', place: 'line' },
  programs: { title: 'line', description: 'text' },
  updates: { title: 'line', noticesTitle: 'line' },
  council: { title: 'line', description: 'text' },
  join: { title: 'line', text: 'text' },
  contact: { title: 'line', description: 'text', note: 'text' },
}
const SHOWABLE = ['history', 'programs', 'updates', 'council', 'join', 'contact']

const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+$/g, '').replace(/^\s+/g, '').slice(0, max) : undefined)
const strList = (v, maxItems, maxLen) => (Array.isArray(v)
  ? v.map((x) => str(x, maxLen)).filter((x) => x).slice(0, maxItems)
  : undefined)
const isImage = (u) => u === '' || /^https:\/\/[^\s"'<>]+$/i.test(u)

// Merge saved content over the defaults; anything missing or empty falls back to the default.
function mergeLanding(saved) {
  const out = JSON.parse(JSON.stringify(DEFAULT_LANDING))
  if (!saved || typeof saved !== 'object') return out
  for (const section of Object.keys(out)) {
    const src = saved[section]
    if (!src || typeof src !== 'object') continue
    for (const key of Object.keys(out[section])) {
      const v = src[key]
      if (v === undefined || v === null) continue
      if (typeof out[section][key] === 'string') { if (typeof v === 'string' && (v.trim() || key === 'image')) out[section][key] = v }
      else if (typeof out[section][key] === 'boolean') { if (typeof v === 'boolean') out[section][key] = v }
      else if (typeof out[section][key] === 'number') { if (Number.isFinite(v)) out[section][key] = v }
      // paragraphs always keep at least one; the timeline and the join list may be emptied on purpose
      else if (Array.isArray(out[section][key]) && Array.isArray(v) && (v.length || key !== 'paragraphs')) out[section][key] = v
    }
  }
  return out
}

// Clean what the Chairperson sent: only known fields, trimmed and capped. Returns { value } or { error }.
function sanitizeLanding(input) {
  if (!input || typeof input !== 'object') return { error: 'Nothing to save.' }
  const value = {}
  for (const [section, fields] of Object.entries(FIELDS)) {
    const src = input[section]
    if (!src || typeof src !== 'object') continue
    const sec = {}
    for (const [key, kind] of Object.entries(fields)) {
      const v = str(src[key], LIMITS[kind])
      if (v !== undefined) sec[key] = v
    }
    if (SHOWABLE.includes(section) && typeof src.show === 'boolean') sec.show = src.show
    value[section] = sec
  }
  const hero = input.hero || {}
  if (hero.image !== undefined) {
    const img = typeof hero.image === 'string' ? hero.image.trim() : null
    if (img === null || !isImage(img)) return { error: 'The background photo must be an uploaded image link.' }
    value.hero = { ...(value.hero || {}), image: img }
  }
  if (hero.overlay !== undefined) {
    const o = Number(hero.overlay)
    if (!Number.isFinite(o)) return { error: 'Photo shading must be a number.' }
    value.hero = { ...(value.hero || {}), overlay: Math.max(0, Math.min(90, Math.round(o))) }
  }
  const h = input.history || {}
  const paras = strList(h.paragraphs, 8, LIMITS.para)
  if (paras !== undefined) value.history = { ...(value.history || {}), paragraphs: paras }
  if (Array.isArray(h.timeline)) {
    const tl = h.timeline.slice(0, 8).map((t) => ({
      year: str(t?.year, 12) || '', name: str(t?.name, LIMITS.short) || '', note: str(t?.note, LIMITS.short) || '',
    })).filter((t) => t.year || t.name)
    value.history = { ...(value.history || {}), timeline: tl }
  }
  const perks = strList(input.join?.perks, 8, LIMITS.line)
  if (perks !== undefined) value.join = { ...(value.join || {}), perks }
  return { value }
}

module.exports = { DEFAULT_LANDING, mergeLanding, sanitizeLanding }
