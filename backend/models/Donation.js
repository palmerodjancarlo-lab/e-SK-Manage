// models/Donation.js
// Donations to the SK, cash or in kind (audit F-07). Recorded by the SK Treasurer or the Chairperson;
// accepted or declined by the Chairperson, with a reference (e.g. the SK Resolution); the donor is
// acknowledged. An accepted cash donation becomes a fund received (models/Fund.js), which the other
// person still verifies. Nothing is deleted: a donation is declined, never removed.
// The JMC No. 1 s. 2025 text has no rule on accepting donations; these steps are SK practice, to
// confirm with the SK (docs/SYSTEM_AUDIT.md).
const mongoose = require('mongoose')
const { statusHistoryField } = require('../utils/moneyHistory')
const roundMoney = require('../utils/money').round

const donationSchema = new mongoose.Schema({
  kind: { type: String, enum: ['cash', 'in_kind'], required: true },
  donor: {
    name:    { type: String, required: true, trim: true, maxlength: 160 },
    type:    { type: String, enum: ['individual', 'organization', 'business', 'government', 'other'], default: 'individual' },
    contact: { type: String, trim: true, default: '', maxlength: 160 }, // officials only, never shown to members
  },
  // The donor agreed to be named publicly (members' pages, reports). Otherwise "Anonymous donor".
  showDonorName: { type: Boolean, default: false },

  // what was given
  amount:         { type: Number, min: 0, default: 0, set: roundMoney },          // cash
  description:    { type: String, trim: true, default: '', maxlength: 500 },      // in kind: what it is
  quantity:       { type: Number, min: [1, 'The quantity must be at least 1.'], default: null },
  unit:           { type: String, trim: true, default: '', maxlength: 30 },
  estimatedValue: { type: Number, min: 0, default: 0, set: roundMoney },          // in kind, as stated by the donor or estimated
  dateReceived:   { type: Date, required: true },
  proof:          { type: String, default: '' },  // deposit slip, deed of donation, delivery receipt, photo
  // a donation may be for a purpose only
  program:        { type: mongoose.Schema.Types.ObjectId, ref: 'Program', default: null },
  restriction:    { type: String, trim: true, default: '', maxlength: 300 },

  status: { type: String, enum: ['offered', 'accepted', 'declined'], default: 'offered' },
  acceptance: {
    reference: { type: String, trim: true, default: '', maxlength: 120 }, // SK Resolution No., or how it was accepted
    by:        { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    at:        { type: Date, default: null },
  },
  declineReason: { type: String, trim: true, default: '', maxlength: 300 },
  // the donor was thanked in writing
  acknowledgement: {
    reference: { type: String, trim: true, default: '', maxlength: 120 }, // acknowledgement receipt / letter No.
    date:      { type: Date, default: null },
    by:        { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  // in kind: who keeps it, and what became of it
  custodian: { type: String, trim: true, default: '', maxlength: 120 },
  usedFor:   { type: String, trim: true, default: '', maxlength: 500 },
  // an accepted cash donation is recorded as a fund received
  fund: { type: mongoose.Schema.Types.ObjectId, ref: 'Fund', default: null },

  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  notes: { type: String, trim: true, default: '', maxlength: 500 },
  statusHistory: statusHistoryField,
}, { timestamps: true })

donationSchema.plugin(require('../utils/auditFields').auditFields)

module.exports = mongoose.model('Donation', donationSchema)
