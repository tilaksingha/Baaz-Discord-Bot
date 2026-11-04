// Baaz ™ automod core — custom guards + native Discord AutoMod badge rules.
//
// TWO layers, no double-punishment:
//   1. NATIVE rules (created by the bot via API — this is what earns the
//      "Uses AutoMod" profile badge, ApplicationFlags 1<<6): "Baaz · Words"
//      keyword rule and "Baaz · Mention Spam" preset rule. Each rule carries a
//      single BLOCK_MESSAGE action, and the block is written to the guild's
//      automod log channel by src/events/automodNativeLog.js, so one incident
//      yields exactly one audit entry. Blocked messages never reach bots, so
//      Baaz never double-handles them; if an admin deletes a native rule, the
//      custom engine below still protects.
//   2. CUSTOM engine (this file): caps / links / invites / emoji / spam /
//      words-fallback with Baaz punishments (mute/kick/ban/delete),
//      exemptions, per-event toggles, and its own log channel.

const {
  EmbedBuilder,
  PermissionsBitField,
  AutoModerationRuleTriggerType,
  AutoModerationRuleEventType,
  AutoModerationActionType,
  AutoModerationRuleKeywordPresetType,
  ChannelType,
} = require("discord.js");
const Automod = require("../models/AutomodSchema.js");
const { EVENTS, PUNISHMENTS } = require("../models/AutomodSchema.js");
const { dmTarget } = require("./moderation.js");
const { getAutomodEventColor, getLogColor } = require("./logColors.js");

const WORDS_RULE = "Baaz · Words";
const MENTIONS_RULE = "Baaz · Mention Spam";
const MUTE_MS = 10 * 60 * 1000; // fixed mute length for automod punishments

const AUTOMOD_LOG_CHANNEL_NAME = "automod-log";

/**
 * Idempotently resolve or create the AutoMod logging channel for a guild.
 * Priority:
 *   1. Configured logChannelId (if valid and bot has permissions)
 *   2. Existing channel named #automod-log (if valid)
 *   3. Create #automod-log (if bot has ManageChannels + ManageWebhooks)
 * Returns { channelId, created, error }.
 */
async function resolveAutomodLogChannel(guild) {
  let doc = null;
  try {
    doc = await Automod.findOne({ guildId: guild.id }).catch(() => null);
    if (doc && typeof doc.lean === "function") doc = await doc.lean().catch(() => null);
  } catch {
    doc = null;
  }
  const configuredId = doc?.logChannelId || null;

  // 1. Check configured channel
  if (configuredId) {
    try {
      const ch = guild.channels.cache.get(configuredId) || await guild.channels.fetch(configuredId).catch(() => null);
      if (ch?.isTextBased()) {
        const perms = ch.permissionsFor(guild.members.me);
        if (perms?.has(PermissionsBitField.Flags.ViewChannel)
            && perms?.has(PermissionsBitField.Flags.SendMessages)
            && perms?.has(PermissionsBitField.Flags.EmbedLinks)) {
          return { channelId: ch.id, created: false, error: null };
        }
      }
    } catch {}
  }

  // 2. Look for existing #automod-log channel
  try {
    const existing = guild.channels.cache.find(
      (c) => c?.name === AUTOMOD_LOG_CHANNEL_NAME && c.isTextBased()
    );
    if (existing) {
      const perms = existing.permissionsFor(guild.members.me);
      if (perms?.has(PermissionsBitField.Flags.ViewChannel)
          && perms?.has(PermissionsBitField.Flags.SendMessages)
          && perms?.has(PermissionsBitField.Flags.EmbedLinks)) {
        // Persist the found channel
        try {
          await Automod.findOneAndUpdate(
            { guildId: guild.id },
            { $set: { logChannelId: existing.id } },
            { upsert: true }
          ).catch(() => {});
        } catch {}
        return { channelId: existing.id, created: false, error: null };
      }
    }
  } catch {}

  // 3. Create new channel (only if caller explicitly wants creation)
  // The actual creation is handled by the caller (ensureAutomodLogChannel)
  return { channelId: null, created: false, error: "no-suitable-channel" };
}

/**
 * Ensure the automod-log channel exists, creating it if necessary and authorized.
 * Call this when AutoMod is enabled or when logging is configured.
 * Returns { channelId, created, error }.
 */
async function ensureAutomodLogChannel(guild) {
  // First try to resolve existing
  const resolved = await resolveAutomodLogChannel(guild);
  if (resolved.channelId) return resolved;

  // Check permissions to create channel
  const me = guild.members.me;
  if (!me?.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
    return { channelId: null, created: false, error: "missing-manage-channels" };
  }

  try {
    // Create the channel with reasonable defaults
    const channel = await guild.channels.create({
      name: AUTOMOD_LOG_CHANNEL_NAME,
      type: ChannelType.GuildText,
      topic: "Baaz AutoMod automated logs",
      reason: "Baaz AutoMod logging channel",
    });

    // Verify we can send there
    const perms = channel.permissionsFor(me);
    if (!(perms?.has(PermissionsBitField.Flags.ViewChannel)
        && perms?.has(PermissionsBitField.Flags.SendMessages)
        && perms?.has(PermissionsBitField.Flags.EmbedLinks))) {
      // Try to set permissions if we have ManageRoles
      // (simplified - in practice the channel inherits category perms)
    }

    // Persist the created channel
    await Automod.findOneAndUpdate(
      { guildId: guild.id },
      { $set: { logChannelId: channel.id } },
      { upsert: true }
    ).catch(() => {});

    return { channelId: channel.id, created: true, error: null };
  } catch (err) {
    return { channelId: null, created: false, error: `create-failed:${err?.code || err?.message?.slice(0, 50) || "unknown"}` };
  }
}

const LINK_RE = /https?:\/\/[^\s]+/i;
const INVITE_RE = /discord(?:\.gg(?:\/\S*)?|(?:app)?\.com\/invite\/\S+)/i;
const CUSTOM_EMOJI_RE = /<a?:\w+:\d+>/g;
const UNICODE_EMOJI_RE = /\p{Extended_Pictographic}/gu;

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function debug(msg, meta) {
  try { require("../console/designerConsole").debug("AUTOMOD", msg, meta); } catch {}
}

async function getConfig(guildId) {
  return Automod.findOne({ guildId }).catch(() => null);
}

async function getOrCreate(guildId) {
  let doc = await Automod.findOne({ guildId }).catch(() => null);
  if (!doc) {
    doc = new Automod({ guildId });
    await doc.save().catch(() => {});
  }
  return doc;
}

function eventOn(doc, event) {
  if (!doc || doc.enabled === false) return false;
  return doc.events?.[event] !== false;
}

// Whether BAAZ-owned native rules are wanted for this guild at all. True when
// the custom engine is on, or when native defaults were explicitly provisioned
// (`automod native on` / a bare `automod enable`). A bare `automod disable`
// clears both, so ordinary config commands cannot silently recreate native
// enforcement while the feature is off.
function nativeWanted(doc) {
  return !!doc && (doc.enabled !== false || doc.nativeDefaultRules === true);
}

