// utils/archivable.js — "Remove" moves a record to the Archive instead of erasing it.
//
// Adds archivedAt / archivedBy / archiveReason to a schema and hides archived records from every
// ordinary read (find, findOne, count, aggregate …), so existing pages need no change. The Archive
// itself reads them with  Model.find(...).setOptions({ withArchived: true })  or by asking for
// archivedAt explicitly. Restore clears archivedAt; only the Chairperson can delete permanently.

const HIDE = { archivedAt: null }

function archivable(schema) {
  schema.add({
    archivedAt:    { type: Date, default: null, index: true },
    archivedBy:    { type: schema.base.Schema.Types.ObjectId, ref: 'User', default: null },
    archiveReason: { type: String, default: '', trim: true, maxlength: 300 },
  })

  const hideArchived = function () {
    if (this.getOptions().withArchived) return
    const q = this.getQuery()
    if (Object.prototype.hasOwnProperty.call(q, 'archivedAt')) return // the caller asked explicitly
    // populate() looks records up by { _id: { $in: [...] } }. A record that points at an archived
    // program or event (an expense, a points entry, a project) must still show its name, so lookups
    // by a list of ids are not filtered. Lists and single-record reads stay filtered.
    if (q._id && typeof q._id === 'object' && Array.isArray(q._id.$in)) return
    this.where(HIDE)
  }
  for (const op of ['find', 'findOne', 'countDocuments', 'count', 'findOneAndUpdate', 'updateMany', 'updateOne', 'exists']) {
    schema.pre(op, hideArchived)
  }
  schema.pre('aggregate', function () {
    if (this.options?.withArchived) return
    const first = this.pipeline()[0]
    if (first && first.$match && Object.prototype.hasOwnProperty.call(first.$match, 'archivedAt')) return
    this.pipeline().unshift({ $match: HIDE })
  })
}

// Move a document to the archive (the caller checks permissions and writes the audit log)
const archiveDoc = (doc, user, reason = '') => {
  doc.archivedAt = new Date()
  doc.archivedBy = user?._id || null
  doc.archiveReason = String(reason || '').trim().slice(0, 300)
  return doc.save()
}

const restoreDoc = (doc) => {
  doc.archivedAt = null
  doc.archivedBy = null
  doc.archiveReason = ''
  return doc.save()
}

module.exports = { archivable, archiveDoc, restoreDoc }
