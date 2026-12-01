// controllers/authController.js

const { clean, readSuffix } = require('../utils/personName')
const { readContact, CONTACT_MESSAGE } = require('../utils/contact')
const User     = require('../models/User')
const serverError = require('../utils/serverError')
const AuditLog = require('../models/AuditLog')
const jwt      = require('jsonwebtoken')
const crypto   = require('crypto')
const { sendVerificationEmail, sendResetEmail, sendEmailChangeCode, sendEmailChangedNotice, CODE_MINUTES } = require('../utils/sendEmail')
const { streamIdDocument } = require('../utils/idDocuments')
const cleanupUser = require('../utils/cleanupUser')
const { SITIOS, SEXES, MIN_PASSWORD, sameName } = require('../config/barangay')

// Generate a 6-digit code from a cryptographically secure source
const genCode = () => String(crypto.randomInt(100000, 1000000))

const CODE_TTL = (Number(CODE_MINUTES) || 15) * 60 * 1000
const RESEND_GAP_SECONDS = 30

// Keep the current code while it still has a few minutes left, so every email sent
// (first one, resends, a slow one arriving late) carries the SAME code and any works.
// Returns { code, fresh } — fresh means the attempt counter should restart.
const keepOrNewCode = (current, expires) => (
  current && expires && new Date(expires).getTime() - Date.now() > 3 * 60 * 1000
    ? { code: current, fresh: false }
    : { code: genCode(), fresh: true }
)

// Email the code BEFORE answering. The API runs on Vercel, which may pause the function as soon
// as it answers, so an email sent "after" the answer could wait until someone else uses the site
// (members saw codes arrive very late). Gmail normally accepts it in 1–4 seconds; the code is
// saved first, so if sending fails the person can still press "Resend code".
const sendNow = async (label, sending) => {
  try {
    await sending()
    return true
  } catch (err) {
    console.error(`[email] ${label} failed:`, err.message)
    return false
  }
}

// A code is thrown away after this many wrong guesses, so it cannot be brute-forced
const OTP_MAX_ATTEMPTS = 5

// Request bodies are untrusted JSON: anything that is not a plain string (e.g. a
// {"$ne": null} query operator) is treated as empty before it reaches a query.
const str = (v) => (typeof v === 'string' ? v.trim() : '')
const normEmail = (v) => str(v).toLowerCase()
const EMAIL_RE = /^\S+@\S+\.\S+$/

const generateToken = (id) =>
  jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '7d' })

// Count one guess against a code BEFORE comparing it. The increment is a single
// atomic update, so parallel requests each consume an attempt and cannot race
// past the limit. Once the limit is exceeded the code itself is discarded.
const countGuess = async (userId, counterField, codeFields) => {
  const counted = await User.findByIdAndUpdate(
    userId, { $inc: { [counterField]: 1 } }, { new: true }
  ).select(`+${counterField}`)
  const attempts = counted?.[counterField] ?? Infinity
  if (attempts > OTP_MAX_ATTEMPTS) {
    const unset = Object.fromEntries(codeFields.map((f) => [f, 1]))
    await User.findByIdAndUpdate(userId, { $unset: unset, $set: { [counterField]: 0 } })
    return { locked: true, left: 0 }
  }
  return { locked: false, left: OTP_MAX_ATTEMPTS - attempts }
}

const wrongCodeMessage = (left) => (left > 0
  ? `Incorrect code. ${left} attempt${left === 1 ? '' : 's'} left.`
  : 'Incorrect code. Please request a new code.')

