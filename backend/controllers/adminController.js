// controllers/adminController.js
// Admin manages all user accounts
// Admin creates SK official accounts — they cannot self-register

const User     = require('../models/User')
const serverError = require('../utils/serverError')
const AuditLog = require('../models/AuditLog')
const { streamIdDocument } = require('../utils/idDocuments')
const { notifyResidencyChange } = require('../utils/notify')
const { releaseHeldPoints } = require('../utils/heldPoints')

// Roles admin can create
const SK_ROLES = ['sk_chairperson','sk_secretary','sk_treasurer','sk_kagawad']
const SINGLE_ROLES = ['sk_chairperson','sk_secretary','sk_treasurer']
// A random temporary password per account (a shared default would let anyone who knows it
// into every new SK account). Shown once to the Chairperson in the create result.
const tempPassword = () => `sk-${require('crypto').randomBytes(5).toString('hex')}`

// GET /api/admin/users
const getUsers = async (req, res) => {
  try {
    const { role } = req.query
    // archived accounts live in the Archive, not the registry
    const filter = role ? { role, archivedAt: null } : { archivedAt: null }
    const users = await User.find(filter).sort({ createdAt:-1 }).select('-password').populate('createdBy updatedBy', 'firstName lastName')
    res.json({ users })
  } catch (error) {
    serverError(res, error)
  }
}

// GET /api/admin/users/:id
const getUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('-password')
    if (!user) return res.status(404).json({ message: 'User not found.' })
    res.json({ user })
  } catch (error) {
    serverError(res, error)
  }
}

// POST /api/admin/create-sk
// Admin creates SK official accounts
const createSKAccount = async (req, res) => {
  try {
    const { firstName, lastName, password, role, position, contactNumber, address } = req.body
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''

    if (!firstName || !lastName || !email || !password || !role) {
      return res.status(400).json({ message: 'All fields are required.' })
    }

    // Only SK roles allowed through this route
    if (!SK_ROLES.includes(role)) {
      return res.status(400).json({ message: `Invalid role. Must be one of: ${SK_ROLES.join(', ')}` })
    }

    const exists = await User.findOne({ email })
    if (exists) return res.status(400).json({ message: 'Email already registered.' })

    // Check role limits — only 1 chairperson, 1 secretary, 1 treasurer allowed
    if (SINGLE_ROLES.includes(role)) {
      const existing = await User.findOne({ role })
      if (existing) {
        return res.status(400).json({ message: `There is already an existing ${role.replace('sk_','SK ')}. Only one is allowed.` })
      }
    }

    const user = await User.create({
      firstName, lastName, email, password,
      role, position: position || '',
      contactNumber: contactNumber || '',
      address:       address || '',
      municipality: 'Santa Cruz',
      barangay:     'Tawiran',
      isVerified:   true,
      isActive:     true,
    })

    await AuditLog.create({
      user:    req.user._id,
      action:  'CREATE_SK_ACCOUNT',
      details: `Admin created SK account: ${email} as ${role}`,
    })

    res.status(201).json({
      message: `${role.replace('sk_','SK ')} account created successfully.`,
      user: {
        _id:      user._id,
        firstName:user.firstName,
        lastName: user.lastName,
        email:    user.email,
        role:     user.role,
        position: user.position,
      }
    })
  } catch (error) {
    serverError(res, error)
  }
}

// POST /api/admin/bulk-create-sk
// Admin creates many SK official accounts from an uploaded roster (parsed on the client).
// Body: { officers: [{ firstName, lastName, email, role, password?, position?, contactNumber?, address? }] }
const bulkCreateSK = async (req, res) => {
  try {
    const { officers } = req.body
    if (!Array.isArray(officers) || officers.length === 0) {
      return res.status(400).json({ message: 'No officers to create.' })
    }

    // which single-only roles are already taken (in the DB)
    const takenSingles = {}
    for (const r of SINGLE_ROLES) {
      takenSingles[r] = !!(await User.findOne({ role: r }))
    }

    const created = []
    const skipped = []
    const seenEmails = new Set()

    for (let i = 0; i < officers.length; i++) {
      const o = officers[i] || {}
      const firstName = String(o.firstName || '').trim()
      const lastName  = String(o.lastName || '').trim()
      const email     = String(o.email || '').trim().toLowerCase()
      const role      = o.role
      const typed     = (o.password && String(o.password).length >= 6) ? String(o.password) : ''
      const password  = typed || tempPassword()
      const label     = email || `${firstName} ${lastName}`.trim() || `Row ${i + 1}`

      if (!firstName || !lastName || !email || !role) { skipped.push({ row: i + 1, label, reason: 'Missing name, email, or role.' }); continue }
      if (!SK_ROLES.includes(role)) { skipped.push({ row: i + 1, label, reason: 'Invalid role.' }); continue }
      if (!/^\S+@\S+\.\S+$/.test(email)) { skipped.push({ row: i + 1, label, reason: 'Invalid email address.' }); continue }
      if (seenEmails.has(email)) { skipped.push({ row: i + 1, label, reason: 'Duplicate email in the file.' }); continue }
      if (SINGLE_ROLES.includes(role) && takenSingles[role]) {
        skipped.push({ row: i + 1, label, reason: `An ${role.replace('sk_', 'SK ')} already exists — only one allowed.` }); continue
      }

      const exists = await User.findOne({ email })
      if (exists) { skipped.push({ row: i + 1, label, reason: 'Email already registered.' }); continue }

      try {
        const user = await User.create({
          firstName, lastName, email, password, role,
          position: o.position || '', contactNumber: o.contactNumber || '', address: o.address || '',
          municipality: 'Santa Cruz', barangay: 'Tawiran', isVerified: true, isActive: true,
        })
        seenEmails.add(email)
        if (SINGLE_ROLES.includes(role)) takenSingles[role] = true
        created.push({ _id: user._id, firstName, lastName, email, role, ...(typed ? {} : { tempPassword: password }) })
      } catch (e) {
        skipped.push({ row: i + 1, label, reason: e.message || 'Could not create account.' })
      }
    }

    await AuditLog.create({
      user: req.user._id,
      action: 'BULK_CREATE_SK',
      details: `Admin bulk-created ${created.length} SK account(s); ${skipped.length} skipped.`,
    }).catch(() => {})

    res.status(201).json({ created, skipped, summary: { created: created.length, skipped: skipped.length } })
  } catch (error) {
    serverError(res, error)
  }
}

