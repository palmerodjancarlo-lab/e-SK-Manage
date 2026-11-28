// scripts/create-system-admin.js
// Creates the technical administrator account (role `system_admin`). This account keeps the system
// usable when the SK council changes: it can manage accounts, SK terms and the handover, and read the
// Audit Logs. It cannot touch money, residency, points or SK work. The SK cannot switch it off,
// reset its password or archive it (adminController.protectSysadmin).
//
//   node scripts/create-system-admin.js --email it@example.com --first Juan --last Cruz
//       dry run: checks the database and prints what it would do; changes nothing
//   SYSADMIN_PASSWORD='a long password' node scripts/create-system-admin.js --email ... --first ... --last ... --apply
//       creates the account (the password comes from SYSADMIN_PASSWORD, never from the command line,
//       so it is not kept in the shell history of other users or in process lists)
//
// It uses the database in .env (MONGO_URI). Run it once, by the person responsible for the system.
// It never changes an existing account: if the email is taken it stops.

require('dotenv').config()
const mongoose = require('mongoose')
const connectDB = require('../config/db')
const User = require('../models/User')
const AuditLog = require('../models/AuditLog')

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 ? String(process.argv[i + 1] || '').trim() : ''
}
const APPLY = process.argv.includes('--apply')

const main = async () => {
  const email = arg('email').toLowerCase()
  const firstName = arg('first')
  const lastName = arg('last')
  if (!/^\S+@\S+\.\S+$/.test(email) || !firstName || !lastName) {
    console.log('Usage: node scripts/create-system-admin.js --email <email> --first <first name> --last <last name> [--apply]')
    process.exitCode = 1
    return
  }
  const password = process.env.SYSADMIN_PASSWORD || ''
  if (APPLY && password.length < 12) {
    console.log('Set SYSADMIN_PASSWORD to a password of at least 12 characters before using --apply.')
    process.exitCode = 1
    return
  }

  await connectDB()
  const taken = await User.findOne({ email }).select('role').lean()
  if (taken) {
    console.log(`Stopped: ${email} already has an account (${taken.role}). Nothing was changed.`)
    process.exitCode = 1
    return
  }
  const existing = await User.countDocuments({ role: 'system_admin', archivedAt: null })
  console.log(`${APPLY ? 'CREATING' : 'DRY RUN'}: technical administrator ${firstName} ${lastName} <${email}>`)
  if (existing) console.log(`Note: ${existing} technical administrator account(s) already exist.`)
  if (!APPLY) {
    console.log('Nothing was changed. Add --apply (with SYSADMIN_PASSWORD set) to create the account.')
    return
  }

  const user = await User.create({
    firstName, lastName, email, password,
    role: 'system_admin', position: 'Technical administrator',
    isVerified: true, isActive: true,
  })
  await AuditLog.create({ user: user._id, action: 'CREATE_SYSTEM_ADMIN', details: `Technical administrator account created from the server for ${firstName} ${lastName}` })
  console.log('Done. Sign in with this email and the password you set, then change the password from your profile.')
}

main()
  .catch((err) => { console.error('Failed:', err.message); process.exitCode = 1 })
  .finally(() => mongoose.connection.close())