// @POST /api/auth/register
// ONLY kabataan can self-register
// SK officials get accounts created by Admin
const register = async (req, res) => {
  try {
    const { firstName, lastName, contactNumber, address, purok,
            sex, isPWD, birthDate, civilStatus } = req.body
    // optional parts of the name (compound name)
    const middleName = clean(req.body.middleName)
    const suffix = readSuffix(req.body.suffix)
    if (suffix === null) return res.status(400).json({ message: 'Choose the suffix from the list (Jr., Sr., II, III, IV or V), or leave it blank.' })
    if (readContact(contactNumber) === null) return res.status(400).json({ message: CONTACT_MESSAGE })
    const email    = normEmail(req.body.email)
    const password = typeof req.body.password === 'string' ? req.body.password : ''

    if (!firstName || !lastName || !email || !password) {
      return res.status(400).json({ message: 'Please fill all required fields.' })
    }
    if (!purok || !require('../utils/lists').choosable('sitios', purok)) {
      return res.status(400).json({ message: 'Choose your sitio in Barangay Tawiran.' })
    }
    if (!address) {
      return res.status(400).json({ message: 'Enter your house number or a landmark near your house.' })
    }
    if (!SEXES.includes(sex) || !birthDate) {
      return res.status(400).json({ message: 'Please choose Male or Female and enter your birthdate.' })
    }
    if (password.length < MIN_PASSWORD) {
      return res.status(400).json({ message: `Use a password of at least ${MIN_PASSWORD} characters.` })
    }
    // SK age range 15–30
    const _age = Math.floor((Date.now() - new Date(birthDate).getTime()) / (365.25*24*60*60*1000))
    if (isNaN(_age) || _age < 15 || _age > 30) {
      return res.status(400).json({ message: 'SK membership is for ages 15 to 30. Please check your birthdate.' })
    }

    const details = {
      firstName, lastName, middleName, suffix, password,
      contactNumber: readContact(contactNumber) || '', address: address || '', purok: purok || '',
      sex: sex || '', isPWD: !!isPWD, birthDate: birthDate || null, civilStatus: civilStatus || '',
    }

    const existing = await User.findOne({ email }).select('+verificationCode +verificationExpires')
    if (existing && (existing.isVerified || existing.role !== 'kabataan')) {
      return res.status(400).json({ message: 'Email is already registered.' })
    }
    // One account per person: the same full name can't register again (with another email).
    // An unfinished sign-up with this same email is not a duplicate — it is finished below.
    const twin = await User.findOne({
      firstName: sameName(firstName), lastName: sameName(lastName),
      ...(existing ? { _id: { $ne: existing._id } } : {}),
    }).select('_id')
    if (twin) {
      return res.status(400).json({ message: 'An account with this name already exists. If it is yours, sign in or use "Forgot password". If you are a different person with the same name, ask the SK office to help you register.' })
    }

    let user
    if (existing) {
      // A registration that was never finished (the code was never entered, often because the
      // email was slow). Update it with the new details and send the code again instead of refusing.
      const { code, fresh } = keepOrNewCode(existing.verificationCode, existing.verificationExpires)
      Object.assign(existing, details, {
        verificationCode: code, verificationExpires: new Date(Date.now() + CODE_TTL), verificationSentAt: new Date(),
      })
      if (fresh) existing.verificationAttempts = 0
      user = await existing.save()
    } else {
      // Always kabataan, created UNVERIFIED until they enter the emailed code
      user = await User.create({
        ...details,
        email,
        role:         'kabataan',
        municipality: 'Santa Cruz',
        barangay:     'Tawiran',
        isVerified:          false,
        isActive:            true,
        verificationCode:    genCode(),
        verificationExpires: new Date(Date.now() + CODE_TTL),
        verificationSentAt:  new Date(),
        verificationAttempts: 0,
      })
    }

    const sent = await sendNow('verification code', () => sendVerificationEmail(user.email, user.firstName, user.verificationCode))

    await AuditLog.create({
      user:    user._id,
      action:  'REGISTER',
      details: `New kabataan registered (pending verification): ${email}`,
    }).catch(() => {})

    res.status(201).json({
      message: sent
        ? 'Verification code sent. Check your email, including the Spam folder.'
        : 'Your details are saved, but the email could not be sent just now. Press “Resend code” in a minute.',
      email:   user.email,
      needsVerification: true,
      emailSent: sent,
    })
  } catch (error) {
    serverError(res, error)
  }
}

