/**
 * MongoDB Connection Setup
 *
 * Connects to MongoDB using Mongoose
 * Handles connection events and graceful shutdown
 */

const dns = require('dns');
const mongoose = require('mongoose');
const logger = require('./logger');
const Notification = require('../models/Notification');

// Ensure SRV records can be queried reliably on Windows environments
try {
  dns.setServers(['8.8.8.8', '8.8.4.4']);
} catch (e) {
  // Ignore if not permitted
}

let signalsBound = false;

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI, {
      autoIndex: false,                 // Disable auto-indexing in production
      serverSelectionTimeoutMS: 5000,   // Fail fast if MongoDB is unreachable
    });

    logger.info(`MongoDB Connected: ${conn.connection.host}`);

    // autoIndex is disabled in production, so create the 24-hour notification TTL index explicitly.
    await Notification.collection.createIndex(
      { createdAt: 1 },
      { expireAfterSeconds: 24 * 60 * 60, name: 'notification_createdAt_ttl_24h' }
    );
    logger.info('Notification TTL index ready: inbox items expire after 24 hours.');

    // Connection events
    mongoose.connection.on('error', (err) => {
      logger.error('MongoDB connection error', err);
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn('MongoDB disconnected');
    });

    mongoose.connection.on('reconnected', () => {
      logger.info('MongoDB reconnected');
    });

    // Bind shutdown signals only once
    if (!signalsBound) {
      signalsBound = true;

      const gracefulShutdown = async (signal) => {
        try {
          logger.info(`Received ${signal}. Closing MongoDB connection...`);
          await mongoose.connection.close();
          logger.info('MongoDB connection closed');
          process.exit(0);
        } catch (err) {
          logger.error('Error during MongoDB shutdown', err);
          process.exit(1);
        }
      };

      process.on('SIGINT', gracefulShutdown);
      process.on('SIGTERM', gracefulShutdown);
    }

  } catch (error) {
    logger.error('MongoDB connection failed', error);
    process.exit(1);
  }
};

module.exports = connectDB;