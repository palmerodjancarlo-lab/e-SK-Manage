// middleware/roleMiddleware.js
// Kept so existing route files keep working: it is the same check as middleware/authorize.js
// (one implementation, so the two can never behave differently; audit F-15).
const authorize = require('./authorize')

module.exports = { authorize }