// @POST /api/auth/login
const login = async (req, res) => {
  try {
    const email    = normEmail(req.body.email)
    const password = typeof req.body.password === 'string' ? req.body.password : ''
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' })
    }

    const user = await User.findOne({ email }).select('+password')
    if (!user) return res.status(401).json({ message: 'Invalid email or password.' })

    const isMatch = await user.matchPassword(password)
    if (!isMatch) return res.status(401).json({ message: 'Invalid email or password.' })

    if (!user.isActive) {
      return res.status(401).json({ message: user.archivedAt ? 'This account was removed by the SK Chairperson. Ask the SK office if you think this is a mistake.' : 'Your account has been deactivated. Contact the SK Chairperson.' })
    }

    // Block unverified kabataan — they must verify their email first
    if (!user.isVerified) {
      return res.status(403).json({
        message: 'Please verify your email first. Check your inbox for the code.',
        needsVerification: true,
        email: user.email,
      })
    }

    // Awaited: on Vercel a write started after the answer may never finish (a few ms)
    await AuditLog.create({
      user:    user._id,
      action:  'LOGIN',
      details: `${user.email} logged in as ${user.role}`,
    }).catch(() => {})

    res.json({
      token: generateToken(user._id),
      user: {
        _id:          user._id,
        firstName:    user.firstName,
        lastName:     user.lastName,
        email:        user.email,
        role:         user.role,
        position:     user.position,
        municipality: user.municipality,
        barangay:     user.barangay,
        points:       user.points,
        isActive:     user.isActive,
        photo:        user.photo,
      }
    })
  } catch (error) {
    serverError(res, error)
  }
}

// @GET /api/auth/profile
const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-password')
    res.json({ user })
  } catch (error) {
    serverError(res, error)
  }
}

// @PUT /api/auth/profile
const updateProfile = async (req, res) => {
  try {
    const { firstName, lastName, contactNumber, address, purok, photo,
            sex, isPWD, birthDate, civilStatus } = req.body

    // A new email address must be confirmed with a code first (POST /auth/change-email)
    const email = normEmail(req.body.email)
    if (email && email !== req.user.email) {
      return res.status(400).json({ message: 'To change your email, use "Change email" — we will send a code to the new address.' })
    }

    // Names: a KK member may correct their own name until the SK Chairperson verifies their residency
    // ID (the ID is what confirms the name). After that, and for officials, the Chairperson corrects
    // it in the Member Registry. One account per name still holds; every change is logged.
    const locked = req.user.role !== 'kabataan' || !!req.user.idVerified
    const nameChanged = (v, cur) => v !== undefined && String(v).trim() !== String(cur || '').trim()
    const middleIn = req.body.middleName !== undefined ? clean(req.body.middleName) : undefined
    const suffixIn = req.body.suffix !== undefined ? readSuffix(req.body.suffix) : undefined
    if (suffixIn === null) return res.status(400).json({ message: 'Choose the suffix from the list (Jr., Sr., II, III, IV or V), or leave it blank.' })
    const renaming = nameChanged(firstName, req.user.firstName) || nameChanged(lastName, req.user.lastName)
      || nameChanged(middleIn, req.user.middleName) || nameChanged(suffixIn, req.user.suffix)
    if (renaming && locked) {
      return res.status(400).json({ message: req.user.idVerified
        ? 'Your name was verified with your ID, so it can’t be changed here. Ask the SK Chairperson to correct it in the Member Registry.'
        : 'Your name can’t be changed here. Ask the SK Chairperson to correct it in the Member Registry.' })
    }
    const newFirst = renaming ? String(firstName ?? req.user.firstName).trim().replace(/\s+/g, ' ') : null
    const newLast = renaming ? String(lastName ?? req.user.lastName).trim().replace(/\s+/g, ' ') : null
    if (renaming) {
      if (!newFirst || !newLast) return res.status(400).json({ message: 'Enter your first and last name.' })
      if (newFirst.length > 60 || newLast.length > 60) return res.status(400).json({ message: 'Your name is too long.' })
      const twin = await User.findOne({ firstName: sameName(newFirst), lastName: sameName(newLast), _id: { $ne: req.user._id } }).select('_id')
      if (twin) return res.status(400).json({ message: 'An account with this name already exists. If you are a different person with the same name, ask the SK office for help.' })
    }
    const contactIn = readContact(contactNumber)
    if (contactIn === null) return res.status(400).json({ message: CONTACT_MESSAGE })
    if (purok !== undefined && purok !== '' && purok !== req.user.purok && !require('../utils/lists').choosable('sitios', purok)) {
      return res.status(400).json({ message: 'Choose your sitio from the list.' })
    }
    if (sex !== undefined && sex !== '' && sex !== req.user.sex && !SEXES.includes(sex)) {
      return res.status(400).json({ message: 'Choose Male or Female.' })
    }

    const updates = renaming ? { firstName: newFirst, lastName: newLast, contactNumber: contactIn, address, purok } : { contactNumber: contactIn, address, purok }
    if (renaming && middleIn !== undefined) updates.middleName = middleIn
    if (renaming && suffixIn !== undefined) updates.suffix = suffixIn
    if (sex !== undefined) updates.sex = sex
    if (isPWD !== undefined) updates.isPWD = !!isPWD
    if (birthDate) updates.birthDate = birthDate
    if (civilStatus !== undefined) updates.civilStatus = civilStatus
    if (photo !== undefined) updates.photo = photo
    if (req.body.showContact !== undefined) updates.showContact = !!req.body.showContact

    const user = await User.findByIdAndUpdate(
      req.user._id,
      updates,
      { new: true, runValidators: true }
    ).select('-password')

    if (renaming) {
      await AuditLog.create({ user: req.user._id, action: 'CHANGE_OWN_NAME', details: `${req.user.firstName} ${req.user.lastName} corrected their name to ${newFirst} ${newLast} (before ID verification)` }).catch(() => {})
    }
    res.json({ user, message: 'Profile updated successfully.' })
  } catch (error) {
    serverError(res, error)
  }
}

