// utils/referenceCode.js
const Program = require('../models/Program')

// A PPA's reference code when the SK leaves it blank (the pre-defense panel: "system generated"):
// the fiscal year and the next number of that year, e.g. 2026-001, 2026-002. Codes the SK typed
// (such as the account code 5-02-03-990) are kept as they are.
const nextReferenceCode = async (fiscalYear) => {
  const year = Number(fiscalYear) || new Date().getFullYear()
  const taken = await Program.find({ referenceCode: new RegExp(`^${year}-\\d+$`) }).setOptions({ withArchived: true }).select('referenceCode').lean()
  const last = taken.reduce((m, p) => Math.max(m, Number(String(p.referenceCode).split('-')[1]) || 0), 0)
  return `${year}-${String(last + 1).padStart(3, '0')}`
}

module.exports = { nextReferenceCode }
