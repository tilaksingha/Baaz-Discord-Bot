// Baaz ™ Interaction Helper — safe Discord interaction handling
// Provides utilities to handle interaction lifecycle and common Discord API errors
// without unhandled rejections or false success messages.

const { MessageFlags } = require("discord.js");

const UNKNOWN_INTERACTION_CODES = new Set([10015, 50027]);

function isUnknownInteractionError(err) {
  if (!err) return false;
  // DiscordAPIError has .code property
  if (err.code && UNKNOWN_INTERACTION_CODES.has(err.code)) return true;
  // Also check rawError for nested codes
  if (err.rawError?.code && UNKNOWN_INTERACTION_CODES.has(err.rawError.code)) return true;
  // Fallback: check error message
  const msg = String(err?.message || err || "").toLowerCase();
  return msg.includes("unknown interaction") || msg.includes("invalid webhook token");
}

/**
 * Safely execute an interaction response, handling expired/invalid tokens.
 * @param {Interaction} interaction - Discord interaction
 * @param {Function} respondFn - Function that performs the actual response (reply/editReply/followUp)
 * @param {Object} [fallback] - Optional fallback to try if primary response fails with unknown interaction
 * @returns {Promise<{success: boolean, error?: Error}>}
 */
async function safeInteractionResponse(interaction, respondFn, fallback = null) {
  try {
    await respondFn();
    return { success: true };
  } catch (err) {
    if (isUnknownInteractionError(err)) {
      // Token expired or invalid - cannot recover this interaction
      return { success: false, error: err };
    }
    // Other errors (network, permissions, etc.) - try fallback if provided
    if (fallback) {
      try {
        await fallback();
        return { success: true };
      } catch (fallbackErr) {
        if (isUnknownInteractionError(fallbackErr)) {
          return { success: false, error: fallbackErr };
        }
        return { success: false, error: fallbackErr };
      }
    }
    return { success: false, error: err };
  }
}

/**
 * Safe deferReply with error handling
 */
async function safeDeferReply(interaction, options = {}) {
  try {
    await interaction.deferReply(options);
    return { success: true };
  } catch (err) {
    if (isUnknownInteractionError(err)) {
      return { success: false, error: err };
    }
    // For other errors, we can't defer - interaction might still be valid for reply
    return { success: false, error: err };
  }
}

/**
 * Safe editReply with error handling
 */
async function safeEditReply(interaction, payload) {
  return safeInteractionResponse(interaction, () => interaction.editReply(payload));
}

/**
 * Safe reply with error handling
 */
async function safeReply(interaction, payload) {
  return safeInteractionResponse(interaction, () => interaction.reply(payload));
}

/**
 * Safe followUp with error handling
 */
async function safeFollowUp(interaction, payload) {
  return safeInteractionResponse(interaction, () => interaction.followUp(payload));
}

/**
 * Execute a potentially long-running operation with interaction timeout awareness.
 * If the operation takes too long and the interaction token expires, the response
 * will fail gracefully instead of throwing an unhandled rejection.
 * 
 * @param {Interaction} interaction - Discord interaction
 * @param {Function} operation - Async function that returns a response payload
 * @param {Object} options - { defer: boolean, ephemeral: boolean }
 * @returns {Promise<{success: boolean, payload?: any, error?: Error}>}
 */
async function executeWithInteraction(interaction, operation, options = {}) {
  const { defer = true, ephemeral = false, operationTimeout = 12000 } = options;

  if (defer) {
    const deferred = await safeDeferReply(interaction, { flags: ephemeral ? MessageFlags.Ephemeral : undefined });
    if (!deferred.success) {
      // Can't defer - token might already be invalid
      return { success: false, error: deferred.error };
    }
  }

  try {
    let payload;
    if (operationTimeout > 0) {
      // Race the operation against a timeout so a stalled DB query
      // cannot leave the interaction loading indefinitely.
      const opPromise = operation();
      // Attach a no-op catch to prevent unhandled rejection from the
      // losing promise (the DB query may still reject later).
      opPromise.catch(() => {});
      const timeoutErr = new Error("The operation took too long — please try again.");
      payload = await Promise.race([
        opPromise,
        new Promise((_, reject) => setTimeout(() => reject(timeoutErr), operationTimeout)),
      ]);
    } else {
      payload = await operation();
    }
    
    if (defer) {
      const result = await safeEditReply(interaction, payload);
      if (!result.success && isUnknownInteractionError(result.error)) {
        // Interaction expired during operation - operation succeeded but can't respond
        return { success: true, payload, error: result.error, interactionExpired: true };
      }
      return { success: result.success, payload, error: result.error };
    } else {
      const result = await safeReply(interaction, payload);
      return { success: result.success, payload, error: result.error };
    }
  } catch (err) {
    // Operation itself failed - try to send error response if interaction still valid
    const errorPayload = {
      embeds: [{
        color: 0xED4245,
        description: `❌ | ${err?.message || "Operation failed. Please try again."}`
      }]
    };
    
    if (defer) {
      const result = await safeEditReply(interaction, errorPayload);
      return { success: false, error: err, responseSent: result.success };
    } else {
      const result = await safeReply(interaction, errorPayload);
      return { success: false, error: err, responseSent: result.success };
    }
  }
}

module.exports = {
  isUnknownInteractionError,
  safeInteractionResponse,
  safeDeferReply,
  safeEditReply,
  safeReply,
  safeFollowUp,
  executeWithInteraction,
  UNKNOWN_INTERACTION_CODES,
};