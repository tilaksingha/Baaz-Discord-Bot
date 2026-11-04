const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const config = require('./config/config');
const logger = require('./services/loggerService');
const webhookRoutes = require('./routes/webhooks');
const discordBot = require('./bot/index');

const app = express();

// Security Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());

// Rate Limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, 
  max: 100,
});
app.use(limiter);

mongoose.connect(config.MONGODB_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
  .then(() => {
    logger.info('Connected to MongoDB');
    app.listen(config.PORT, () => {
      logger.info(`Server running on port ${config.PORT}`);
    });
  })
  .catch((err) => {
    logger.error('Database connection error:', { error: err.message });
    process.exit(1);
  });

app.use('/webhooks', webhookRoutes);

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'OK' });
});

discordBot.start()
  .then(() => logger.info('Discord Bot Initialized'))
  .catch((err) => logger.error('Discord Bot error:', { error: err.message }));

app.use((err, req, res, next) => {
  logger.error('Unhandled System Error:', { error: err.message });
  res.status(500).json({ status: 'error', message: 'Internal Server Error' });
});
