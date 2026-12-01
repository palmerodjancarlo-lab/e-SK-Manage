// controllers/donationController.js — donations to the SK, cash or in kind (audit F-07)
const mongoose = require('mongoose')
const Donation = require('../models/Donation')
const Fund = require('../models/Fund')
const Program = require('../models/Program')
const User = require('../models/User')
const AuditLog = require('../models/AuditLog')
const serverError = require('../utils/serverError')
const money = require('../utils/money')
const { addHistory, firstHistory } = require('../utils/moneyHistory')
const { checkerFor } = require('../utils/twoPerson')

const KINDS = ['cash', 'in_kind']
const DONOR_TYPES = ['individual', 'organization', 'business', 'government', 'other']
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
const isUrl = (v) => typeof v === 'string' && /^https:\/\//.test(v.trim())
const pesoText = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`
const what = (d) => (d.kind === 'cash' ? pesoText(d.amount) : `${d.quantity ? `${d.quantity} ${d.unit || ''} `.trim() + ' ' : ''}${d.description} (about ${pesoText(d.estimatedValue)})`)

const populateAll = (q) => q
  .populate('program', 'title')
  .populate('recordedBy acceptance.by acknowledgement.by', 'firstName lastName role')
  .populate('createdBy updatedBy', 'firstName lastName')
  .populate('statusHistory.by', 'firstName lastName')
  .populate('fund', 'amount needsVerification isVoided')

// GET /api/donations
const listDonations = async (req, res) => {
  try {
    const donations = await populateAll(Donation.find().sort({ dateReceived: -1 })).lean()
    res.json({ donations })
  } catch (error) { serverError(res, error) }
}

// POST /api/donations — the Treasurer or the Chairperson records a donation offered or received
const recordDonation = async (req, res) => {
  try {
    const b = req.body || {}
    const kind = KINDS.includes(b.kind) ? b.kind : null
    if (!kind) return res.status(400).json({ message: 'Choose cash or in kind.' })
    const donorName = str(b.donor?.name, 160)
    if (!donorName) return res.status(400).json({ message: 'Enter the donor’s name (it is shown publicly only if they agree).' })
    const dateReceived = b.dateReceived ? new Date(b.dateReceived) : null
    if (!dateReceived || Number.isNaN(dateReceived.getTime())) return res.status(400).json({ message: 'Enter the date it was given.' })
    const amount = money.round(b.amount)
    const estimatedValue = money.round(b.estimatedValue)
    const description = str(b.description, 500)
    if (kind === 'cash' && !(amount > 0)) return res.status(400).json({ message: 'Enter the amount donated.' })
    if (kind === 'in_kind' && !description) return res.status(400).json({ message: 'Describe what was given (e.g. 20 basketballs, a sound system).' })
    if (!isUrl(b.proof)) return res.status(400).json({ message: 'Attach the proof: deposit slip, deed of donation, delivery receipt or a photo.' })
    let program = null
    if (b.program) {
      if (!mongoose.isValidObjectId(String(b.program)) || !(await Program.exists({ _id: b.program }))) return res.status(400).json({ message: 'Choose a program from the list.' })
      program = b.program
    }
    const quantity = Number(b.quantity)
    // a quantity, when given, is at least 1 (0 or a negative used to be saved as blank without a word)
    if (kind === 'in_kind' && b.quantity !== undefined && b.quantity !== null && b.quantity !== '' && !(Number.isFinite(quantity) && quantity >= 1)) {
      return res.status(400).json({ message: 'The quantity must be at least 1, or leave it blank.' })
    }
    const donation = await Donation.create({
      kind,
      donor: { name: donorName, type: DONOR_TYPES.includes(b.donor?.type) ? b.donor.type : 'individual', contact: str(b.donor?.contact, 160) },
      showDonorName: b.showDonorName === true,
      amount: kind === 'cash' ? amount : 0,
      description, quantity: kind === 'in_kind' && Number.isFinite(quantity) && quantity > 0 ? quantity : null, unit: str(b.unit, 30),
      estimatedValue: kind === 'in_kind' ? estimatedValue : 0,
      dateReceived, proof: b.proof.trim(), program, restriction: str(b.restriction, 300),
      custodian: str(b.custodian, 120), notes: str(b.notes, 500),
      recordedBy: req.user._id,
      ...firstHistory(req.user),
    })
    await AuditLog.create({ user: req.user._id, action: 'RECORD_DONATION', details: `${req.user.firstName} ${req.user.lastName} recorded a ${kind === 'cash' ? 'cash' : 'in-kind'} donation from ${donorName}: ${what(donation)}` })
    res.status(201).json({ message: 'Donation recorded. The SK Chairperson accepts or declines it.', donation })
  } catch (error) { serverError(res, error) }
}

// PUT /api/donations/:id/accept { reference } — the Chairperson accepts it. Cash becomes a fund received.
const acceptDonation = async (req, res) => {
  try {
    const d = await Donation.findById(req.params.id)
    if (!d) return res.status(404).json({ message: 'Donation not found.' })
    if (d.status !== 'offered') return res.status(400).json({ message: `This donation is already ${d.status}.` })
    const reference = str(req.body?.reference, 120)
    if (reference.length < 3) return res.status(400).json({ message: 'Write how it was accepted, e.g. SK Resolution No. 12, s. 2026.' })
    d.status = 'accepted'
    d.acceptance = { reference, by: req.user._id, at: new Date() }
    addHistory(d, 'approved', req.user, { detail: `Accepted: ${reference}` })
    if (d.kind === 'cash') {
      // The money is recorded as received in the name of whoever recorded the donation, so the
      // two-person check still applies (the other person verifies it in Funds & Expenses)
      const recorder = await User.findById(d.recordedBy).select('role').lean()
      const checker = await checkerFor(recorder?.role)
      const fund = await Fund.create({
        source: `Donation: ${d.showDonorName ? d.donor.name : 'anonymous donor'}`, sourceType: 'donation', amount: d.amount,
        dateReceived: d.dateReceived, program: d.program, purpose: d.restriction, receiptPhoto: d.proof,
        notes: `Accepted donation (${reference})`, recordedBy: d.recordedBy, needsVerification: !!checker,
        statusHistory: [{ action: 'recorded', by: d.recordedBy, at: new Date(), reason: '', detail: `From an accepted donation (${reference})` }],
      })
      d.fund = fund._id
    }
    await d.save()
    await AuditLog.create({ user: req.user._id, action: 'ACCEPT_DONATION', details: `${req.user.firstName} ${req.user.lastName} accepted the donation from ${d.donor.name}: ${what(d)} — ${reference}` })
    res.json({ message: d.kind === 'cash' ? 'Accepted. It is now a fund received, waiting for verification in Funds & Expenses.' : 'Accepted.', donation: d })
  } catch (error) { serverError(res, error) }
}

// PUT /api/donations/:id/decline { reason } — kept, with the reason
const declineDonation = async (req, res) => {
  try {
    const d = await Donation.findById(req.params.id)
    if (!d) return res.status(404).json({ message: 'Donation not found.' })
    if (d.status !== 'offered') return res.status(400).json({ message: `This donation is already ${d.status}.` })
    const reason = str(req.body?.reason, 300)
    if (reason.length < 5) return res.status(400).json({ message: 'Write why it is declined.' })
    d.status = 'declined'
    d.declineReason = reason
    addHistory(d, 'rejected', req.user, { reason })
    await d.save()
    await AuditLog.create({ user: req.user._id, action: 'DECLINE_DONATION', details: `${req.user.firstName} ${req.user.lastName} declined the donation from ${d.donor.name}: ${what(d)} — ${reason}` })
    res.json({ message: 'Declined. The record is kept with the reason.', donation: d })
  } catch (error) { serverError(res, error) }
}

// PUT /api/donations/:id/acknowledge { reference, date } — the donor was thanked in writing
const acknowledgeDonation = async (req, res) => {
  try {
    const d = await Donation.findById(req.params.id)
    if (!d) return res.status(404).json({ message: 'Donation not found.' })
    if (d.status !== 'accepted') return res.status(400).json({ message: 'Only an accepted donation is acknowledged.' })
    if (d.acknowledgement?.date) return res.status(400).json({ message: 'Already acknowledged.' })
    const reference = str(req.body?.reference, 120)
    const date = req.body?.date ? new Date(req.body.date) : null
    if (!reference) return res.status(400).json({ message: 'Enter the acknowledgement receipt or letter number.' })
    if (!date || Number.isNaN(date.getTime())) return res.status(400).json({ message: 'Enter the date it was given to the donor.' })
    d.acknowledgement = { reference, date, by: req.user._id }
    addHistory(d, 'edited', req.user, { detail: `Acknowledged: ${reference}` })
    await d.save()
    await AuditLog.create({ user: req.user._id, action: 'ACKNOWLEDGE_DONATION', details: `${req.user.firstName} ${req.user.lastName} recorded the acknowledgement of ${d.donor.name}'s donation: ${reference}` })
    res.json({ message: 'Acknowledgement recorded.', donation: d })
  } catch (error) { serverError(res, error) }
}