// @PUT /api/auth/change-password
const changePassword = async (req, res) => {
  try {
    const currentPassword = typeof req.body.currentPassword === 'string' ? req.body.currentPassword : ''
    const newPassword     = typeof req.body.newPassword === 'string' ? req.body.newPassword : ''
    if (!currentPassword || newPassword.length < MIN_PASSWORD) {
      return res.status(400).json({ message: `Enter your current password and a new password of at least ${MIN_PASSWORD} characters.` })
    }
    const user = await User.findById(req.user._id).select('+password')
    const isMatch = await user.matchPassword(currentPassword)
    if (!isMatch) return res.status(400).json({ message: 'Current password is incorrect.' })
    user.password = newPassword
    await user.save()

    await AuditLog.create({
      user:    req.user._id,
      action:  'CHANGE_PASSWORD',
      details: `${user.email} changed their password`,
    }).catch(() => {})

    // Every other device is signed out; this one gets a fresh session so it stays signed in
    res.json({ message: 'Password changed. Other devices were signed out.', token: generateToken(user._id) })
  } catch (error) {
    serverError(res, error)
  }
}

// @DELETE /api/auth/account
// Only kabataan can self-delete
const deleteAccount = async (req, res) => {
  try {
    const password = typeof req.body.password === 'string' ? req.body.password : ''
    if (!password) return res.status(400).json({ message: 'Password is required to delete account.' })

    const user = await User.findById(req.user._id).select('+password')
    if (!user) return res.status(404).json({ message: 'User not found.' })

    const isMatch = await user.matchPassword(password)
    if (!isMatch) return res.status(401).json({ message: 'Incorrect password.' })

    // SK officials and admin cannot self-delete
    if (user.role !== 'kabataan') {
      return res.status(403).json({ message: 'SK Official accounts cannot be self-deleted. Contact your Admin.' })
    }

    await User.findByIdAndDelete(req.user._id)
    await cleanupUser(req.user._id).catch((e) => console.error('[deleteAccount] cleanup failed:', e.message))

    await AuditLog.create({
      user:    req.user._id,
      action:  'DELETE_ACCOUNT',
      details: `Kabataan deleted their account: ${user.email}`,
    }).catch(() => {})

    res.json({ message: 'Account deleted successfully.' })
  } catch (error) {
    serverError(res, error)
  }
}


// @GET /api/auth/members
// Any authenticated SK official or admin can view the roster
// (SK needs to see officials + kabataan for members page)
const OFFICIAL_ROLES = ['admin', 'sk_chairperson', 'sk_secretary', 'sk_treasurer', 'sk_kagawad']

const getMembers = async (req, res) => {
  try {
    // Kabataan only get the public officials directory (SK Board) — never other
    // members' personal data (address, birthdate, PWD status, etc.).
    if (!OFFICIAL_ROLES.includes(req.user.role)) {
      const officials = await User.find({ role: { $in: OFFICIAL_ROLES }, isActive: true })
        .select('firstName lastName role position photo email contactNumber isActive showContact termStart termEnd')
        .sort({ createdAt: 1 })
        .lean()
      // Contact details only when the official chose to publish them
      const users = officials.map(({ showContact, email, contactNumber, ...o }) =>
        (showContact === false ? o : { ...o, email, contactNumber }))
      return res.json({ users })
    }

    const role = str(req.query.role)
    const filter = role ? { role, archivedAt: null } : { archivedAt: null }
    // NOTE: include the verification/demographic fields the Members page needs
    // (idVerified is what drives the Verified/Pending badge — it was missing before).
    const members = await User.find(filter)
      .select([
        'firstName', 'lastName', 'middleName', 'suffix', 'email', 'role', 'position',
        'points', 'isActive', 'isVerified', 'idVerified', 'idVerifiedAt',
        'isPWD', 'sex', 'birthDate', 'civilStatus',
        'municipality', 'barangay', 'photo', 'address', 'purok',
        'contactNumber', 'createdAt', 'termStart', 'termEnd',
      ].join(' '))
      .sort({ createdAt: -1 })
    res.json({ users: members })
  } catch (error) {
    serverError(res, error)
  }
}

