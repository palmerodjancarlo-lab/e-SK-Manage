// utils/money.js
// Exact peso arithmetic (audit F-20, master prompt 8.3). Amounts stay stored as pesos (no data
// migration), but:
//   • every money field is rounded to whole centavos when it is saved (the `set: money.round`
//     setter on the models), and
//   • every total is added as whole centavos (integers), in JavaScript and in MongoDB, and turned
//     back into pesos only at the end.
// Integers up to 9 007 199 254 740 991 centavos (₱90 trillion) add exactly, so no rounding drift.

// pesos → whole centavos. toFixed(6) first, so 1.005 (stored as 1.00499999…) counts as 101 centavos.
const toCents = (pesos) => {
  const n = Number(pesos)
  if (!Number.isFinite(n)) return 0
  return Math.round(Number((n * 100).toFixed(6)))
}
// whole centavos → pesos
const fromCents = (cents) => (Number(cents) || 0) / 100
// pesos rounded to whole centavos (the model setter and the general rounding helper)
const round = (pesos) => fromCents(toCents(pesos))
// add amounts exactly
const sum = (amounts) => fromCents((amounts || []).reduce((s, a) => s + toCents(a), 0))
const add = (...amounts) => sum(amounts)
const sub = (a, b) => fromCents(toCents(a) - toCents(b))
// a percentage of an amount, rounded to whole centavos (e.g. the 25% cap)
const pct = (pesos, rate) => fromCents(Math.round(toCents(pesos) * rate))

// MongoDB: { $sum: '$amount' } adds binary fractions. `cents(pipeline)` rewrites every
// `{ $sum: '$field' }` inside a $group into a sum of whole centavos and adds a stage right after
// the $group that turns those totals back into pesos. Counts ({ $sum: 1 }) are left alone.
const MONEY_FIELDS = new Set(['$amount'])
const cents = (pipeline) => {
  const out = []
  for (const stage of pipeline) {
    if (!stage.$group) { out.push(stage); continue }
    const group = {}
    const converted = []
    for (const [k, v] of Object.entries(stage.$group)) {
      if (v && typeof v === 'object' && typeof v.$sum === 'string' && MONEY_FIELDS.has(v.$sum)) {
        group[k] = { $sum: { $round: [{ $multiply: [{ $ifNull: [v.$sum, 0] }, 100] }, 0] } }
        converted.push(k)
      } else group[k] = v
    }
    out.push({ $group: group })
    if (converted.length) out.push({ $set: Object.fromEntries(converted.map((k) => [k, { $divide: [`$${k}`, 100] }])) })
  }
  return out
}

module.exports = { toCents, fromCents, round, sum, add, sub, pct, cents }
