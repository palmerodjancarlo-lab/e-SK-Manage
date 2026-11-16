const jwt  = require('jsonwebtoken')
const User = require('../models/User')
const { runAs } = require('../utils/auditFields')

const protect = async (req, res, next) => {
  let token

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    token = req.headers.authorization.split(' ')[1]
  }

  if (!token) {
    return res.status(401).json({ message: 'Not authorized — no token provided' })
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET)
    req.user = await User.findById(decoded.id).select('-password')

    if (!req.user) {
      return res.status(401).json({ message: 'User no longer exists' })
    }

    if (!req.user.isActive) {
      return res.status(401).json({ message: 'Account has been deactivated' })
    }

    // The password was changed or reset after this session started: sign in again
    if (req.user.passwordChangedAt && decoded.iat * 1000 < req.user.passwordChangedAt.getTime()) {
      return res.status(401).json({ message: 'Your password was changed. Please sign in again.' })
    }

    // The rest of the request runs as this user, so records are stamped with who changed them
    return runAs(req.user._id, next)
  } catch (error) {
    return res.status(401).json({ message: 'Not authorized — token invalid' })
  }
}

module.exports = { protect }