// @POST /api/auth/verify-email
// User submits the 6-digit code they received
const verifyEmail = async (req, res) => {
  try {
    const email = normEmail(req.body.email)
    const code  = str(req.body.code)
    if (!email || !code) return res.status(400).json({ message: 'Email and code are required.' })

    const user = await User.findOne({ email }).select('+verificationCode +verificationExpires')
    if (!user) return res.status(404).json({ message: 'Account not found.' })

    if (user.isVerified) return res.status(400).json({ message: 'This account is already verified. You can sign in.' })

    if (!user.verificationCode || !user.verificationExpires) {
      return res.status(400).json({ message: 'No code on file. Please request a new one.' })
    }
    if (new Date() > user.verificationExpires) {
      return res.status(400).json({ message: 'Code expired. Please request a new one.' })
    }
    const guess = await countGuess(user._id, 'verificationAttempts', ['verificationCode', 'verificationExpires'])
    if (guess.locked) {
      return res.status(429).json({ message: 'Too many incorrect attempts. Please request a new code.', codeExpired: true })
    }
    if (code !== user.verificationCode) {
      return res.status(400).json({ message: wrongCodeMessage(guess.left) })
    }

    // Success — mark verified and clear the code
    user.isVerified = true
    user.verificationCode = undefined
    user.verificationExpires = undefined
    user.verificationAttempts = 0
    await user.save()

    await AuditLog.create({
      user: user._id, action: 'VERIFY_EMAIL',
      details: `${user.email} verified their email`,
    }).catch(() => {})

    // Log them in right away — return a token
    res.json({
      message: 'Email verified! Welcome to e-SK Manage.',
      token: generateToken(user._id),
      user: {
        _id: user._id, firstName: user.firstName, lastName: user.lastName,
        email: user.email, role: user.role, barangay: user.barangay,
        points: user.points, isActive: user.isActive,
      }
    })
  } catch (error) {
    serverError(res, error)
  }
}

// @POST /api/auth/resend-code
// Resend a fresh code if the first didn't arrive or expired
const resendCode = async (req, res) => {
  try {
    const email = normEmail(req.body.email)
    if (!email) return res.status(400).json({ message: 'Email is required.' })

    const user = await User.findOne({ email }).select('+verificationCode +verificationExpires +verificationSentAt')
    if (!user) return res.status(404).json({ message: 'Account not found.' })
    if (user.isVerified) return res.status(400).json({ message: 'This account is already verified.' })

    // One email at a time: tapping Resend repeatedly only floods the inbox
    const waited = user.verificationSentAt ? (Date.now() - new Date(user.verificationSentAt).getTime()) / 1000 : Infinity
    if (waited < RESEND_GAP_SECONDS) {
      const retryAfter = Math.ceil(RESEND_GAP_SECONDS - waited)
      return res.status(429).json({ message: `Please wait ${retryAfter} seconds before asking again.`, retryAfter })
    }

    // Same code as before while it's still valid, so earlier emails keep working too
    const { code, fresh } = keepOrNewCode(user.verificationCode, user.verificationExpires)
    user.verificationCode = code
    user.verificationExpires = new Date(Date.now() + CODE_TTL)
    user.verificationSentAt = new Date()
    if (fresh) user.verificationAttempts = 0
    await user.save()

    const sent = await sendNow('verification code (resend)', () => sendVerificationEmail(user.email, user.firstName, code))
    if (!sent) {
      // nothing went out, so let them try again right away
      await User.updateOne({ _id: user._id }, { $unset: { verificationSentAt: 1 } }).catch(() => {})
      return res.status(503).json({ message: 'The email could not be sent just now. Please try again in a minute.' })
    }

    res.json({
      message: fresh ? 'A new code is on the way. Check your email.' : 'We sent your code again. It is the same code as before.',
      retryAfter: RESEND_GAP_SECONDS, sameCode: !fresh, expiresInMinutes: CODE_MINUTES,
    })
  } catch (error) {
    serverError(res, error)
  }
}

