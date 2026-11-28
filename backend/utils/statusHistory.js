// utils/statusHistory.js
// Every change of a record's `status` is kept in an append-only `statusHistory` (audit F-31,
// master prompt 6.4): from, to, who, when and why. Recorded in the save hook, so no controller can
// forget it. Status changes must therefore go through `save()`, never `findByIdAndUpdate`.
//
// A controller can give the reason with `doc.$locals.statusReason = '...'` before saving.
// Old saved words that only mean the same stage (e.g. planned → proposed) are not a change.
const mongoose = require('mongoose')
const { currentUserId } = require('./auditFields')

function statusHistory(schema, { same = () => false } = {}) {
  schema.add({
    statusHistory: [{
      from:   { type: String, default: '' },
      to:     { type: String, required: true },
      by:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      at:     { type: Date, default: Date.now },
      reason: { type: String, default: '', trim: true, maxlength: 1000 },
      _id: false,
    }],
  })

  schema.post('init', function rememberStatus() { this.$locals.statusWas = this.status })

  schema.pre('save', function recordStatus() {
    const by = currentUserId() || this.updatedBy || this.createdBy || null
    const reason = String(this.$locals.statusReason || '').slice(0, 1000)
    if (this.isNew) {
      if (this.status) this.statusHistory.push({ from: '', to: this.status, by, reason })
    } else if (this.isModified('status')) {
      const from = this.$locals.statusWas || ''
      if (from !== this.status && !same(from, this.status)) this.statusHistory.push({ from, to: this.status, by, reason })
    }
    this.$locals.statusWas = this.status
    this.$locals.statusReason = ''
  })
}

module.exports = { statusHistory }
