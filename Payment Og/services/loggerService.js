const winston = require('winston');
const axios = require('axios');
const config = require('../config/config');

class LoggerService {
  constructor() {
    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
      ),
      transports: [
        new winston.transports.Console({
          format: winston.format.combine(
            winston.format.colorize(),
            winston.format.simple()
          ),
        }),
        new winston.transports.File({ filename: 'logs/error.log', level: 'error' }),
        new winston.transports.File({ filename: 'logs/combined.log' }),
      ],
    });
  }

  async log(level, message, metadata = {}) {
    this.logger.log(level, message, metadata);

    // Send to Discord Webhook and External URL
    if (config.DISCORD.LOG_WEBHOOK_URL) {
      try {
        await axios.post(config.DISCORD.LOG_WEBHOOK_URL, {
          username: 'Payment System Logs',
          content: `**[${level.toUpperCase()}]** ${message}`,
          embeds: Object.keys(metadata).length > 0 ? [{
            color: level === 'error' ? 0xFF0000 : 0x00FF00,
            fields: Object.keys(metadata).map(key => ({
              name: key,
              value: typeof metadata[key] === 'object' ? JSON.stringify(metadata[key]) : String(metadata[key]),
              inline: true
            }))
          }] : []
        });
      } catch (err) {
        console.error('Failed to send log to Discord:', err.message);
      }
    }

    if (config.EXTERNAL_WEBHOOK_URL) {
      try {
        await axios.post(config.EXTERNAL_WEBHOOK_URL, {
          timestamp: new Date(),
          level,
          message,
          metadata
        });
      } catch (err) {
        console.error('Failed to send external webhook log:', err.message);
      }
    }
  }

  info(message, metadata) { this.log('info', message, metadata); }
  error(message, metadata) { this.log('error', message, metadata); }
  warn(message, metadata) { this.log('warn', message, metadata); }
}

module.exports = new LoggerService();