// ---- sliding-window spam memory (in-memory, self-pruning) ----
const recent = new Map(); // `${guildId}:${userId}` -> timestamps[]
function spamHit(guildId, userId, limit = 5, windowMs = 10000) {
  const key = `${guildId}:${userId}`;
  const now = Date.now();
  const arr = (recent.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  recent.set(key, arr);
  if (recent.size > 2000) recent.clear();
  return arr.length > limit;
}

// ---- detectors: return { event, detail } or null ----
function detect(doc, message) {
  const content = message.content || "";
  const lower = content.toLowerCase();

  if (eventOn(doc, "words") && doc.words?.length) {
    for (const w of doc.words) {
      let hit = false;
      try { hit = new RegExp(`(?<!\\w)${escapeRe(w)}(?!\\w)`, "i").test(content); }
      catch { hit = lower.includes(w); }
      if (hit) return { event: "words", detail: `word \`${w}\`` };
    }
  }
  if (eventOn(doc, "invites") && INVITE_RE.test(content)) {
    return { event: "invites", detail: "invite link" };
  }
  if (eventOn(doc, "links") && LINK_RE.test(content)) {
    return { event: "links", detail: "link" };
  }
  if (eventOn(doc, "mentions")) {
    // @everyone/@here literals belong to antinuke (1h timeout); automod handles
    // plain mentions only — a deterministic split, so no duplicate punishment.
    // NOTE: this skips ONLY the mentions guard. It used to return early for the
    // whole detector, which silently disabled caps/links/invites/emoji/spam for
    // any message containing @everyone or @here.
    if (!message.mentions.everyone) {
      const count = message.mentions.users.size + message.mentions.roles.size;
      if (count > 5) {
        return { event: "mentions", detail: `${count} mentions` };
      }
    }
  }
  if (eventOn(doc, "caps")) {
    const letters = (content.match(/[a-zA-Z]/g) || []).length;
    const caps = (content.match(/[A-Z]/g) || []).length;
    if (letters >= 10 && caps / letters >= 0.7) {
      return { event: "caps", detail: `${Math.round((caps / letters) * 100)}% caps` };
    }
  }
  if (eventOn(doc, "emoji")) {
    const custom = (content.match(CUSTOM_EMOJI_RE) || []).length;
    const uni = (content.match(UNICODE_EMOJI_RE) || []).length;
    if (custom > 5 || uni > 10 || custom + uni > 12) {
      return { event: "emoji", detail: `${custom + uni} emojis` };
    }
  }
  if (eventOn(doc, "spam") && spamHit(message.guild.id, message.author.id)) {
    return { event: "spam", detail: ">5 msgs/10s" };
  }
  return null;
}

function exempt(doc, message) {
  if (!message.guild) return true;
  try {
    if (doc.bypassUsers?.includes(message.author.id)) return true;
  } catch {}
  try {
    if (doc.ignoredChannels?.includes(message.channel.id)) return true;
  } catch {}
  // Each check isolated: one malformed structure must never mask the others.
  try {
    const cache = message.member?.roles?.cache;
    const has = typeof cache?.some === "function"
      ? cache.some((r) => doc.ignoredRoles?.includes(r.id))
      : [...(cache?.values?.() || [])].some((r) => doc.ignoredRoles?.includes(r?.id));
    if (has) return true;
  } catch {}
  try {
    // Server admins are never automodded.
    if (message.member?.permissions?.has(PermissionsBitField.Flags.ManageGuild)) return true;
  } catch {}
  return false;
}

// ---- enforcement: delete + punish + log + notice ----
async function enforce(client, message, doc, hit) {
  const punishment = doc.punishments?.[hit.event] || "mute";
  const me = message.guild.members.me;
  const notes = [];

  if (me?.permissions.has(PermissionsBitField.Flags.ManageMessages)) {
    await message.delete().catch(() => notes.push("delete failed"));
  } else {
    notes.push("no ManageMessages — message kept");
  }

  try {
    if (punishment === "mute") {
      if (!me?.permissions.has(PermissionsBitField.Flags.ModerateMembers)) {
        notes.push("mute skipped (need Timeout Members)");
      } else if (!message.member) {
        notes.push("mute skipped (member left?)");
      } else if (message.member.roles.highest.position >= me.roles.highest.position) {
        notes.push("mute skipped (target above my role)");
      } else {
        await message.member.timeout(MUTE_MS, `automod ${hit.event}`).catch((e) => {
          throw new Error(e.message?.split("\n")[0]);
        });
      }
    } else if (punishment === "kick" || punishment === "ban") {
      const need = punishment === "kick" ? PermissionsBitField.Flags.KickMembers : PermissionsBitField.Flags.BanMembers;
      // Bot acts as its own invoker: only the bot-ceiling matters here.
      const blocked = !message.member ? "member left"
        : message.member.roles.highest.position >= me.roles.highest.position ? "target above my role" : null;
      if (!me?.permissions.has(need) || blocked) {
        notes.push(`${punishment} skipped (${!me?.permissions.has(need) ? "missing permission" : blocked})`);
      } else if (punishment === "kick") {
        await message.member.kick(`automod ${hit.event}`).catch(() => notes.push("kick failed"));
      } else {
        await message.guild.members.ban(message.author.id, { reason: `automod ${hit.event}`, deleteMessageSeconds: 86400 }).catch(() => notes.push("ban failed"));
      }
    }
  } catch (e) {
    notes.push(`punish failed (${String(e.message || e).slice(0, 80)})`);
  }

  // Log channel (plain bot message — automod notices, not music).
  try {
    const logId = doc.logChannelId;
    const ch = logId ? message.guild.channels.cache.get(logId) || await message.guild.channels.fetch(logId).catch(() => null) : null;
    if (ch?.isTextBased()) {
      await ch.send({
        embeds: [new EmbedBuilder().setColor(getAutomodEventColor(hit.event))
          .setTitle(`Automod — ${hit.event}`)
          .setDescription(`> **User:** ${message.author.tag} (<@${message.author.id}>)\n> **Channel:** ${message.channel}\n> **Trigger:** ${hit.detail}\n> **Action:** \`${punishment}\`${notes.length ? `\n> **Notes:** ${notes.join("; ")}` : ""}`)
          .setTimestamp()],
      }).catch(() => {});
    }
  } catch {}

  // Quick in-channel notice, self-deleting.
  try {
    const notice = await message.channel.send({
      content: `<@${message.author.id}> — ${hit.event} is not allowed here (${punishment}).`,
    }).catch(() => null);
    if (notice) setTimeout(() => notice.delete().catch(() => {}), 5000);
  } catch {}

  try {
    await dmTarget(message.author, new EmbedBuilder().setColor(getAutomodEventColor(hit.event))
      .setTitle(`Automod action in ${message.guild.name}`)
      .setDescription(`**Trigger:** ${hit.event} (${hit.detail})\n**Action:** \`${punishment}\``));
  } catch {}
}

// Entry from the messageCreate listener. One punishment per message max.
async function handleMessage(client, message) {
  if (!message?.guild || message.author?.bot || !message.content) return;
  let doc = null;
  try {
    doc = await Automod.findOne({ guildId: message.guild.id }).lean().catch(() => null);
  } catch { return; }
  if (!doc || doc.enabled === false) return;
  if (exempt(doc, message)) return;
  let hit = null;
  try {
    hit = detect(doc, message);
  } catch (err) {
    debug(`detect failed — ${err?.message || err}`);
    return;
  }
  if (!hit) return;
  // Re-read punishment config fresh (admin may have changed it mid-flight).
  try {
    const fresh = await Automod.findOne({ guildId: message.guild.id }).lean().catch(() => null);
    if (fresh) doc.punishments = fresh.punishments;
  } catch {}
  await enforce(client, message, doc, hit).catch((err) => debug(`enforce failed — ${err?.message || err}`));
}

// ---- native Discord AutoMod rules (THE badge: app-flag 1<<6) ----
// "Baaz · Words" keyword rule + "Baaz · Mention Spam" preset rule, both
// block-only (the block is logged by the gateway listener). Kept in sync with
// Baaz config; deleted on reset.

function nativeCapable(guild) {
  return !!guild?.members.me?.permissions.has(PermissionsBitField.Flags.ManageGuild);
}

// Populates guild.members.me when it is missing from cache so permission
// diagnostics never falsely report "no-permission" for an uncached member.
async function ensureBotMember(guild) {
  if (!guild?.members) return null;
  if (guild.members.me) return guild.members.me;
  try { return await guild.members.fetchMe(); }
  catch { return null; }
}

// Async, cache-safe permission check (hydrates the bot member first).
async function nativeCapableAsync(guild) {
  await ensureBotMember(guild);
  return nativeCapable(guild);
}

async function fetchNativeRules(guild) {
  try {
    return await guild.autoModerationRules.fetch().catch(() => null);
  } catch { return null; }
}

// Conservative ownership: a rule belongs to Baaz only when Discord reports a
// creator id that matches the bot. Absent or foreign creator ids are NOT ours.
function isOwnedByBot(client, rule) {
  if (!rule) return false;
  const creator = rule.creatorId == null ? "" : String(rule.creatorId);
  const me = String(client?.user?.id ?? "");
  return creator !== "" && me !== "" && creator === me;
}

// Resolves whether Baaz already owns a rule. A persisted rule id is only a
// lookup HINT: it is trusted only when the referenced rule still verifies as
// created by this bot. Otherwise we fall back to a verified creator id +
// exact name match. Any same-named rule we cannot verify is returned as
// `conflict` and must be left untouched (never deleted, never duplicated).
function findOwnedRule(rules, client, name, storedId) {
  if (!rules) return { rule: null, conflict: null };
  if (storedId) {
    const byId = rules.get(storedId);
    if (byId && isOwnedByBot(client, byId)) return { rule: byId, conflict: null };
  }
  let conflict = null;
  for (const r of rules.values()) {
    if (r.name !== name) continue;
    if (isOwnedByBot(client, r)) return { rule: r, conflict: null };
    if (!conflict) conflict = r;
  }
  return { rule: null, conflict };
}

// True when a rule id is one Baaz recorded for itself (the default-rule map, the
// Words rule or the Mention Spam rule). Ids are HINTS, never proof of ownership:
// this is only used to decide whether Discord's own alert already covers an
// incident, never to justify a create/edit/delete.
function isBaazManagedRuleId(doc, ruleId) {
  if (!doc || !ruleId) return false;
  const id = String(ruleId);
  if (doc.nativeWordsRuleId && String(doc.nativeWordsRuleId) === id) return true;
  if (doc.nativeMentionsRuleId && String(doc.nativeMentionsRuleId) === id) return true;
  return Object.values(doc.nativeRuleIds || {}).some((v) => v && String(v) === id);
}

// Baaz-managed rules also ask Discord to post its OWN alert into the guild's
// automod log channel whenever one is configured and resolvable (see
// alertAction below). Discord delivers that alert without the bot, so native
// enforcement stays auditable while the process is offline; the gateway listener
// defers to it instead of writing a second entry for the same incident.

// ---- native rule catalogue + structured helpers ----
const BAAZ_RULE_PREFIX = "Baaz · ";
const AUTO_MOD_BADGE_FLAG = 1 << 6; // ApplicationFlags.APPLICATION_AUTO_MODERATION_RULE_CREATE_BADGE
const MAX_EXEMPT_ROLES = 20;
const MAX_EXEMPT_CHANNELS = 50;

// CORE = low-false-positive abuse prevention (created by opt-in / backfill).
// EXTENDED = opinionated keyword-preset filtering (opt-in only).
// Per-guild Discord caps respected: SPAM 1, MENTION_SPAM 1, KEYWORD_PRESET 1.
// Single source of truth for the Mention Spam trigger metadata. Both
// ensureNativeDefaults (create) and syncNativeRules (update) read this so the
// two paths can never silently drift. Limit 5 mirrors the custom engine, which
// flags a message once it exceeds 5 user/role mentions.
const MENTION_SPAM_METADATA = { mentionTotalLimit: 5, mentionRaidProtectionEnabled: true };

const NATIVE_CORE_RULES = [
  {
    key: "spam",
    name: "Baaz · Spam",
    triggerType: AutoModerationRuleTriggerType.Spam,
    block: true,
  },
  {
    key: "mentions",
    name: MENTIONS_RULE,
    triggerType: AutoModerationRuleTriggerType.MentionSpam,
    triggerMetadata: { ...MENTION_SPAM_METADATA },
    block: true,
  },
];
const NATIVE_EXTENDED_RULES = [
  {
    key: "profanity",
    name: "Baaz · Profanity",
    triggerType: AutoModerationRuleTriggerType.KeywordPreset,
    triggerMetadata: { presets: [AutoModerationRuleKeywordPresetType.Profanity] },
    block: true,
    customMessage: "Please keep the language clean here.",
  },
];
const NATIVE_ALL_RULES = [...NATIVE_CORE_RULES, ...NATIVE_EXTENDED_RULES];

// Reverse lookup so a rule-scoped failure (reported by display name) can be
// shown with its stable key ("spam", "mentions", "profanity", "words").
const RULE_KEY_BY_NAME = new Map([
  ...NATIVE_ALL_RULES.map((def) => [def.name, def.key]),
  [WORDS_RULE, "words"],
]);

// Discord per-guild caps by trigger type (counts all rules, ours or not).
const TRIGGER_CAPS = {
  [AutoModerationRuleTriggerType.Keyword]: 6,
  [AutoModerationRuleTriggerType.Spam]: 1,
  [AutoModerationRuleTriggerType.KeywordPreset]: 1,
  [AutoModerationRuleTriggerType.MentionSpam]: 1,
  [AutoModerationRuleTriggerType.MemberProfile]: 1,
};

function countByTrigger(rules) {
  const counts = new Map();
  if (rules) for (const r of rules.values()) counts.set(r.triggerType, (counts.get(r.triggerType) || 0) + 1);
  return counts;
}

// Sanitised view of Discord's nested validation map (`err.rawError.errors`, e.g.
// `{ exempt_roles: { "0": { _errors: [{ code, message }] } } }`). Only field
// PATHS and Discord's own validation text are kept — never the request body,
// headers, tokens or any guild/user content. Absent, malformed or unexpectedly
// shaped structures yield an empty list, and a hard cap makes the output bounded.
const MAX_FIELD_ERRORS = 5;
const MAX_FIELD_MESSAGE = 120;
const MAX_FIELD_PATH = 100;
const MAX_FIELD_DEPTH = 6;

function clipText(value, max) {
  return String(value).replace(/\s+/g, " ").trim().slice(0, max);
}

function sanitizeFieldErrors(raw) {
  const out = [];
  if (!raw || typeof raw !== "object") return out;
  const walk = (node, path, depth) => {
    if (out.length >= MAX_FIELD_ERRORS) return;
    if (depth > MAX_FIELD_DEPTH || !node || typeof node !== "object") return;
    const errors = node._errors;
    if (Array.isArray(errors)) {
      for (const entry of errors) {
        if (out.length >= MAX_FIELD_ERRORS) break;
        if (!entry || typeof entry !== "object") continue;
        const code = entry.code;
        out.push({
          path: clipText(path || "(root)", MAX_FIELD_PATH),
          message: entry.message == null ? "" : clipText(entry.message, MAX_FIELD_MESSAGE),
          code: typeof code === "string" || typeof code === "number" ? clipText(code, 40) : null,
        });
      }
      return;
    }
    for (const key of Object.keys(node)) {
      if (out.length >= MAX_FIELD_ERRORS) break;
      walk(node[key], path ? `${path}.${key}` : key, depth + 1);
    }
  };
  try { walk(raw, "", 0); } catch { return []; }
  return out;
}

// Normalises a discord.js / Discord API error into a stable reason so callers
// can report failures instead of swallowing them. Classification is unchanged;
// the sanitized diagnostics (HTTP status, error class, field validation) are
// additive so a rejected payload can be identified instead of collapsing to the
// coarse `invalid-payload` bucket.
function classifyNativeError(err) {
  const code = err?.code ?? err?.status ?? null;
  const status = err?.status ?? null;
  const name = err?.name == null ? null : clipText(err.name, 60);
  const message = String(err?.message || err || "unknown").split("\n")[0].slice(0, 160);
  const low = message.toLowerCase();
  let reason = "api-error";
  if (code === 50013 || low.includes("missing permission")) reason = "no-permission";
  else if (code === 50035 || low.includes("invalid")) reason = "invalid-payload";
  else if (code === 429 || low.includes("rate limit")) reason = "rate-limited";
  else if ((code >= 30042 && code <= 30046) || low.includes("maximum number of")) reason = "rule-limit";
  return { code, status, name, reason, message, fieldErrors: sanitizeFieldErrors(err?.rawError?.errors) };
}

// A database write failure is a PERSISTENCE failure. The model layer throws a
// plain Error for these, which classifyNativeError() would otherwise label a
// generic Discord "api-error" — misreporting a local database problem as a
// remote API problem. Kept separate so the two can never be confused, and the
// original driver name is preserved for diagnostics.
function classifyPersistenceError(err) {
  const base = classifyNativeError(err);
  const name = err?.name ? String(err.name) : "";
  return {
    type: "persistence",
    reason: "db-error",
    code: base.code,
    driver: name && name !== "Error" ? name : null,
    message: base.message,
  };
}

// ---- per-guild serialization of native-rule mutations (single process) ----
// Two overlapping command executions inside ONE process (two admins configuring
// at once, a backfill sweep racing a config change) could each read an empty rule
// list and each create their own copy of the same rule. Chaining the mutating
// operations per guild makes the later one start only after the earlier one has
// finished, so it sees the earlier one's rules and reports them as existing.
//
// LIMITS, stated plainly rather than claimed away: this is an in-memory guard
// for a single process. It cannot coordinate across shards, cluster workers or
// bot restarts, and it is not a distributed lock. Cross-process exclusion would
// need a durable lock (a database lease document), which is deliberately NOT
// added here. Discord's per-trigger-type rule cap bounds any duplication this
// cannot prevent, and ensureNativeDefaults re-reads the rules after an uncertain
// create so a restart mid-create does not leave a duplicate behind.
const guildLocks = new Map();
function withGuildLock(guildId, fn) {
  const key = String(guildId ?? "unknown");
  const prev = guildLocks.get(key) || Promise.resolve();
  // Run after the previous holder whether it succeeded or failed; the stored
  // chain never rejects, so one failure can never poison the queue.
  const run = prev.then(() => fn(), () => fn());
  const tail = run.then(() => {}, () => {});
  guildLocks.set(key, tail);
  tail.then(() => { if (guildLocks.get(key) === tail) guildLocks.delete(key); });
  return run;
}

// Roles with Manage Server are exempted from native rules, mirroring the
// custom engine's admin exemption (native rules can only exempt by role). Every
// matching role is collected — the plan applies Discord's cap and reports the
// overflow, so a role that cannot be applied is counted instead of vanishing.
function adminRoleIds(guild, limit = Infinity) {
  const out = [];
  if (limit <= 0) return out;
  for (const role of guild?.roles?.cache?.values?.() || []) {
    if (out.length >= limit) break;
    if (role?.permissions?.has(PermissionsBitField.Flags.ManageGuild)) out.push(role.id);
  }
  return out;
}

// ---- exemption policy (single source of truth) ----
// The custom engine (exempt()) ignores a message when the author is in
// bypassUsers, or the channel is in ignoredChannels, or one of the author's roles
// is in ignoredRoles, or the author has Manage Server.
// Native rules can only exempt by ROLE and CHANNEL (Discord caps: 20 / 50), so:
//   * Manage-Server roles come FIRST, so a long ignoredRoles list can never
//     starve the admin exemption the custom engine always guarantees;
//   * configured ignoredRoles / ignoredChannels follow, then are capped;
//   * user exemptions (bypassUsers) have no native equivalent at all and are
//     reported as unrepresentable instead of silently disappearing.
function nativeExemptionPlan(doc, guild) {
  const ignoredRoles = (doc?.ignoredRoles || []).filter((id) => guild.roles.cache.has(id));
  const ignoredChannels = (doc?.ignoredChannels || []).filter((id) => guild.channels.cache.has(id));
  const roles = [...new Set([...adminRoleIds(guild), ...ignoredRoles])];
  const channels = [...new Set(ignoredChannels)];
  const exemptRoles = roles.slice(0, MAX_EXEMPT_ROLES);
  const exemptChannels = channels.slice(0, MAX_EXEMPT_CHANNELS);
  return {
    exemptRoles,
    exemptChannels,
    droppedRoles: Math.max(0, roles.length - exemptRoles.length),
    droppedChannels: Math.max(0, channels.length - exemptChannels.length),
    unrepresentableUsers: (doc?.bypassUsers || []).filter(Boolean),
  };
}

function nativeExemptions(doc, guild) {
  const { exemptRoles, exemptChannels } = nativeExemptionPlan(doc, guild);
  return { exemptRoles, exemptChannels };
}

// The server owner implicitly holds every permission, so the custom engine
// always exempts them — but Discord's native rules can only exempt ROLES, and
// "owner" is not a role. Administrators are covered because a role carrying
// ADMINISTRATOR satisfies `permissions.has(ManageGuild)` (discord.js checks the
// admin bit), so such a role is already in adminRoleIds; the owner is not, unless
// they happen to hold one. Reported only when the bot can actually see the
// owner's roles and none is exempt — an uncached owner is unknown, never claimed.
function ownerNotExempt(guild, exemptRoles) {
  const ownerId = guild?.ownerId;
  if (!ownerId) return false;
  const roles = guild?.members?.cache?.get?.(ownerId)?.roles?.cache;
  if (!roles || typeof roles.values !== "function") return false;
  const ids = [...roles.values()].map((r) => (r && r.id) || null).filter(Boolean);
  if (!ids.length) return false;
  return !ids.some((id) => exemptRoles.includes(id));
}

// Describes the configured exemptions Discord's native rules cannot apply, so a
// moderator is told instead of assuming one exemption covers every layer.
function describeNativeExemptionGaps(doc, guild) {
  const plan = nativeExemptionPlan(doc, guild);
  const parts = [];
  if (plan.droppedRoles) parts.push(`${plan.droppedRoles} role(s) beyond Discord's ${MAX_EXEMPT_ROLES}-role cap`);
  if (plan.droppedChannels) parts.push(`${plan.droppedChannels} channel(s) beyond Discord's ${MAX_EXEMPT_CHANNELS}-channel cap`);
  if (plan.unrepresentableUsers.length) {
    parts.push(`${plan.unrepresentableUsers.length} user exemption(s) — native rules can only exempt roles and channels`);
  }
  if (ownerNotExempt(guild, plan.exemptRoles)) {
    parts.push("the server owner holds no exempt role — native rules can only exempt roles");
  }
  return parts.length ? ` Native exemptions not applied: ${parts.join("; ")}.` : "";
}

// Every Baaz-managed native rule carries BLOCK_MESSAGE — the actual enforcement
// — and, when the guild has a usable automod log channel, Discord's own
// SEND_ALERT_MESSAGE copy of the incident into it. The alert is what makes an
// enforcement auditable while the bot is offline, so it is preferred over the
// gateway listener's richer entry whenever it exists: the listener
// (src/events/automodNativeLog.js) skips an incident Discord already logged, so
// an incident is never recorded twice. With no resolvable channel the rule is
// block-only and the listener logs it instead.
function alertAction(doc, guild) {
  const channelId = doc?.logChannelId;
  if (!channelId) return [];
  // Only attach a channel Discord will accept. An uncached (deleted or
  // unreadable) channel id would make the whole create/edit fail with 50035 —
  // losing the block itself. An alert preference must never break enforcement.
  if (!guild?.channels?.cache?.has?.(channelId)) return [];
  // discord.js serializes the alert channel from `metadata.channel` (a
  // GuildTextChannelResolvable) into the REST `channel_id`; `metadata.channelId`
  // — the name it uses when READING a rule back — is silently dropped on write,
  // so Discord rejects the create/edit with 50035 "channel_id: This field is
  // required". Pass the resolvable under `channel`.
  return [{ type: AutoModerationActionType.SendAlertMessage, metadata: { channel: String(channelId) } }];
}

function nativeActions(def, doc, guild) {
  const metadata = def?.customMessage ? { customMessage: String(def.customMessage).slice(0, 150) } : {};
  return [
    { type: AutoModerationActionType.BlockMessage, metadata },
    ...alertAction(doc, guild),
  ];
}

function buildNativePayload(def, doc, guild) {
  const exempt = nativeExemptions(doc, guild);
  const payload = {
    name: def.name,
    eventType: AutoModerationRuleEventType.MessageSend,
    triggerType: def.triggerType,
    actions: nativeActions(def, doc, guild),
    enabled: true,
    exemptRoles: exempt.exemptRoles,
    exemptChannels: exempt.exemptChannels,
  };
  if (def.triggerMetadata) payload.triggerMetadata = def.triggerMetadata;
  return payload;
}

// Refreshes only the mutable, trigger-agnostic settings of a rule Baaz already
// owns: the alert/actions and the exemption lists (which are valid for every
// trigger type). Trigger metadata is deliberately NOT sent, so trigger-specific
// fields (keyword list, presets, mention limits) are never corrupted. Creates
// nothing and never touches foreign/unverified rules. Returns a status string.
async function syncDefaultRuleSettings(client, guild, rules, doc, def) {
  const { rule: existing, conflict } = findOwnedRule(rules, client, def.name, doc?.nativeRuleIds?.[def.key]);
  if (conflict) return "name-conflict";
  if (!existing) return "absent"; // creation belongs to opt-in / backfill only
  if (!isOwnedByBot(client, existing)) return "unverified";
  const exempt = nativeExemptions(doc, guild);
  try {
    await existing.edit({
      actions: nativeActions(def, doc, guild),
      exemptRoles: exempt.exemptRoles,
      exemptChannels: exempt.exemptChannels,
    });
    return "synced";
  } catch (err) {
    return `error:${classifyNativeError(err).reason}`;
  }
}

// Lists the native rules this bot owns in a guild. Returns `null` when the rule
// list could not be fetched (the true state is unknown), so callers can tell
// "none found" apart from "could not check" — never an empty array for both.
async function listGuildNativeRules(client, guild) {
  const rules = await fetchNativeRules(guild);
  if (!rules) return null;
  const out = [];
  for (const rule of rules.values()) {
    if (isOwnedByBot(client, rule)) {
      out.push({ id: rule.id, name: rule.name, enabled: rule.enabled, triggerType: rule.triggerType });
    }
  }
  return out;
}

// A create whose outcome is uncertain (socket reset, timeout, an unparseable
// response) may still have succeeded on Discord's side. Never assume it failed
// and never create a second copy: re-read the guild's rules and adopt a
// same-named rule this bot owns. Foreign rules are left alone, and a failed
// re-read returns null (report the failure) rather than guessing.
async function recoverCreatedRule(client, guild, name) {
  const rules = await fetchNativeRules(guild);
  if (!rules) return null;
  for (const rule of rules.values()) {
    if (rule?.name === name && isOwnedByBot(client, rule)) return rule;
  }
  return null;
}

// Idempotent: creates only missing native rules, matched by stored id then by
// name + creator id — repeated setup or restarts never duplicate them.
// opts: { extended=false, dryRun=false, force=false, persist=true, deleteStale=false }
async function ensureNativeDefaults(client, guild, opts = {}) {
  const { extended = false, dryRun = false, force = false, persist = true, deleteStale = false } = opts;
  const out = {
    guildId: guild?.id ?? null,
    guildName: guild?.name ?? null,
    ok: true,
    reason: null,
    capable: nativeCapable(guild),
    created: [],
    wouldCreate: [],
    wouldFail: [],
    existing: [],
    // Rules adopted after an uncertain create outcome (Discord accepted the
    // create but the response never arrived): reported separately so "created" is
    // only ever claimed for a create we actually saw succeed.
    recovered: [],
    conflicts: [],
    deleted: [],
    skipped: [],
    errors: [],
    // Persistence outcome, tracked separately from rule creation so a created
    // rule is never presented as a recorded opt-in (and vice versa).
    persisted: false,
    persistError: null,
  };
  if (!guild?.id || typeof guild.autoModerationRules?.fetch !== "function") {
    out.ok = false;
    out.reason = "unsupported-guild";
    return out;
  }

  let doc = null;
  try { doc = await Automod.findOne({ guildId: guild.id }); }
  catch (err) { out.ok = false; out.reason = "db-error"; out.errors.push(classifyPersistenceError(err)); return out; }

  if (doc?.nativeOptOut === true && !force) { out.ok = false; out.reason = "opted-out"; return out; }

  if (!(await nativeCapableAsync(guild))) {
    out.capable = false;
    out.ok = false;
    out.reason = "no-permission";
    out.skipped.push("all:no-permission");
    return out;
  }
  out.capable = true;

  let rules = await fetchNativeRules(guild);
  if (!rules) {
    out.ok = false;
    out.reason = "fetch-failed";
    out.errors.push({ reason: "fetch-failed" });
    return out;
  }

  if (!doc && persist && !dryRun) {
    try { doc = await getOrCreate(guild.id); }
    catch (err) { out.errors.push(classifyPersistenceError(err)); }
  }

  const defs = extended ? NATIVE_ALL_RULES : NATIVE_CORE_RULES;
  const triggerCounts = countByTrigger(rules);

  for (const def of defs) {
    const storedId = doc?.nativeRuleIds?.[def.key] || null;
    const { rule: existing, conflict } = findOwnedRule(rules, client, def.name, storedId);
    if (existing) {
      out.existing.push(def.name);
      if (doc && storedId !== existing.id) {
        doc.nativeRuleIds = { ...(doc.nativeRuleIds || {}), [def.key]: existing.id };
      }
      continue;
    }
    if (conflict) {
      // A same-named rule we cannot verify as ours — never touch or duplicate it.
      out.conflicts.push({ rule: def.name, existingId: conflict.id });
      out.skipped.push(`${def.key}:name-conflict`);
      continue;
    }

    // Per-trigger capacity check (accurate in both dry-run and live).
    const cap = TRIGGER_CAPS[def.triggerType];
    const used = triggerCounts.get(def.triggerType) || 0;
    if (typeof cap === "number" && used >= cap) {
      if (dryRun) out.wouldFail.push(def.name);
      out.skipped.push(`${def.key}:rule-limit`);
      continue;
    }

    if (dryRun) {
      out.wouldCreate.push(def.name);
      triggerCounts.set(def.triggerType, used + 1);
      continue;
    }
    try {
      const rule = await guild.autoModerationRules.create(buildNativePayload(def, doc, guild));
      out.created.push(def.name);
      triggerCounts.set(def.triggerType, used + 1);
      if (doc && rule?.id) doc.nativeRuleIds = { ...(doc.nativeRuleIds || {}), [def.key]: rule.id };
    } catch (err) {
      const info = classifyNativeError(err);
      // "api-error" is the unknown bucket: Discord may have carried the create
      // out before the response was lost. Re-read the rules and adopt a
      // same-named rule this bot owns, rather than leaving a duplicate behind for
      // the next run. A documented rejection (missing permission, invalid
      // payload, trigger cap) created nothing, so it is reported without a
      // speculative re-read, and a failed re-read is never read as "no rule".
      const recovered = info.reason === "api-error"
        ? await recoverCreatedRule(client, guild, def.name)
        : null;
      if (recovered) {
        out.recovered.push(def.name);
        triggerCounts.set(def.triggerType, used + 1);
        if (doc && recovered.id) doc.nativeRuleIds = { ...(doc.nativeRuleIds || {}), [def.key]: recovered.id };
        continue;
      }
      out.errors.push({ rule: def.name, ...info });
      out.skipped.push(`${def.key}:${info.reason}`);
      if (info.reason === "no-permission") { out.ok = false; out.reason = "no-permission"; break; }
    }
  }

  if (deleteStale && !extended && !dryRun) {
    for (const def of NATIVE_EXTENDED_RULES) {
      const { rule: existing } = findOwnedRule(rules, client, def.name, doc?.nativeRuleIds?.[def.key]);
      if (!existing) continue; // never delete foreign / unverified same-named rules
      try {
        await existing.delete("Baaz automod: extended rules off");
        out.deleted.push(def.name);
        if (doc) { const map = { ...(doc.nativeRuleIds || {}) }; delete map[def.key]; doc.nativeRuleIds = map; }
      } catch (err) { out.errors.push({ rule: def.name, ...classifyNativeError(err) }); }
    }
  }

  // Persistence is reported separately from rule creation, exactly like
  // deleteNativeDefaults: rules created on Discord that could not be recorded
  // must never be presented as a recorded opt-in.
  if (!dryRun && persist) {
    if (doc) {
      // Recovered rules are provisioned defaults too: they exist on Discord and
      // their ids are recorded, so they count for both the opt-in and the
      // "native rules are wanted" flag the config sync reads.
      const provisioned = out.created.length + out.existing.length + out.recovered.length;
      if (provisioned > 0) doc.nativeOptOut = false;
      doc.nativeDefaultRules = provisioned > 0;
      try {
        await doc.save();
        out.persisted = true;
      } catch (err) {
        out.persistError = classifyPersistenceError(err);
        out.errors.push(out.persistError);
      }
    } else {
      // Rules may have been created, but the opt-in was not written anywhere.
      out.persistError = { type: "persistence", reason: "db-error", code: null, driver: null, message: "could not load or create the automod config" };
      out.errors.push({ ...out.persistError });
    }
  }
  return out;
}

// Removes every native rule this feature manages in the guild — the opt-in
// defaults plus the config-driven Words rule — and records an opt-out so a
// later sync/backfill respects it. Ownership is verified before each deletion;
// foreign/unverified rules are reported as conflicts and left untouched. This
// is the implementation behind `automod native off` (all managed rules), not a
// defaults-only subset.
async function deleteNativeDefaults(client, guild) {
  // `errors` is the union of both failure kinds, kept for backwards
  // compatibility, but the two are tracked separately so callers never
  // mislabel a database-save failure as a rule-deletion failure:
  //   - deletionErrors: a rule removal actually failed (rule name known)
  //   - persistError:   the opt-out could not be durably saved
  //   - persisted:      the opt-out was successfully written to the database
  const out = {
    ok: true,
    reason: null,
    capable: false,
    fetchFailed: false,
    deleted: [],
    conflicts: [],
    errors: [],
    deletionErrors: [],
    persistError: null,
    persisted: false,
    failed: 0,
  };
  if (!guild?.id) { out.ok = false; out.reason = "unsupported-guild"; return out; }
  out.capable = await nativeCapableAsync(guild);
  if (!out.capable) { out.ok = false; out.reason = "no-permission"; return out; }
  const rules = await fetchNativeRules(guild);
  // A null rule list means the fetch failed — the real rule state is unknown.
  // Never treat that as "no rules present", never claim cleanup succeeded, and
  // never attempt deletions against an unavailable list. Persisting the opt-out
  // is still attempted and reported separately below.
  const fetchFailed = !rules;
  out.fetchFailed = fetchFailed;
  if (fetchFailed) out.reason = "fetch-failed";
  let doc = null;
  try { doc = await Automod.findOne({ guildId: guild.id }); } catch { doc = null; }

  // NATIVE_ALL_RULES + the Words rule (tracked by nativeWordsRuleId, not
  // nativeRuleIds). Every target resolves through findOwnedRule, so a name or
  // stored id alone can never justify a deletion.
  const targets = [
    ...NATIVE_ALL_RULES.map((def) => ({ name: def.name, storedId: doc?.nativeRuleIds?.[def.key] })),
    { name: WORDS_RULE, storedId: doc?.nativeWordsRuleId },
  ];

  if (!fetchFailed) {
    for (const target of targets) {
      const { rule: existing, conflict } = findOwnedRule(rules, client, target.name, target.storedId);
      if (conflict) { out.conflicts.push({ rule: target.name, existingId: conflict.id }); continue; }
      if (!existing) continue; // never delete foreign / unverified same-named rules
      try { await existing.delete("Baaz automod: native defaults off"); out.deleted.push(target.name); }
      catch (err) {
        const info = classifyNativeError(err);
        out.deletionErrors.push({ rule: target.name, ...info });
        out.errors.push({ rule: target.name, ...info });
      }
    }
  }

  // Persist the opt-out. A missing document is recreated via the shared helper
  // (whose own save failure is retried below) so the opt-out is durably
  // recorded whenever the database allows it. If it cannot be saved, the
  // failure is reported honestly instead of claiming the opt-out succeeded.
  if (!doc) {
    try { doc = await getOrCreate(guild.id); } catch { doc = null; }
  }
  if (doc) {
    doc.nativeOptOut = true;
    doc.nativeDefaultRules = false;
    // The recorded ids are cleared only when every ATTEMPTED removal is
    // confirmed: the rule list was readable and no deletion failed. A surviving
    // owned rule stays recorded, so a later command still recognises it instead
    // of a forgotten id quietly losing track of a rule still enforcing on
    // Discord. A same-named rule we deliberately left untouched is a reported
    // conflict, not one of our deletions, so it does not block this. Ownership is
    // re-verified on every use, so a stale id can never justify a delete on its own.
    const cleanupComplete = !fetchFailed && out.deletionErrors.length === 0;
    if (cleanupComplete) {
      doc.nativeRuleIds = {};
      doc.nativeWordsRuleId = null;
      doc.nativeMentionsRuleId = null;
    }
    try {
      await doc.save();
      out.persisted = true;
    } catch (err) {
      const info = classifyPersistenceError(err);
      out.persistError = info;
      out.errors.push({ ...info });
    }
  } else {
    // No document could be obtained or created at all — the opt-out was not
    // written anywhere. Never report this as a recorded opt-out.
    out.persistError = { type: "persistence", reason: "db-error", code: null, driver: null, message: "could not load or create the automod config" };
    out.errors.push({ ...out.persistError });
  }

  // `failed` counts rule-deletion failures only. Persistence failures are
  // tracked separately via `persisted`/`persistError`; an unavailable rule list
  // (fetchFailed) also forces an incomplete overall outcome.
  out.failed = out.deletionErrors.length;
  out.ok = !fetchFailed && out.failed === 0 && out.persisted;
  return out;
}

// Counts BAAZ-owned native rules across every guild the bot can inspect and
// reports guilds it could not check separately — never claims a global total.
async function countNativeRules(client, opts = {}) {
  const { limit = 0, fetch = true, pause = 250 } = opts;
  const res = {
    total: 0,
    guildsWithRules: 0,
    checked: 0,
    guildsConsidered: 0,
    rules: [],
    skipped: [],
    inaccessible: [],
    truncated: false,
    complete: true,
  };
  let guilds = [...client.guilds.cache.values()];
  if (limit > 0 && guilds.length > limit) { guilds = guilds.slice(0, limit); res.truncated = true; }
  res.guildsConsidered = guilds.length;

  for (const guild of guilds) {
    if (!(await nativeCapableAsync(guild))) { res.skipped.push({ id: guild.id, name: guild.name, reason: "no-permission" }); continue; }
    const rules = fetch ? await fetchNativeRules(guild) : guild.autoModerationRules?.cache ?? null;
    if (!rules) { res.inaccessible.push({ id: guild.id, name: guild.name, reason: "fetch-failed" }); continue; }
    res.checked++;
    let owned = 0;
    for (const rule of rules.values()) {
      if (!isOwnedByBot(client, rule)) continue;
      owned++;
      res.rules.push({ guildId: guild.id, guildName: guild.name, ruleId: rule.id, name: rule.name, enabled: rule.enabled, triggerType: rule.triggerType });
    }
    res.total += owned;
    if (owned) res.guildsWithRules++;
    if (pause) await sleep(pause);
  }
  res.complete = !res.truncated && res.skipped.length === 0 && res.inaccessible.length === 0;
  return res;
}

// Reads (never writes/PATCHes) the application AutoMod badge flag. Discord
// awards the flag server-side once enough AutoMod rules have been created.
async function getBadgeFlag(client, opts = {}) {
  try {
    if (!client?.application) return { known: false, reason: "no-application-data" };
    if (opts.refresh && typeof client.application.fetch === "function") {
      await client.application.fetch().catch(() => {});
    }
    const flags = client.application.flags;
    const bitfield = typeof flags?.bitfield === "number" ? flags.bitfield : Number(flags) || 0;
    return { known: true, bitfield, flag: AUTO_MOD_BADGE_FLAG, hasBadge: (bitfield & AUTO_MOD_BADGE_FLAG) === AUTO_MOD_BADGE_FLAG };
  } catch (err) { return { known: false, reason: classifyNativeError(err).message }; }
}

// Mirrors Baaz config into native rules. Returns a status object for
// user-facing replies: words / mentions / defaults, each "live", "deleted" or
// "skipped:<reason>". Never creates or edits anything while the guild is opted
// out (only the explicit force path in ensureNativeDefaults re-opts-in).
async function syncNativeRules(client, guild) {
  const out = { words: "skipped:off", mentions: "skipped:off", defaults: "skipped:off" };
  let doc = null;
  try {
    doc = await Automod.findOne({ guildId: guild.id });
  } catch { return out; }
  if (!(await nativeCapableAsync(guild))) {
    out.words = "skipped:no-permission";
    out.mentions = "skipped:no-permission";
    out.defaults = "skipped:no-permission";
    return out;
  }
  // Durable opt-out: a normal configuration command must never resurrect native
  // rules after `automod native off`. Only an explicit force re-opts-in.
  if (doc?.nativeOptOut === true) {
    out.words = "skipped:opted-out";
    out.mentions = "skipped:opted-out";
    out.defaults = "skipped:opted-out";
    return out;
  }
  let rules = await fetchNativeRules(guild);
  // A null result means the rule fetch failed — the real rule state is unknown.
  // Never create/edit/delete against an unavailable list (treating it as empty
  // could duplicate existing rules); report the sync as incomplete instead.
  if (!rules) {
    out.words = "skipped:fetch-failed";
    out.mentions = "skipped:fetch-failed";
    out.defaults = "skipped:fetch-failed";
    return out;
  }
  // Words rule.
  try {
    const wantWords = !!(nativeWanted(doc) && doc.events?.words !== false && doc.words?.length);
    const { rule: existing, conflict } = findOwnedRule(rules, client, WORDS_RULE, doc?.nativeWordsRuleId);
    if (!wantWords) {
      // Never report "deleted" for a removal that failed: the rule would still be
      // enforcing while the reply claims it is gone.
      if (!existing) {
        out.words = "deleted";
      } else {
        try {
          await existing.delete("Baaz automod: words off/empty");
          out.words = "deleted";
        } catch (err) {
          out.words = `skipped:${classifyNativeError(err).reason}`;
        }
      }
      // Only forget the stored id once the rule is actually gone.
      if (out.words === "deleted" && doc && doc.nativeWordsRuleId) {
        doc.nativeWordsRuleId = null;
        await doc.save().catch(() => {});
      }
    } else if (conflict) {
      out.words = "skipped:name-conflict";
    } else {
      const keywords = [...new Set(doc.words.map((w) => String(w).toLowerCase()))]
        .filter((w) => w && w.length <= 60).slice(0, 200);
      // Same exemption policy as every other native rule (Manage-Server roles
      // merged and the role/channel caps applied) — see nativeExemptionPlan.
      const wordsExempt = nativeExemptions(doc, guild);
      const payload = {
        name: WORDS_RULE,
        eventType: AutoModerationRuleEventType.MessageSend,
        triggerType: AutoModerationRuleTriggerType.Keyword,
        triggerMetadata: { keywordFilter: keywords },
        actions: nativeActions({}, doc, guild),
        enabled: true,
        exemptRoles: wordsExempt.exemptRoles,
        exemptChannels: wordsExempt.exemptChannels,
      };
      let rule = existing;
      let failure = null;
      let createAllowed = !existing;
      if (existing) {
        try {
          rule = await existing.edit(payload);
        } catch (err) {
          rule = null;
          // An edit failure must never fall through to a create: that would leave
          // two same-purpose rules, one of them stale. Re-read the real state and
          // recreate only when the rule is verifiably gone; otherwise report the
          // failure (an unverifiable state creates nothing).
          const now = await fetchNativeRules(guild);
          createAllowed = !!now && !findOwnedRule(now, client, WORDS_RULE, doc?.nativeWordsRuleId).rule;
          if (!createAllowed) failure = `skipped:${classifyNativeError(err).reason}`;
        }
      }
      if (createAllowed) {
        rule = await guild.autoModerationRules.create(payload).catch((err) => {
          failure = `skipped:${classifyNativeError(err).reason}`;
          return null;
        });
      }
      if (failure) {
        out.words = failure;
      } else if (rule?.id) {
        if (doc.nativeWordsRuleId !== rule.id) { doc.nativeWordsRuleId = rule.id; await doc.save().catch(() => {}); }
        out.words = "live";
      } else {
        out.words = "skipped:api-error";
      }
    }
  } catch (err) {
    out.words = `skipped:${String(err?.message || err).slice(0, 60)}`;
  }

  // Mention-spam preset rule.
  try {
    const wantMentions = !!(nativeWanted(doc) && doc.events?.mentions !== false);
    // Refresh the list so a rule created moments ago (by this or another
    // command) is seen. If the refresh fails the true state is unknown: never
    // create/edit/delete against it — otherwise the capacity check could let us
    // attempt a duplicate rule and only fail on Discord's per-trigger limit.
    rules = await fetchNativeRules(guild);
    if (!rules) { out.mentions = "skipped:fetch-failed"; return out; }
    const { rule: existing, conflict } = findOwnedRule(rules, client, MENTIONS_RULE, doc?.nativeMentionsRuleId);
    if (!wantMentions) {
      // Same rule as the Words branch: a failed removal is never reported as a
      // completed one.
      if (!existing) {
        out.mentions = "deleted";
      } else {
        try {
          await existing.delete("Baaz automod: mentions off");
          out.mentions = "deleted";
        } catch (err) {
          out.mentions = `skipped:${classifyNativeError(err).reason}`;
        }
      }
      if (out.mentions === "deleted" && doc && doc.nativeMentionsRuleId) {
        doc.nativeMentionsRuleId = null;
        await doc.save().catch(() => {});
      }
    } else if (conflict) {
      out.mentions = "skipped:name-conflict";
    } else {
      const mentionsExempt = nativeExemptions(doc, guild);
      const payload = {
        name: MENTIONS_RULE,
        eventType: AutoModerationRuleEventType.MessageSend,
        triggerType: AutoModerationRuleTriggerType.MentionSpam,
        triggerMetadata: { ...MENTION_SPAM_METADATA },
        actions: nativeActions({}, doc, guild),
        enabled: true,
        exemptRoles: mentionsExempt.exemptRoles,
        exemptChannels: mentionsExempt.exemptChannels,
      };
      let rule = existing;
      let failure = null;
      let createAllowed = !existing;
      if (existing) {
        try {
          rule = await existing.edit(payload);
        } catch (err) {
          rule = null;
          // Same guard as the Words rule: a failed edit is never converted into a
          // second copy. Recreate only a verifiably absent rule.
          const now = await fetchNativeRules(guild);
          createAllowed = !!now && !findOwnedRule(now, client, MENTIONS_RULE, doc?.nativeMentionsRuleId).rule;
          if (!createAllowed) failure = `skipped:${classifyNativeError(err).reason}`;
        }
      }
      if (createAllowed) {
        rule = await guild.autoModerationRules.create(payload).catch((err) => {
          failure = `skipped:${classifyNativeError(err).reason}`;
          return null;
        });
      }
      if (failure) {
        out.mentions = failure;
      } else if (rule?.id) {
        if (doc.nativeMentionsRuleId !== rule.id) { doc.nativeMentionsRuleId = rule.id; await doc.save().catch(() => {}); }
        out.mentions = "live";
      } else {
        out.mentions = "skipped:api-error";
      }
    }
  } catch (err) {
    out.mentions = `skipped:${String(err?.message || err).slice(0, 60)}`;
  }

  // Refresh mutable settings (exemptions) on the Baaz-owned default rules that
  // already exist (Spam, Profanity). Creation stays with opt-in/backfill, and
  // trigger metadata is never resent here, so each rule only receives fields
  // valid for its trigger type. "mentions" is handled
  // above and excluded to avoid double work.
  if (doc) {
    try {
      rules = await fetchNativeRules(guild);
      const targets = [...NATIVE_CORE_RULES, ...NATIVE_EXTENDED_RULES].filter((d) => d.key !== "mentions");
      const statuses = [];
      for (const def of targets) {
        statuses.push(`${def.key}:${await syncDefaultRuleSettings(client, guild, rules, doc, def)}`);
      }
      out.defaults = statuses.join(" ");
    } catch (err) {
      out.defaults = `error:${String(err?.message || err).slice(0, 40)}`;
    }
  }
  return out;
}

async function deleteNativeRules(client, guild) {
  const out = { deleted: [], errors: [], conflicts: [], capable: false };
  if (!guild?.id) { out.reason = "unsupported-guild"; return out; }
  out.capable = await nativeCapableAsync(guild);
  const rules = await fetchNativeRules(guild);
  if (!rules) { out.reason = "fetch-failed"; out.errors.push({ reason: "fetch-failed" }); return out; }
  let doc = null;
  try { doc = await Automod.findOne({ guildId: guild.id }); } catch {}
  const storedIds = new Set([
    doc?.nativeWordsRuleId,
    doc?.nativeMentionsRuleId,
    ...Object.values(doc?.nativeRuleIds || {}),
  ].filter(Boolean).map(String));

  for (const rule of rules.values()) {
    // Ownership is verified by creator id alone. Persisted ids and Baaz-style
    // names are hints, never sufficient evidence to delete.
    if (!isOwnedByBot(client, rule)) {
      if (storedIds.has(String(rule.id)) || (rule.name || "").startsWith(BAAZ_RULE_PREFIX)) {
        out.conflicts.push({ rule: rule.name, existingId: rule.id });
      }
      continue;
    }
    try { await rule.delete("Baaz automod reset"); out.deleted.push(rule.name); }
    catch (err) { out.errors.push({ rule: rule.name, ...classifyNativeError(err) }); }
  }
  return out;
}

// ---- user-facing status formatters (pure; used by the automod commands) ----

// A sync sub-status is a "problem" unless it is an expected non-failure value.
function syncStatusProblem(value) {
  if (typeof value !== "string") return false;
  if (["live", "deleted", "synced", "absent", "off"].includes(value)) return false;
  if (["skipped:off", "skipped:opted-out", "skipped:no-permission"].includes(value)) return false;
  if (value === "name-conflict" || value === "unverified") return true;
  return value.startsWith("error") || value.startsWith("skipped:");
}

// Turns a syncNativeRules() result into a short, honest note. Never claims a
// blanket success when a default rule errored, was blocked or was skipped.
function describeNativeSync(native) {
  if (!native) return "";
  if (native.words === "skipped:opted-out" || native.defaults === "skipped:opted-out") {
    return " Native rules are opted out — nothing to re-sync.";
  }
  if (native.words === "skipped:no-permission" || native.defaults === "skipped:no-permission") {
    return " Native rules not synced (need **Manage Server**).";
  }

  const problems = [];
  for (const [label, value] of [["words", native.words], ["mentions", native.mentions]]) {
    if (syncStatusProblem(value)) problems.push(`${label} \`${value}\``);
  }
  const defaults = typeof native.defaults === "string" ? native.defaults : "";
  if (defaults.startsWith("error:")) {
    problems.push(`defaults \`${defaults}\``);
  } else {
    for (const part of defaults.split(" ").filter(Boolean)) {
      const idx = part.indexOf(":");
      const key = idx === -1 ? part : part.slice(0, idx);
      const value = idx === -1 ? "" : part.slice(idx + 1);
      if (syncStatusProblem(value)) problems.push(`${key} \`${value}\``);
    }
  }
  if (problems.length) return ` Native sync incomplete: ${problems.join(", ")}.`;

  const anyLive = native.words === "live" || native.mentions === "live"
    || defaults.split(" ").some((p) => p.endsWith(":synced"));
  return anyLive ? " Native alerts re-synced." : " No native rules active.";
}

// Compact, sanitized per-rule diagnostic for a failed native-rule action. Shows
// the rule key, Discord error code, HTTP status and sanitized field-validation
// details so a rejected payload can be identified — without a request body,
// headers, tokens or guild content. Returns "" when there is nothing to add.
function describeNativeErrorDiagnostics(res) {
  const ruleErrors = (Array.isArray(res?.errors) ? res.errors : []).filter((e) => e && e.rule);
  if (!ruleErrors.length) return "";
  const lines = ruleErrors.map((e) => {
    const key = RULE_KEY_BY_NAME.get(e.rule) || clipText(e.rule, 60);
    const badge = [];
    if (e.code != null) badge.push(`code \`${clipText(e.code, 40)}\``);
    if (e.status != null && e.status !== e.code) badge.push(`HTTP \`${clipText(e.status, 12)}\``);
    if (!badge.length) badge.push(clipText(e.reason || "error", 40));
    const fields = Array.isArray(e.fieldErrors) ? e.fieldErrors : [];
    const detail = fields.length
      ? ` — ${fields.map((f) => {
          const where = f?.path ? `\`${clipText(f.path, MAX_FIELD_PATH)}\`` : "`(unknown field)`";
          if (f?.message) return `${where}: ${clipText(f.message, MAX_FIELD_MESSAGE)}`;
          if (f?.code) return `${where} (${clipText(f.code, 40)})`;
          return where;
        }).join("; ")}`
      : "";
    return `\`${key}\`: ${badge.join(", ")}${detail}`;
  });
  return ` Failed: ${lines.join(" | ")}.`;
}

