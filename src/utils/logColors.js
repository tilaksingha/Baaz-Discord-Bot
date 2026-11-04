// Baaz ™ logging color utility — centralized semantic colors for logging embeds.
// Unrelated embeds (music, commands, general) continue to use client.color from .env.

const LOG_COLORS = {
  // Violations, enforcement, serious failures, destructive moderation actions
  violation: "#ED4245",      // Discord Red
  // Successful actions, completed operations, successful configuration
  success: "#3BA55C",        // Discord Green
  // Warnings, thresholds, recoverable issues
  warning: "#FAA61A",        // Discord Yellow/Amber
  // Member-related events (join, leave, boost, verification)
  member: "#FF73FA",         // Pink
  // Administrative, system, configuration changes
  admin: "#8877FF",          // Purple
  // Notices, moderate-severity events, informational
  notice: "#FF9F1C",         // Peach/Orange
  // Fallback for unknown event types
  fallback: "#333337",       // Default client color fallback (teal)
};

/**
 * Get the semantic color for a logging event category.
 * @param {"violation"|"success"|"warning"|"member"|"admin"|"notice"|string} category
 * @returns {string} Hex color string
 */
function getLogColor(category) {
  return LOG_COLORS[category] || LOG_COLORS.fallback;
}

/**
 * Map AutoMod event types to semantic logging categories.
 * @param {string} event - AutoMod event name (spam, caps, links, invites, mentions, emoji, words)
 * @returns {"violation"|"warning"|"notice"} Semantic category
 */
function getAutomodEventColor(event) {
  const map = {
    spam: "violation",
    caps: "warning",
    links: "warning",
    invites: "warning",
    mentions: "violation",
    emoji: "warning",
    words: "violation",
  };
  return getLogColor(map[event] || "warning");
}

/**
 * Map moderation action types to semantic categories.
 * @param {string} action - Punishment action (mute, kick, ban, delete, timeout, warn)
 * @returns {"violation"|"success"|"warning"} Semantic category
 */
function getModerationActionColor(action) {
  const map = {
    ban: "violation",
    kick: "violation",
    timeout: "violation",
    mute: "violation",
    delete: "warning",
    warn: "warning",
    unban: "success",
    unmute: "success",
  };
  return getLogColor(map[action] || "violation");
}

/**
 * Map native AutoMod execution types to semantic categories.
 * @param {number} actionType - Discord AutoModerationActionType (1=Block, 2=Alert, 3=Timeout)
 * @returns {"violation"|"warning"} Semantic category
 */
function getNativeAutomodActionColor(actionType) {
  // 1 = BlockMessage, 3 = Timeout
  return actionType === 3 ? getLogColor("violation") : getLogColor("violation");
}

/**
 * Map general logging event types to semantic categories.
 * @param {string} type - Logging type (message, member, voice, server, role, channel, mod)
 * @returns {"member"|"admin"|"notice"|"violation"|"warning"} Semantic category
 */
function getGeneralLogColor(type) {
  const map = {
    message: "notice",
    member: "member",
    voice: "notice",
    server: "admin",
    role: "admin",
    channel: "admin",
    mod: "violation",
  };
  return getLogColor(map[type] || "notice");
}

module.exports = {
  LOG_COLORS,
  getLogColor,
  getAutomodEventColor,
  getModerationActionColor,
  getNativeAutomodActionColor,
  getGeneralLogColor,
};