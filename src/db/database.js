const mongoose = require('mongoose');
const config = require('../config');

let listenersAttached = false;

const connectDB = async () => {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!listenersAttached) {
    mongoose.connection.on('error', (err) => {
      console.error('[DB] MongoDB connection error:', err.message);
    });

    mongoose.connection.on('disconnected', () => {
      console.warn('[DB] MongoDB disconnected.');
    });

    listenersAttached = true;
  }

  await mongoose.connect(config.mongodb.uri);
  console.log('[DB] Connected to MongoDB.');
  return mongoose.connection;
};

module.exports = {
  connectDB,
  mongoose
};