// PUT /api/admin/users/:id
// Update any user info
const updateUser = async (req, res) => {
  try {
    // Personal details only — role, points, verification, email and password have their own flows
    const fields = ['firstName', 'lastName', 'contactNumber', 'address', 'purok', 'position', 'sex', 'civilStatus', 'birthDate', 'isPWD']
    const updates = Object.fromEntries(fields.filter((f) => req.body[f] !== undefined).map((f) => [f, req.body[f]]))
    const user = await User.findByIdAndUpdate(req.params.id, updates, { new:true, runValidators:true }).select('-password')
    if (!user) return res.status(404).json({ message: 'User not found.' })

    await AuditLog.create({
      user:    req.user._id,
      action:  'UPDATE_USER',
      details: `Admin updated user: ${user.email}`,
    })

    res.json({ message: 'User updated.', user })
  } catch (error) {
    serverError(res, error)
  }
}

// PUT /api/admin/users/:id/toggle
// Activate or deactivate account
const toggleActive = async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
    if (!user) return res.status(404).json({ message: 'User not found.' })

    user.isActive = !user.isActive
    await user.save()

    await AuditLog.create({
      user:    req.user._id,
      action:  'TOGGLE_USER',
      details: `Admin ${user.isActive ? 'activated' : 'deactivated'} account: ${user.email}`,
    })

    res.json({ message: `Account ${user.isActive ? 'activated' : 'deactivated'}.`, user })
  } catch (error) {
    serverError(res, error)
  }
}

// PUT /api/admin/users/:id/reset-password
// Admin resets a user's password
const resetPassword = async (req, res) => {
  try {
    const { newPassword } = req.body
    if (!newPassword) return res.status(400).json({ message: 'New password is required.' })

    const user = await User.findById(req.params.id).select('+password')
    if (!user) return res.status(404).json({ message: 'User not found.' })

    user.password = newPassword
    await user.save()

    await AuditLog.create({
      user:    req.user._id,
      action:  'RESET_PASSWORD',
      details: `Admin reset password for: ${user.email}`,
    })

    res.json({ message: 'Password reset successfully.' })
  } catch (error) {
    serverError(res, error)
  }
}

// DELETE /api/admin/users/:id
// Moves the account to the Archive: it can't sign in and drops out of every list, but its
// points, attendance and records stay, so a restore brings it back whole. Permanent deletion
// (with the clean-up of points, RSVPs and notifications) happens only from the Archive.
const deleteUser = async (req, res) => {
  try {
    if (String(req.params.id) === String(req.user._id)) return res.status(400).json({ message: 'You can’t remove your own account here.' })
    const user = await User.findOne({ _id: req.params.id, archivedAt: null })
    if (!user) return res.status(404).json({ message: 'User not found.' })
    user.archivedWasActive = user.isActive
    user.isActive = false
    user.archivedAt = new Date()
    user.archivedBy = req.user._id
    user.archiveReason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : ''
    await user.save({ validateBeforeSave: false })

    await AuditLog.create({
      user:    req.user._id,
      action:  'ARCHIVE_USER',
      details: `Moved account to the Archive: ${user.firstName} ${user.lastName} (${user.role})`,
    })

    res.json({ message: 'Account moved to the Archive. You can restore it from there.' })
  } catch (error) {
    serverError(res, error)
  }
}