// @POST /api/auth/forgot-password
// User enters email → we send a 6-digit reset code
const forgotPassword = async (req, res) => {
  try {
    const email = normEmail(req.body.email)
    if (!email) return res.status(400).json({ message: 'Email is required.' })

    const user = await User.findOne({ email }).select('+resetCode +resetExpires +resetSentAt')
    // For privacy, respond the same whether or not the account exists
    if (!user) {
      return res.json({ message: 'If that email is registered, a reset code is on the way.' })
    }

    // Quietly skip repeat requests within the resend gap (same answer, no extra email)
    const waited = user.resetSentAt ? (Date.now() - new Date(user.resetSentAt).getTime()) / 1000 : Infinity
    if (waited < RESEND_GAP_SECONDS) {
      return res.json({ message: 'If that email is registered, a reset code is on the way.', retryAfter: Math.ceil(RESEND_GAP_SECONDS - waited) })
    }

    // Same code while it's still valid, so a slow first email still works
    const { code, fresh } = keepOrNewCode(user.resetCode, user.resetExpires)
    user.resetCode = code
    user.resetExpires = new Date(Date.now() + CODE_TTL)
    user.resetSentAt = new Date()
    if (fresh) user.resetAttempts = 0
    await user.save()

    await sendNow('password reset code', () => sendResetEmail(user.email, user.firstName, code))

    await AuditLog.create({
      user: user._id, action: 'FORGOT_PASSWORD',
      details: `${user.email} requested a password reset`,
    }).catch(() => {})

    res.json({ message: 'If that email is registered, a reset code is on the way.' })
  } catch (error) {
    serverError(res, error)
  }
}

// @POST /api/auth/reset-password
// User submits: email + code + newPassword
const resetPassword = async (req, res) => {
  try {
    const email       = normEmail(req.body.email)
    const code        = str(req.body.code)
    const newPassword = typeof req.body.newPassword === 'string' ? req.body.newPassword : ''
    if (!email || !code || !newPassword) {
      return res.status(400).json({ message: 'Email, code, and new password are required.' })
    }
    if (newPassword.length < MIN_PASSWORD) {
      return res.status(400).json({ message: `Password must be at least ${MIN_PASSWORD} characters.` })
    }

    const user = await User.findOne({ email }).select('+resetCode +resetExpires +password')
    if (!user) return res.status(404).json({ message: 'Account not found.' })

    if (!user.resetCode || !user.resetExpires) {
      return res.status(400).json({ message: 'No reset request on file. Please start again.' })
    }
    if (new Date() > user.resetExpires) {
      return res.status(400).json({ message: 'Code expired. Please request a new one.' })
    }
    const guess = await countGuess(user._id, 'resetAttempts', ['resetCode', 'resetExpires'])
    if (guess.locked) {
      return res.status(429).json({ message: 'Too many incorrect attempts. Please request a new code.', codeExpired: true })
    }
    if (code !== user.resetCode) {
      return res.status(400).json({ message: wrongCodeMessage(guess.left) })
    }

    // Set the new password (User model hashes it on save)
    user.password = newPassword
    user.resetCode = undefined
    user.resetExpires = undefined
    user.resetAttempts = 0
    await user.save()

    await AuditLog.create({
      user: user._id, action: 'RESET_PASSWORD',
      details: `${user.email} reset their password`,
    }).catch(() => {})

    res.json({ message: 'Password reset! You can now sign in with your new password.' })
  } catch (error) {
    serverError(res, error)
  }
}

