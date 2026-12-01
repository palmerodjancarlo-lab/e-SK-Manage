// controllers/adminController.js
// Admin manages all user accounts
// Admin creates SK official accounts — they cannot self-register

// The technical administrator keeps the system from being locked out when the SK changes, so the
// SK cannot switch it off, reset its password or archive it; only another technical administrator can.
const { clean, readSuffix } = require('../utils/personName')
const { readContact, CONTACT_MESSAGE } = require('../utils/contact')
const protectSysadmin = (target, actor) => (target?.role === 'system_admin' && actor?.role !== 'system_admin'
  ? 'This is the technical administrator account. Only a technical administrator can change it.' : null)

const User     = require('../models/User')
const { kkStatus, ageFrom } = require('../config/pointsPolicy')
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
const { MIN_PASSWORD } = require('../config/barangay')
const tempPassword = () => `sk-${require('crypto').randomBytes(8).toString('hex')}`

// GET /api/admin/users
// What the technical administrator sees of an account (Phase 2): who it is and whether it works
const ACCOUNT_FIELDS = 'firstName lastName middleName suffix email role position isActive isVerified idVerified termStart termEnd createdAt updatedAt createdBy updatedBy birthDate'
// KK membership status (active, pending, inactive, former, official). The birth date is used for the
// status only; the technical administrator gets the age, not the date.
const withStatus = (viewer) => (u) => {
  // lean() drops the model's virtuals: add back `id` and `age` so the response keeps its shape
  const out = { ...u, id: String(u._id), age: ageFrom(u.birthDate) ?? null, kkStatus: kkStatus(u) }
  if (viewer?.role === 'system_admin') delete out.birthDate
  return out
}

const getUsers = async (req, res) => {
  try {
    const { role } = req.query
    // archived accounts live in the Archive, not the registry
    const filter = role ? { role, archivedAt: null } : { archivedAt: null }
    // The technical administrator manages accounts only: no personal details or residency documents
    const fields = req.user?.role === 'system_admin' ? ACCOUNT_FIELDS : '-password'
    const users = await User.find(filter).sort({ createdAt:-1 }).select(fields).populate('createdBy updatedBy', 'firstName lastName').lean()
    res.json({ users: users.map(withStatus(req.user)) })
  } catch (error) {
    serverError(res, error)
  }
}

// GET /api/admin/users/:id
const getUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select(req.user?.role === 'system_admin' ? ACCOUNT_FIELDS : '-password').lean()
    if (!user) return res.status(404).json({ message: 'User not found.' })
    res.json({ user: withStatus(req.user)(user) })
  } catch (error) {
    serverError(res, error)
  }
}

