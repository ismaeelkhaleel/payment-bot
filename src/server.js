require('dns').setDefaultResultOrder('ipv4first');
const express = require('express');
const config = require('./config');
const { connectDB } = require('./db/database');
const webhookRoutes = require('./routes/webhook');
const rateLimit = require('express-rate-limit');
require('./bots/paymentBot');

const app = express();

// Trust proxy for express-rate-limit behind ngrok/reverse proxy
app.set('trust proxy', 1);

const webhookLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 200, // Limit each IP to 200 webhook requests per windowMs
  message: 'Too many requests'
});

// Easebuzz sends webhooks as application/x-www-form-urlencoded
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Health endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'up',
    timestamp: new Date().toISOString()
  });
});

// Webhook routes
app.use('/webhook', webhookLimiter, webhookRoutes);

// Error handler middleware
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal Server Error' });
});

if (require.main === module) {
  connectDB()
    .then(() => {
      app.listen(config.port, () => {
        console.log(`Server is running on port ${config.port}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start server due to MongoDB connection error:', err);
      process.exit(1);
    });
}
module.exports = app;
