// controllers/rewardController.js
const Reward   = require('../models/Reward')
const serverError = require('../utils/serverError')
const AuditLog = require('../models/AuditLog')
const pick     = require('../utils/pick')

// The predefined catalog the panel asked for. It is only a starting point: the SK Chairperson or
// Secretary edits the items, points and stock, adds more, or removes them.
const STARTER_REWARDS = [
  { title:'Ballpen and notebook set', description:'A ballpen and a notebook for school.', pointsRequired:20 },
  { title:'School supplies pack', description:'Notebooks, pens, pencils, ruler and eraser.', pointsRequired:40 },
  { title:'SK Tawiran tumbler', description:'A reusable tumbler with the SK Tawiran logo.', pointsRequired:50 },
  { title:'SK Tawiran T-shirt', description:'The official SK Tawiran shirt.', pointsRequired:75 },
]

// Add the starter set once, the first time the catalog is opened with no rewards on record
// (removed rewards are kept as inactive, so this never refills a catalog the SK has emptied).
const ensureStarterRewards = async () => {
  if (await Reward.estimatedDocumentCount() > 0) return
  await Reward.insertMany(STARTER_REWARDS.map((r) => ({ ...r, stock:-1 })))
}

// GET /api/rewards
const getRewards = async (req, res) => {
  try {
    await ensureStarterRewards()
    const rewards = await Reward.find({ isActive:true }).sort({ pointsRequired:1 })
    res.json({ rewards })
  } catch (e) { serverError(res, e) }
}

// POST /api/rewards  (SK only)
const createReward = async (req, res) => {
  try {
    const { title, description, pointsRequired, image, stock } = req.body
    if (!title || !pointsRequired) return res.status(400).json({ message:'Title and points required.' })
    const reward = await Reward.create({
      title, description, pointsRequired, image: image||'', stock: stock ?? -1,
      createdBy: req.user._id,
    })
    await AuditLog.create({ user:req.user._id, action:'CREATE_REWARD', details:`${req.user.firstName} created reward: ${title} (${pointsRequired} pts)` })
    res.status(201).json({ message:'Reward created.', reward })
  } catch (e) { serverError(res, e) }
}

// PUT /api/rewards/:id
const REWARD_EDITABLE = ['title', 'description', 'pointsRequired', 'image', 'stock', 'isActive']
const updateReward = async (req, res) => {
  try {
    const reward = await Reward.findByIdAndUpdate(req.params.id, pick(req.body, REWARD_EDITABLE), { new:true, runValidators:true })
    if (!reward) return res.status(404).json({ message:'Reward not found.' })
    await AuditLog.create({ user:req.user._id, action:'UPDATE_REWARD', details:`${req.user.firstName} updated reward: ${reward.title}` })
    res.json({ message:'Reward updated.', reward })
  } catch (e) { serverError(res, e) }
}

// DELETE /api/rewards/:id  (soft delete)
const deleteReward = async (req, res) => {
  try {
    const reward = await Reward.findByIdAndUpdate(req.params.id, { isActive:false }, { new:true })
    if (!reward) return res.status(404).json({ message:'Reward not found.' })
    await AuditLog.create({ user:req.user._id, action:'DELETE_REWARD', details:`${req.user.firstName} removed reward: ${reward.title}` })
    res.json({ message:'Reward moved to the Archive. You can restore it from there.' })
  } catch (e) { serverError(res, e) }
}

module.exports = { getRewards, createReward, updateReward, deleteReward, STARTER_REWARDS }