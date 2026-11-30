const dns = require('node:dns').promises;
dns.setServers(['1.1.1.1', '8.8.8.8']);

const mongoose = require('mongoose')

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI)
    console.log(`✅ MongoDB Connected: ${conn.connection.host}`)
    require('../utils/migrations').runMigrations()
    // what is waiting on each official, and members' event reminders, into the notification bell
    // (every 5 minutes; REMINDERS=off turns it off, and tests never start it)
    if (process.env.NODE_ENV !== 'test' && process.env.REMINDERS !== 'off') require('../utils/reminders').startReminders()
  } catch (error) {
    console.error(`❌ MongoDB Error: ${error.message}`)
    process.exit(1)
  }
}

module.exports = connectDB;