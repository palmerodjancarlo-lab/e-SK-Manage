// utils/moneyHistory.js
// The life of a money record (fund or expense), kept on the record itself and never cleared:
// recorded, approved, rejected, voided, restored, edited, charged (moved to a program).
// Restoring a voided record adds an entry instead of erasing the void, so the books show
// every step even after a restore (master prompt 11.4; audit findings F-02 and F-03).

const ACTIONS = ['recorded', 'approved', 'rejected', 'voided', 'restored', 'edited', 'charged', 'paid']

// Schema definition shared by Fund and Expense
const statusHistoryField = [{
  action: { type: String, enum: ACTIONS, required: true },
  by:     { type: require('mongoose').Schema.Types.ObjectId, ref: 'User', default: null },
  at:     { type: Date, default: Date.now },
  reason: { type: String, default: '', trim: true, maxlength: 500 },
  detail: { type: String, default: '', trim: true, maxlength: 500 }, // e.g. "Amount ₱500 → ₱450", "Liga → Tree Planting"
  _id: false,
}]

// Append one entry to a loaded document (the caller saves it)
const addHistory = (doc, action, user, { reason = '', detail = '' } = {}) => {
  if (!doc.statusHistory) doc.statusHistory = []
  doc.statusHistory.push({ action, by: user?._id || null, at: new Date(), reason: String(reason || '').slice(0, 500), detail: String(detail || '').slice(0, 500) })
}

// The first entry for a record being created: { statusHistory: [...] } to spread into create()
const firstHistory = (user, extra = []) => ({
  statusHistory: [{ action: 'recorded', by: user?._id || null, at: new Date(), reason: '', detail: '' }, ...extra],
})

module.exports = { ACTIONS, statusHistoryField, addHistory, firstHistory }
