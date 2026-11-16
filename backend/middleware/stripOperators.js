// middleware/stripOperators.js
// Removes MongoDB operator keys ("$ne", "$gt", "$where" …) and dotted keys from request bodies
// and route params before any controller sees them. A client never needs to send these, and
// without this a body such as { "email": { "$ne": null } } could change what a query matches
// (NoSQL injection). Query strings are already flat in Express 5 (the "simple" parser), so they
// carry no objects. Returns a 400 when anything had to be removed, so the attempt is visible.

const clean = (value, depth = 0) => {
  if (depth > 20 || value === null || typeof value !== 'object') return { value, removed: false }
  let removed = false
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const r = clean(value[i], depth + 1)
      value[i] = r.value
      removed = removed || r.removed
    }
    return { value, removed }
  }
  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor' || key === 'prototype') {
      delete value[key]
      removed = true
      continue
    }
    const r = clean(value[key], depth + 1)
    value[key] = r.value
    removed = removed || r.removed
  }
  return { value, removed }
}

const stripOperators = (req, res, next) => {
  const body = clean(req.body)
  const params = clean(req.params)
  if (body.removed || params.removed) {
    return res.status(400).json({ message: 'The request contained fields that are not allowed.' })
  }
  next()
}

module.exports = { stripOperators, clean }