// POST /api/admin/create-sk
// Admin creates SK official accounts
const createSKAccount = async (req, res) => {
  try {
    const { firstName, lastName, password, role, position, contactNumber, address } = req.body
    const middleName = clean(req.body.middleName)
    const suffix = readSuffix(req.body.suffix)
    if (suffix === null) return res.status(400).json({ message: 'Choose the suffix from the list (Jr., Sr., II, III, IV or V), or leave it blank.' })
    if (readContact(contactNumber) === null) return res.status(400).json({ message: CONTACT_MESSAGE })
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''

    if (!firstName || !lastName || !email || !password || !role) {
      return res.status(400).json({ message: 'All fields are required.' })
    }
    if (String(password).length < MIN_PASSWORD) {
      return res.status(400).json({ message: `The password must be at least ${MIN_PASSWORD} characters.` })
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
      firstName, lastName, middleName, suffix, email, password,
      role, position: position || '',
      contactNumber: readContact(contactNumber) || '',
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
        middleName:user.middleName,
        lastName: user.lastName,
        suffix:   user.suffix,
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
      const typed     = (o.password && String(o.password).length >= MIN_PASSWORD) ? String(o.password) : ''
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
          firstName, lastName, middleName: clean(o.middleName), suffix: readSuffix(o.suffix) || '', email, password, role,
          position: o.position || '', contactNumber: readContact(o.contactNumber) || '', address: o.address || '',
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
    if (req.body.suffix !== undefined && readSuffix(req.body.suffix) === null) return res.status(400).json({ message: 'Choose the suffix from the list (Jr., Sr., II, III, IV or V), or leave it blank.' })
    if (req.body.suffix !== undefined) req.body.suffix = readSuffix(req.body.suffix)
    for (const k of ['firstName', 'lastName', 'middleName', 'position', 'address']) if (req.body[k] !== undefined) req.body[k] = clean(req.body[k], k === 'address' ? 200 : 60)
    if ((req.body.firstName !== undefined && !req.body.firstName) || (req.body.lastName !== undefined && !req.body.lastName)) return res.status(400).json({ message: 'Enter the first and last name.' })
    if (req.body.contactNumber !== undefined) {
      const c = readContact(req.body.contactNumber)
      if (c === null) return res.status(400).json({ message: CONTACT_MESSAGE })
      req.body.contactNumber = c
    }
    if (req.body.purok !== undefined && req.body.purok !== '' && !require('../utils/lists').has('sitios', req.body.purok)) return res.status(400).json({ message: 'Choose the sitio from the list.' })
    const fields = ['firstName', 'lastName', 'middleName', 'suffix', 'contactNumber', 'address', 'purok', 'position', 'sex', 'civilStatus', 'birthDate', 'isPWD']
    const updates = Object.fromEntries(fields.filter((f) => req.body[f] !== undefined).map((f) => [f, req.body[f]]))
    const before = await User.findById(req.params.id).select('role firstName middleName lastName suffix contactNumber address purok position email').lean()
    if (!before) return res.status(404).json({ message: 'User not found.' })
    const lockedTarget = protectSysadmin(before, req.user)
    if (lockedTarget) return res.status(403).json({ message: lockedTarget })
    // one account per person: the new name can't be someone else's
    const nf = updates.firstName ?? before.firstName, nl = updates.lastName ?? before.lastName
    if (nf !== before.firstName || nl !== before.lastName) {
      const esc = (x) => new RegExp(`^${String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
      if (await User.exists({ firstName: esc(nf), lastName: esc(nl), _id: { $ne: before._id } })) return res.status(400).json({ message: 'Another account already has this name.' })
    }
    const user = await User.findByIdAndUpdate(req.params.id, updates, { new:true, runValidators:true }).select('-password')
    if (!user) return res.status(404).json({ message: 'User not found.' })

    // what changed, old → new (kept in the Audit Logs)
    const changed = Object.keys(updates).filter((k) => String(before[k] ?? '') !== String(user[k] ?? ''))
      .map((k) => `${k}: "${before[k] ?? ''}" → "${user[k] ?? ''}"`).join('; ')
    await AuditLog.create({
      user:    req.user._id,
      action:  'UPDATE_USER',
      details: `${req.user.firstName} ${req.user.lastName} corrected the details of ${user.firstName} ${user.lastName} (${user.email})${changed ? `: ${changed}` : ''}`.slice(0, 1000),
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
    const locked = protectSysadmin(user, req.user)
    if (locked) return res.status(403).json({ message: locked })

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
    const newPassword = typeof req.body.newPassword === 'string' ? req.body.newPassword : ''
    if (newPassword.length < MIN_PASSWORD) return res.status(400).json({ message: `The new password must be at least ${MIN_PASSWORD} characters.` })

    const user = await User.findById(req.params.id).select('+password')
    if (!user) return res.status(404).json({ message: 'User not found.' })
    const locked = protectSysadmin(user, req.user)
    if (locked) return res.status(403).json({ message: locked })
    // SK officials keep their passwords to themselves (the ISO evaluators): they change it in
    // their own Settings, or use "Forgot password" with their email.
    if (user.role !== 'kabataan') {
      return res.status(403).json({ message: 'The Chairperson can’t change an SK official’s password. They can change it in Settings, or use “Forgot password” on the sign-in page.' })
    }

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
    const locked = protectSysadmin(user, req.user)
    if (locked) return res.status(403).json({ message: locked })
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
    if (changed) await notifyResidencyChange(user, verified, released.total)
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

    await AuditLog.create({
      user: req.user._id, ipAddress: req.ip, action: 'VIEW_ID_DOCUMENT',
      details: `${req.user.firstName} ${req.user.lastName} viewed the residency document of ${user.firstName} ${user.lastName}`,
    }).catch(() => {})

    await streamIdDocument(res, user)
  } catch (error) { serverError(res, error) }
}

// PUT /api/admin/users/:id/appoint { role, position?, termStart?, termEnd? }
// A KK member elected or appointed to the SK keeps their account and becomes an SK official
// (the ISO evaluators: "status of kabataan to SK"). Only one Chairperson, Secretary and Treasurer.
const appointOfficial = async (req, res) => {
  try {
    const role = typeof req.body.role === 'string' ? req.body.role : ''
    if (!['sk_secretary', 'sk_treasurer', 'sk_kagawad'].includes(role)) {
      return res.status(400).json({ message: 'Choose SK Secretary, SK Treasurer or SK Member. A new Chairperson takes over through a new council term.' })
    }
    const user = await User.findById(req.params.id)
    if (!user) return res.status(404).json({ message: 'User not found.' })
    if (user.role !== 'kabataan') return res.status(400).json({ message: 'This account is already an SK official.' })
    if (!user.idVerified) return res.status(400).json({ message: 'Verify this member’s residency first.' })
    if (SINGLE_ROLES.includes(role) && await User.exists({ role, isActive: true })) {
      return res.status(400).json({ message: `There is already an active ${role.replace('sk_', 'SK ').replace('secretary', 'Secretary').replace('treasurer', 'Treasurer')}. Only one is allowed.` })
    }
    const year = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 1990 && n <= 2100 ? n : null }
    user.role = role
    if (typeof req.body.position === 'string') user.position = req.body.position.trim().slice(0, 80)
    if (year(req.body.termStart)) user.termStart = year(req.body.termStart)
    if (year(req.body.termEnd)) user.termEnd = year(req.body.termEnd)
    await user.save()
    await AuditLog.create({ user: req.user._id, action: 'APPOINT_OFFICIAL', details: `${req.user.firstName} ${req.user.lastName} appointed ${user.firstName} ${user.lastName} (KK member) as ${role.replace('sk_', 'SK ')}` })
    res.json({ message: `${user.firstName} ${user.lastName} is now an SK official. They will see the SK Console the next time they sign in.`, user: { _id: user._id, role: user.role } })
  } catch (error) {
    serverError(res, error)
  }
}

// PUT /api/admin/users/:id/make-kabataan — an SK Secretary, Treasurer or Member who is no longer an
// officer (term ended, resigned, replaced) becomes a KK member again. Their records stay as they are.
const makeKabataan = async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
    if (!user) return res.status(404).json({ message: 'User not found.' })
    if (String(user._id) === String(req.user._id)) return res.status(400).json({ message: 'You can’t change your own position.' })
    if (!['sk_secretary', 'sk_treasurer', 'sk_kagawad'].includes(user.role)) {
      return res.status(400).json({ message: user.role === 'kabataan' ? 'This account is already a KK member.' : 'The SK Chairperson changes through a new council term.' })
    }
    const before = user.role
    user.role = 'kabataan'
    user.position = ''
    if (!user.termEnd) user.termEnd = new Date().getFullYear()
    await user.save()
    await AuditLog.create({ user: req.user._id, action: 'END_OFFICIAL', details: `${req.user.firstName} ${req.user.lastName} changed ${user.firstName} ${user.lastName} from ${before.replace('sk_', 'SK ')} to KK member` })
    res.json({
      message: `${user.firstName} ${user.lastName} is now a KK member.${user.idVerified ? '' : ' Verify their residency so they can earn points.'} They will see the member portal the next time they sign in.`,
      user: { _id: user._id, role: user.role },
    })
  } catch (error) {
    serverError(res, error)
  }
}

module.exports = {
  appointOfficial, makeKabataan,
  getUsers, getUser, createSKAccount, bulkCreateSK, updateUser,
  toggleActive, resetPassword, deleteUser,
  getStats, getAuditLogs, verifyResidency, getIdDocument,
}