// PUT /api/donations/:id/use { custodian?, usedFor? } — in kind: who keeps it and what it was used for
const updateUse = async (req, res) => {
  try {
    const d = await Donation.findById(req.params.id)
    if (!d) return res.status(404).json({ message: 'Donation not found.' })
    if (d.kind !== 'in_kind' || d.status !== 'accepted') return res.status(400).json({ message: 'Only an accepted in-kind donation has a custodian and use.' })
    const before = `${d.custodian} | ${d.usedFor}`
    if (req.body?.custodian !== undefined) d.custodian = str(req.body.custodian, 120)
    if (req.body?.usedFor !== undefined) d.usedFor = str(req.body.usedFor, 500)
    addHistory(d, 'edited', req.user, { detail: `Custodian / use: ${before} → ${d.custodian} | ${d.usedFor}` })
    await d.save()
    await AuditLog.create({ user: req.user._id, action: 'UPDATE_DONATION_USE', details: `${req.user.firstName} ${req.user.lastName} updated ${d.donor.name}'s in-kind donation: kept by ${d.custodian || '—'}; used for ${d.usedFor || '—'}` })
    res.json({ message: 'Saved.', donation: d })
  } catch (error) { serverError(res, error) }
}

module.exports = { listDonations, recordDonation, acceptDonation, declineDonation, acknowledgeDonation, updateUse }