// Turns an ensureNativeDefaults() result into a short, honest note for the
// `automod enable` reply. Never implies native rules are active when the
// provisioning was skipped, blocked or failed.
function describeNativeProvision(res) {
  if (!res) return "";
  if (res.reason === "opted-out") {
    return " Native rules skipped — this server opted out (use `automod native on` to re-enable them).";
  }
  if (res.reason === "no-permission") {
    return " Native rules not created — I need **Manage Server**.";
  }
  if (res.reason === "fetch-failed") {
    return " Native rules left untouched — the Discord rule fetch failed.";
  }
  if (res.reason === "db-error") {
    return " Native rules left untouched — the automod config could not be read.";
  }
  if (res.reason === "unsupported-guild") {
    return " Native AutoMod is not available in this server.";
  }
  // Generic fallback, deliberately LAST: provisioning can return early
  // (db-error / unsupported-guild) before the bot member is hydrated, so an
  // uncached member must never be misreported as a missing permission.
  if (res.capable === false) {
    return " Native rules not created — I need **Manage Server**.";
  }
  const parts = [];
  if (res.created?.length) parts.push(`Created: ${res.created.map((n) => `\`${n}\``).join(", ")}.`);
  if (res.existing?.length) parts.push(`Already live: ${res.existing.map((n) => `\`${n}\``).join(", ")}.`);
  if (res.recovered?.length) parts.push(`Recovered after an uncertain create (Discord had already accepted it): ${res.recovered.map((n) => `\`${n}\``).join(", ")}.`);
  if (res.skipped?.length) parts.push(`Skipped: ${res.skipped.join(", ")}.`);
  if (res.conflicts?.length) parts.push(`Left untouched (unverified): ${res.conflicts.map((c) => `\`${c.rule}\``).join(", ")}.`);
  if (res.persistError) parts.push("The opt-in could **not** be saved — a later command may not see these rules.");
  // Rule-scoped failures keep their sanitized diagnostics even when the result
  // also lists skips — otherwise `skipped` ("spam:invalid-payload") is the only
  // trace and the rejected field is unrecoverable. A persistence failure is still
  // reported separately above, and non-rule entries stay summarised as before.
  const detailed = describeNativeErrorDiagnostics(res);
  if (detailed) parts.push(detailed);
  const genericErrors = (Array.isArray(res.errors) ? res.errors : []).filter((e) => e && !e.rule);
  if (genericErrors.length && !res.skipped?.length) {
    parts.push(`Errors: ${genericErrors.map((e) => e?.reason || "unknown").join(", ")}.`);
  }
  return parts.length ? ` ${parts.join(" ")}` : " Nothing new to create.";
}

// Turns a deleteNativeDefaults() result into a short, honest summary of the
// rule-deletion side only. Persistence of the opt-out is reported separately by
// the command, so a database-save failure is never presented here as a
// rule-removal failure (and vice versa). Partial failures are surfaced rather
// than presented as complete cleanup.
function describeNativeOff(res) {
  // A failed rule fetch means the true rule state is unknown: never claim that
  // no rules were present, and never imply cleanup completed.
  const fetchFailed = res?.fetchFailed === true || res?.reason === "fetch-failed";
  // Prefer the explicit deletion-error list; fall back to filtering the legacy
  // union for callers that still pass the old shape (rule-bearing entries only,
  // so a persistence error is never mislabelled "could not remove unknown").
  const deletionErrors = Array.isArray(res?.deletionErrors)
    ? res.deletionErrors
    : (res?.errors || []).filter((e) => e?.rule);
  const deleted = res?.deleted?.length
    ? `Removed ${res.deleted.map((n) => `\`${n}\``).join(", ")}.`
    : fetchFailed
      ? "Could not check for native rules (Discord rule fetch failed), so cleanup is unconfirmed."
      : deletionErrors.length
        // Every removal failed, so "no rules were present" would be false.
        ? "No native rules were removed."
        : "No native rules were present.";
  const conflicts = res?.conflicts?.length
    ? ` Left untouched (unverified): ${res.conflicts.map((c) => `\`${c.rule}\``).join(", ")}.`
    : "";
  const errors = deletionErrors.length
    ? ` Could not remove ${deletionErrors.length} rule(s): ${deletionErrors.map((e) => `\`${e.rule || "unknown"}\``).join(", ")}.`
    : "";
  return `${deleted}${conflicts}${errors}`;
}

module.exports = {
  EVENTS,
  PUNISHMENTS,
  MUTE_MS,
  WORDS_RULE,
  MENTIONS_RULE,
  BAAZ_RULE_PREFIX,
  AUTO_MOD_BADGE_FLAG,
  TRIGGER_CAPS,
  MENTION_SPAM_METADATA,
  NATIVE_CORE_RULES,
  NATIVE_EXTENDED_RULES,
  NATIVE_ALL_RULES,
  getConfig,
  getOrCreate,
  eventOn,
  nativeWanted,
  handleMessage,
  detect,
  exempt,
  enforce,
  nativeCapable,
  nativeCapableAsync,
  ensureBotMember,
  isOwnedByBot,
  findOwnedRule,
  isBaazManagedRuleId,
  nativeExemptionPlan,
  describeNativeExemptionGaps,
  countByTrigger,
  listGuildNativeRules,
  // The mutating native operations run through the per-guild in-process lock
  // (see withGuildLock), so two overlapping commands inside this process can
  // never both create the same rule. They never call each other, so the lock is
  // never re-entered (which would deadlock).
  ensureNativeDefaults: (client, guild, opts = {}) => withGuildLock(guild?.id, () => ensureNativeDefaults(client, guild, opts)),
  deleteNativeDefaults: (client, guild) => withGuildLock(guild?.id, () => deleteNativeDefaults(client, guild)),
  countNativeRules,
  getBadgeFlag,
  syncNativeRules: (client, guild) => withGuildLock(guild?.id, () => syncNativeRules(client, guild)),
  deleteNativeRules: (client, guild) => withGuildLock(guild?.id, () => deleteNativeRules(client, guild)),
  describeNativeSync,
  describeNativeProvision,
  describeNativeOff,
  // AutoMod logging channel utilities
  AUTOMOD_LOG_CHANNEL_NAME,
  resolveAutomodLogChannel,
  ensureAutomodLogChannel,
};