// @POST /api/auth/change-email
// Step 1: confirm identity with the current password, then email a code to the NEW address.
const requestEmailChange = async (req, res) => {
  try {
    const newEmail = normEmail(req.body.newEmail)
    const password = typeof req.body.password === 'string' ? req.body.password : ''
    if (!EMAIL_RE.test(newEmail)) return res.status(400).json({ message: 'Enter a valid email address.' })
    if (!password) return res.status(400).json({ message: 'Enter your current password to continue.' })

    const user = await User.findById(req.user._id).select('+password')
    if (!user) return res.status(404).json({ message: 'User not found.' })
    if (!(await user.matchPassword(password))) return res.status(400).json({ message: 'Current password is incorrect.' })
    if (newEmail === user.email) return res.status(400).json({ message: 'That is already your email address.' })
    if (await User.exists({ email: newEmail })) {
      return res.status(409).json({ message: 'That email is already used by another account.' })
    }

    const code = genCode()
    user.pendingEmail        = newEmail
    user.emailChangeCode     = code
    user.emailChangeExpires  = new Date(Date.now() + 10 * 60 * 1000)
    user.emailChangeAttempts = 0
    await user.save()

    try {
      await sendEmailChangeCode(newEmail, user.firstName, code)
    } catch (mailErr) {
      await User.findByIdAndUpdate(user._id, {
        $set: { pendingEmail: '' }, $unset: { emailChangeCode: 1, emailChangeExpires: 1 },
      })
      return res.status(502).json({ message: 'Could not send the code to that address. Check it and try again.' })
    }

    res.json({ message: `We sent a 6-digit code to ${newEmail}.`, pendingEmail: newEmail })
  } catch (error) {
    serverError(res, error)
  }
}

// @POST /api/auth/change-email/confirm
// Step 2: the code proves the user controls the new address; only now is `email` replaced.
const confirmEmailChange = async (req, res) => {
  try {
    const code = str(req.body.code)
    if (!code) return res.status(400).json({ message: 'Enter the 6-digit code.' })

    const user = await User.findById(req.user._id).select('+emailChangeCode +emailChangeExpires')
    if (!user) return res.status(404).json({ message: 'User not found.' })
    if (!user.pendingEmail || !user.emailChangeCode) {
      return res.status(400).json({ message: 'There is no email change waiting for confirmation.' })
    }
    if (new Date() > user.emailChangeExpires) {
      return res.status(400).json({ message: 'Code expired. Please request a new one.', codeExpired: true })
    }

    const guess = await countGuess(user._id, 'emailChangeAttempts', ['emailChangeCode', 'emailChangeExpires'])
    if (guess.locked) {
      return res.status(429).json({ message: 'Too many incorrect attempts. Please request a new code.', codeExpired: true })
    }
    if (code !== user.emailChangeCode) {
      return res.status(400).json({ message: wrongCodeMessage(guess.left) })
    }

    // Someone may have registered the address while the code was pending
    if (await User.exists({ email: user.pendingEmail, _id: { $ne: user._id } })) {
      return res.status(409).json({ message: 'That email was taken by another account in the meantime.' })
    }

    const oldEmail = user.email
    user.email               = user.pendingEmail
    user.pendingEmail        = ''
    user.emailChangeCode     = undefined
    user.emailChangeExpires  = undefined
    user.emailChangeAttempts = 0
    await user.save()

    await sendEmailChangedNotice(oldEmail, user.firstName, user.email).catch((e) => console.error('[email] change notice failed:', e.message))
    await AuditLog.create({
      user: user._id, action: 'CHANGE_EMAIL',
      details: `${user.firstName} ${user.lastName} changed their email from ${oldEmail} to ${user.email}`,
    }).catch(() => {})

    const fresh = await User.findById(user._id).select('-password')
    res.json({ message: 'Email updated. Use your new address to sign in.', user: fresh })
  } catch (error) {
    serverError(res, error)
  }
}

// @DELETE /api/auth/change-email — abandon a pending change
const cancelEmailChange = async (req, res) => {
  try {
    await User.findByIdAndUpdate(req.user._id, {
      $set: { pendingEmail: '', emailChangeAttempts: 0 },
      $unset: { emailChangeCode: 1, emailChangeExpires: 1 },
    })
    res.json({ message: 'Email change cancelled.' })
  } catch (error) {
    serverError(res, error)
  }
}

// @GET /api/auth/id-document — a member viewing the ID they submitted
const getMyIdDocument = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('+idDocument')
    if (!user) return res.status(404).json({ message: 'User not found.' })
    await streamIdDocument(res, user)
  } catch (error) {
    serverError(res, error)
  }
}

module.exports = {
  register, login, getProfile, updateProfile, changePassword, deleteAccount, getMembers,
  verifyEmail, resendCode, forgotPassword, resetPassword,
  requestEmailChange, confirmEmailChange, cancelEmailChange, getMyIdDocument,
}