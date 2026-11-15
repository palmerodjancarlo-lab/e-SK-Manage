// utils/migrations.js
// Small, idempotent data updates run once the database is connected.
const Program = require('../models/Program')
const Announcement = require('../models/Announcement')
const { LEGACY_STAGE } = require('../config/budget')

// Programs saved before the stages said planned/completed — rename them to proposed/implemented
const renameProgramStages = async () => {
  for (const [from, to] of Object.entries(LEGACY_STAGE)) {
    await Program.updateMany({ status: from }, { $set: { status: to } })
    await Program.updateMany({ 'progressUpdates.status': from }, { $set: { 'progressUpdates.$[u].status': to } }, { arrayFilters: [{ 'u.status': from }] })
    await Announcement.updateMany({ sourceType: 'program', 'meta.status': from }, { $set: { 'meta.status': to } })
  }
}

const runMigrations = async () => {
  try {
    await renameProgramStages()
  } catch (e) {
    console.error('Migration (non-critical):', e.message)
  }
}

module.exports = { runMigrations }