// GET /api/admin/stats
const getStats = async (req, res) => {
  try {
    const [total, active, kabataan, skOfficials, male, female, pwd, verified, sexUndisclosed] = await Promise.all([
      User.countDocuments({ archivedAt: null }),
      User.countDocuments({ archivedAt: null, isActive:true }),
      User.countDocuments({ archivedAt: null, role:'kabataan' }),
      User.countDocuments({ archivedAt: null, role:{ $in: ['sk_chairperson','sk_secretary','sk_treasurer','sk_kagawad'] } }),
      User.countDocuments({ archivedAt: null, role:'kabataan', sex:'Male' }),
      User.countDocuments({ archivedAt: null, role:'kabataan', sex:'Female' }),
      User.countDocuments({ archivedAt: null, role:'kabataan', isPWD:true }),
      User.countDocuments({ archivedAt: null, role:'kabataan', idVerified:true }),
      User.countDocuments({ archivedAt: null, role:'kabataan', sex:{ $nin: ['Male', 'Female'] } }),
    ])
    // Youth age groups used by the SK (Child Youth 15–17, Core Youth 18–24, Young Adult 25–30) and
    // members per purok, for the Head Console's charts
    const kab = await User.find({ role:'kabataan', archivedAt: null }).select('birthDate purok').lean()
    const now = new Date()
    const ageOf = (d) => { if (!d) return null; const b = new Date(d); let a = now.getFullYear() - b.getFullYear(); if (now < new Date(now.getFullYear(), b.getMonth(), b.getDate())) a -= 1; return a }
    const ageGroups = { child: 0, core: 0, young: 0, unknown: 0 }
    const purokMap = {}
    kab.forEach((u) => {
      const a = ageOf(u.birthDate)
      if (a == null) ageGroups.unknown += 1
      else if (a <= 17) ageGroups.child += 1
      else if (a <= 24) ageGroups.core += 1
      else ageGroups.young += 1
      const p = (u.purok || '').trim() || 'Not stated'
      purokMap[p] = (purokMap[p] || 0) + 1
    })
    const byPurok = Object.entries(purokMap).map(([purok, count]) => ({ purok, count })).sort((a, b) => b.count - a.count)
    res.json({ stats: {
      totalUsers:total, activeUsers:active, kabataanCount:kabataan, skOfficialCount:skOfficials,
      maleCount:male, femaleCount:female, sexUndisclosedCount:sexUndisclosed, pwdCount:pwd, verifiedCount:verified,
      ageGroups, byPurok,
    } })
  } catch (error) {
    serverError(res, error)
  }
}

// GET /api/admin/logs
const getAuditLogs = async (req, res) => {
  try {
    const logs = await AuditLog.find()
      .populate('user','firstName lastName email role')
      .sort({ createdAt:-1 })
      .limit(200)
    res.json({ logs })
  } catch (error) {
    serverError(res, error)
  }
}

// PUT /api/admin/users/:id/verify  — head confirms a kabataan is a real Tawiran resident
const verifyResidency = async (req, res) => {
  try {
    const verified = !!req.body.verified
    const before = await User.findById(req.params.id).select('idVerified')
    if (!before) return res.status(404).json({ message: 'User not found.' })
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { idVerified: verified, idVerifiedBy: req.user._id, idVerifiedAt: new Date() },
      { new: true }
    ).select('-password')
    if (!user) return res.status(404).json({ message: 'User not found.' })
    const changed = user.role === 'kabataan' && !!before.idVerified !== verified
    // Points they earned while unverified (held at check-in) now go to their balance
    const released = changed && verified ? await releaseHeldPoints(user._id) : { count: 0, total: 0 }
    // Tell the member (bell + email) only when the status actually changed,
    // so a repeated click doesn't send duplicates. Not awaited: email can be slow.
    if (changed) notifyResidencyChange(user, verified, released.total)
    await AuditLog.create({
      user: req.user._id, action: verified ? 'VERIFY_RESIDENCY' : 'UNVERIFY_RESIDENCY',
      details: `${req.user.firstName} ${req.user.lastName} ${verified?'verified':'un-verified'} residency of ${user.firstName} ${user.lastName}${released.total ? ` — released ${released.total} held pts from ${released.count} check-in(s)` : ''}`,
    }).catch(()=>{})
    res.json({
      message: verified ? (released.total ? `Resident verified. ${released.total} held points were added to their account.` : 'Resident verified.') : 'Verification removed.',
      user, releasedPoints: released.total,
    })
  } catch (error) { serverError(res, error) }
}

// @GET /api/admin/users/:id/id-document
// Streams a member's private residency document for review. Every view is
// audit-logged because the file is sensitive personal data.
const getIdDocument = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('+idDocument')
    if (!user) return res.status(404).json({ message: 'User not found.' })

    AuditLog.create({
      user: req.user._id, ipAddress: req.ip, action: 'VIEW_ID_DOCUMENT',
      details: `${req.user.firstName} ${req.user.lastName} viewed the residency document of ${user.firstName} ${user.lastName}`,
    }).catch(() => {})

    await streamIdDocument(res, user)
  } catch (error) { serverError(res, error) }
}

module.exports = {
  getUsers, getUser, createSKAccount, bulkCreateSK, updateUser,
  toggleActive, resetPassword, deleteUser,
  getStats, getAuditLogs, verifyResidency, getIdDocument,
}