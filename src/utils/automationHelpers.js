// Baaz ™ automation helpers shared by Automations commands + the event
// engine (src/events/automations.js). Pure logic lives here for testability.

function renderGreet(template, member) {
  const fallback = "Welcome {user} to **{server}**! You are member **#{count}**.";
  const src = template && template.trim() ? template : fallback;
  return src
    .replaceAll("{user}", `<@${member.id}>`)
    .replaceAll("{username}", member.user.username)
    .replaceAll("{server}", member.guild.name)
    .replaceAll("{count}", String(member.guild.memberCount));
}

// Streaming activity → 'twitch' | 'youtube' | null.
function streamPlatform(activity) {
  if (!activity || activity.type !== 1 /* ActivityType.Streaming */ || !activity.url) return null;
  const url = String(activity.url).toLowerCase();
  if (url.includes("twitch.tv")) return "twitch";
  if (url.includes("youtube.com") || url.includes("youtu.be")) return "youtube";
  return null;
}

// Message counts as media (kept in media-only channels).
function isMediaMessage(message) {
  if (message.attachments?.size) return true;
  if (message.stickers?.size) return true;
  return false;
}

const NOTIFY_COOLDOWN_MS = 6 * 3600 * 1000;

module.exports = { renderGreet, streamPlatform, isMediaMessage, NOTIFY_COOLDOWN_MS };
