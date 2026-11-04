const { EmbedBuilder, MessageFlags, PermissionsBitField, SlashCommandBuilder } = require("discord.js");
const {
  EVENTS,
  PUNISHMENTS,
  MUTE_MS,
  getOrCreate,
  syncNativeRules,
  deleteNativeRules,
  ensureNativeDefaults,
  deleteNativeDefaults,
  listGuildNativeRules,
  getBadgeFlag,
  describeNativeSync,
  describeNativeProvision,
  describeNativeExemptionGaps,
  describeNativeOff,
  ensureAutomodLogChannel,
} = require("../../utils/automod.js");

// Prefix: full suite. Slash: /automod <enable|disable|config> only.
// Usage:
//   automod                              → status panel (`settings`/`show` aliases)
//   automod manage                       → read-only index of every control
//   automod enable | disable             → master switch: enable provisions the
//                                          native Discord AutoMod defaults and
//                                          turns the custom guards on; disable
//                                          removes every BAAZ-owned native rule
//   automod enable|disable <event>       → toggle one guard (never the master)
//   automod punishment <event|all> <mute|kick|ban|delete>
//   automod ignore add <#ch|@role|@user> | remove ... | list
//                                        (`whitelist`/`wlshow` aliases map here)
//   automod words add <w...> | remove <w...> | list | clear
//   automod logging [#channel|off]
//   automod native <on|off|status>       → explicit native-rule control
//   automod reset confirm
//   blword [guide|show|add|remove|reset] → BAAZ's custom word list (no native rule)
// Native first: the Discord rules ("Baaz · Spam / Mention Spam / Profanity /
// Words") block before a message is posted; the custom guards cover what native
// cannot (caps, links, invites, emoji, word list). Opt-out is durable and is set
// only by `automod native off`.

const EVENT_LIST = EVENTS.join(" ");

function statusEmbed(client, doc, nativeRules) {
  const ev = EVENTS.map((e) => {
    const on = doc && doc.enabled !== false && doc.events?.[e] !== false;
    const pun = doc?.punishments?.[e] || "mute";
    return `> ${on ? "🟢" : "🔴"} \`${e}\` — \`${pun}\``;
  }).join("\n");
  const words = doc?.words?.length || 0;
  const logCh = doc?.logChannelId ? `<#${doc.logChannelId}>` : "_not set_";
  // `nativeRules` is the live owned-rule list, or null when it could not be read
  // (fetch failed / missing access). A cache hint is never shown as verified
  // state, and "unknown" is never rendered as "none".
  const badge = nativeRules === null
    ? "native rules: _unknown — the rule list could not be read (fetch failed or no access)_"
    : nativeRules.length
      ? `native rules: \`${nativeRules.length}\` live — ${nativeRules.map((r) => `\`${r.name}\``).join(", ").slice(0, 300)}`
      : "native rules: _none found_";
  return new EmbedBuilder()
    .setColor(client.color)
    .setTitle(`Automod — ${!doc || doc.enabled === false ? "disabled" : "enabled"}`)
    .setDescription(ev)
    .addFields(
      { name: "Words", value: `\`${words}\` blacklisted`, inline: true },
      { name: "Log channel", value: logCh, inline: true },
      { name: "Discord badge", value: `${badge}\nMute length: 10m • Manage Server members are exempt`, inline: false },
    );
}

function infoEmbed(client, prefix) {
  return new EmbedBuilder()
    .setColor(client.color)
    .setTitle("Automod — how to use")
    .setDescription(
      `Guards: \`spam\` \`caps\` \`links\` \`invites\` \`mentions\` \`emoji\` \`words\`.\n` +
      `Punishments per guard: \`mute\` (10m) \`kick\` \`ban\` \`delete\`.\n\n` +
      `\`${prefix}automod enable\` — turn AutoMod on: provisions the native Discord AutoMod rules (**Spam / Mention Spam / Profanity**) and enables all custom guards\n` +
      `\`${prefix}automod disable\` — turn AutoMod off and remove every BAAZ-owned native rule (rules created by others are never touched)\n` +
      `\`${prefix}automod enable <event>\` / \`disable <event>\` — toggle one guard; this never changes the overall switch\n` +
      `\`${prefix}automod punishment <event|all> <mute|kick|ban|delete>\`\n` +
      `\`${prefix}automod words add <word...>\` — blacklist (also mirrors into the native Words rule)\n` +
      `\`${prefix}automod ignore add <#ch|@role|@user>\` — exemptions\n` +
      `\`${prefix}automod logging [#channel]\` — log channel\n` +
      `\`${prefix}automod native <on|off|status>\` — explicit native-rule control (on provisions, off opts out for good)\n` +
      `\`${prefix}automod config\` — status\n\n` +
      `Native rules block **before** a message is posted (Server Settings → AutoMod); the custom guards cover what native cannot (caps, links, invites, emoji, your word list) and stay as a fallback if a native rule is removed.`
    );
}

// One-place index of every control (usability: `automod manage`). Read-only —
// it never changes state, so it is safe to open at any time.
function manageEmbed(client, prefix) {
  return new EmbedBuilder()
    .setColor(client.color)
    .setTitle("Automod — manage")
    .setDescription("Everything you can control, in one place.")
    .addFields(
      { name: "Status", value: `\`${prefix}automod settings\` — current guards, log channel and native rules`, inline: false },
      { name: "Master switch", value: `\`${prefix}automod enable\` — on: BAAZ guards + native Spam / Mention Spam / Profanity rules\n\`${prefix}automod disable\` — off: removes only BAAZ-owned native rules`, inline: false },
      { name: "Guards", value: `\`${prefix}automod enable <guard>\` / \`disable <guard>\` — toggle one guard\n\`${prefix}automod punishment <guard|all> <mute|kick|ban|delete>\``, inline: false },
      { name: "Whitelist", value: `\`${prefix}automod whitelist\` or \`${prefix}automod wlshow\` — show exemptions\n\`${prefix}automod whitelist add|remove <#channel|@role|@user>\``, inline: false },
      { name: "Word blacklist", value: `\`${prefix}blword\` — BAAZ's own word filter (\`show\` \`add\` \`remove\` \`reset\` \`guide\`)`, inline: false },
      { name: "Logging", value: `\`${prefix}automod logging [#channel|off]\``, inline: false },
      { name: "Native Discord rules", value: `\`${prefix}automod native <on|off|status>\` — explicit control`, inline: false },
      { name: "Reset", value: `\`${prefix}automod reset confirm\` — wipe BAAZ's config and remove BAAZ-owned native rules`, inline: false },
    )
    .setFooter({ text: "Native rules block before a message posts; BAAZ guards cover what native cannot." });
}

module.exports = {
  name: "automod",
  aliases: [],
  description: "Automatic moderation guards + word blacklist.",
  category: "Automod",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageGuild],

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    let sub = (args[0] || "").toLowerCase();

    // Usability aliases: map the friendly names onto the existing engine so the
    // guards, permissions and native/custom separation stay identical to the
    // original subcommands (`settings` ≈ `config`, `whitelist`/`wlshow` ≈ `ignore`).
    if (sub === "settings") {
      sub = "config";
    } else if (sub === "wlshow") {
      sub = "ignore";
      args = ["ignore", "list"];
    } else if (sub === "whitelist") {
      sub = "ignore";
      args = ["ignore", ...args.slice(1)];
    }

    // Persists a config change and reports whether it was actually written.
    // A failed save must never be presented as a successful change, and external
    // Discord work (the native sync) is skipped when nothing persisted.
    const persist = async (d) => { try { await d.save(); return true; } catch { return false; } };
    const notSaved = (what) => `${cross} | I could **not** save ${what} — nothing was changed. Please run the command again.`;

    try {
      // Status
      if (!sub || sub === "config" || sub === "show" || sub === "info") {
        const { getConfig, listGuildNativeRules } = require("../../utils/automod.js");
        const doc = await getConfig(message.guild.id);
        // Non-destructive read of the live rule list (null = could not be read).
        const nativeRules = await listGuildNativeRules(client, message.guild);
        return message.reply({ embeds: [statusEmbed(client, doc, nativeRules)] });
      }

      // Management hub — a read-only index of every control.
      if (sub === "manage") {
        return message.reply({ embeds: [manageEmbed(client, prefix)] });
      }

      // Enable / disable
      if (sub === "enable" || sub === "disable") {
        const on = sub === "enable";
        const event = (args[1] || "").toLowerCase();
        if (event && !EVENTS.includes(event)) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Unknown guard. Choose: ${EVENT_LIST}`)] });
        }
        const doc = await getOrCreate(message.guild.id);

        // Per-event toggle: never touches the master switch and never provisions
        // native defaults. It only mirrors that one guard into the native rules
        // (via syncNativeRules), which itself respects opt-out/ownership.
        if (event) {
          doc.events = { ...(doc.events || {}), [event]: on };
          if (!(await persist(doc))) {
            return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
              .setDescription(notSaved(`the \`${event}\` guard setting`))] });
          }
          const native = await syncNativeRules(client, message.guild);
          const syncNote = describeNativeSync(native);
          const masterOff = on && doc.enabled === false;
          // Scoped to BAAZ's custom engine: in native-only mode (enabled=false
          // with nativeDefaultRules=true) this same reply may report a live
          // native sync, so it must not claim the guard is categorically
          // inactive nor make any claim about the native rules' state.
          const warning = masterOff
            ? `\n${client.emoji?.warn || "⚠"} BAAZ's custom guards are **disabled** — this guard is configured, but BAAZ's own punishment will not run until you run \`${prefix}automod enable\`. Native Discord rules, if any, are unaffected.`
            : "";
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${tick} | Guard \`${event}\` **${on ? "enabled" : "disabled"}**.${warning}${syncNote}`)] });
        }

        // Bare disable: master switch off, then remove every BAAZ-owned native
        // rule. Ownership is verified per rule, so foreign and unverified rules
        // are never touched. The durable opt-out is deliberately NOT set here —
        // that is `automod native off` — so a later `automod enable` can
        // provision again.
        if (!on) {
          const removal = await deleteNativeRules(client, message.guild);
          doc.enabled = false;
          doc.nativeDefaultRules = false;
          // Stored ids are lookup hints only (ownership is always re-verified on
          // use), so they are cleared only once every ATTEMPTED removal is
          // confirmed: the rule list was readable and no deletion failed.
          // Otherwise a rule that still enforces on Discord would be forgotten by
          // BAAZ's own bookkeeping. A same-named rule we left untouched is a
          // reported conflict, not a deletion of ours, so it does not block this.
          const cleanupConfirmed = removal.reason !== "fetch-failed"
            && !(removal.errors || []).length;
          if (cleanupConfirmed) {
            doc.nativeRuleIds = {};
            doc.nativeWordsRuleId = null;
            doc.nativeMentionsRuleId = null;
          }
          let saved = true;
          await doc.save().catch(() => { saved = false; });
          const capability = removal.capable === false && removal.reason !== "unsupported-guild"
            ? " I need **Manage Server** to remove native rules."
            : "";
          const clean = saved && removal.reason !== "fetch-failed" && !(removal.errors || []).length;
          const persistNote = saved ? "" : "\nI could **not** save this change — please run the command again.";
          // A bare disable deliberately preserves the durable opt-out, so for an
          // opted-out server a plain `automod enable` will NOT bring the native
          // rules back — point at `automod native on` instead of promising a
          // revival that will not happen.
          const restoreHint = doc.nativeOptOut === true
            ? `Run \`${prefix}automod enable\` to re-enable the custom guards; run \`${prefix}automod native on\` to provision native rules again (this server opted out).`
            : `Run \`${prefix}automod enable\` to turn AutoMod and its native rules back on.`;
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(
              `${clean ? tick : cross} | ${saved
                ? "Custom guards disabled."
                : "The custom-guard setting was **not** saved — AutoMod may still be enabled."}${capability} ${describeNativeOff(removal)}\n` +
              `${restoreHint}${persistNote}`
            )] });
        }

        // Bare enable: custom engine on, then native defaults first (native is
        // the default enforcement path) and the custom sync after it. Without
        // `force`, an explicit nativeOptOut is respected and nothing native is
        // created.
        doc.enabled = true;
        doc.events = Object.fromEntries(EVENTS.map((e) => [e, true]));
        // Abort before touching Discord when the intent could not be persisted:
        // provisioning native rules for an opt-in the database never recorded
        // would leave native enforcement running with no config behind it.
        if (!(await persist(doc))) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(notSaved("the AutoMod settings"))] });
        }
        // Ensure automod-log channel exists for native alert logging
        const logResult = await ensureAutomodLogChannel(message.guild);
        const provision = await ensureNativeDefaults(client, message.guild, { extended: true });
        const native = await syncNativeRules(client, message.guild);
        // Native provisioning and the config sync are reported separately, and
        // neither is claimed as active when it was skipped, blocked or failed.
        const provisionSkipped = ["opted-out", "no-permission", "fetch-failed", "db-error", "unsupported-guild"]
          .includes(provision.reason) || provision.capable === false;
        const syncNote = provisionSkipped ? "" : describeNativeSync(native);
        let logNote = "";
        if (logResult.created) logNote = " Created `#automod-log` channel.";
        else if (logResult.channelId) logNote = " Using existing automod log channel.";
        else if (logResult.error) logNote = ` Could not create automod log channel (${logResult.error}).`;
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | Custom guards **enabled** — all guards on.${logNote}`
            + `${describeNativeProvision(provision)}${syncNote}`)] });
      }

      const doc = await getOrCreate(message.guild.id);

      // Punishment
      if (sub === "punishment" || sub === "punish") {
        const event = (args[1] || "").toLowerCase();
        const pun = (args[2] || "").toLowerCase();
        if ((!event || (!EVENTS.includes(event) && event !== "all")) || !PUNISHMENTS.includes(pun)) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Usage: \`${prefix}automod punishment <${EVENTS.join("|")}|all> <${PUNISHMENTS.join("|")}>\``)] });
        }
        if (event === "all") doc.punishments = Object.fromEntries(EVENTS.map((e) => [e, pun]));
        else doc.punishments = { ...(doc.punishments || {}), [event]: pun };
        if (!(await persist(doc))) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(notSaved(`the punishment for **${event}**`))] });
        }
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | Punishment for **${event}** → \`${pun}\`${pun === "mute" ? " (10m timeout)" : ""}.`)] });
      }

      // Ignore / exemptions
      if (sub === "ignore" || sub === "exempt") {
        const action = (args[1] || "").toLowerCase();
        if (action === "list" || action === "show" || !action) {
          const chs = (doc.ignoredChannels || []).map((id) => `<#${id}>`).join(" ") || "_none_";
          const roles = (doc.ignoredRoles || []).map((id) => `<@&${id}>`).join(" ") || "_none_";
          const users = (doc.bypassUsers || []).map((id) => `<@${id}>`).join(" ") || "_none_";
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setTitle("Automod exemptions")
            .addFields(
              { name: "Channels", value: chs },
              { name: "Roles", value: roles },
              { name: "Users", value: users },
            )] });
        }
        if (!["add", "remove"].includes(action)) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Usage: \`${prefix}automod ignore <add|remove|list> <#channel|@role|@user>\``)] });
        }
        const ch = message.mentions.channels.first() || (args[2] && message.guild.channels.cache.get(args[2]));
        const role = !ch && (message.mentions.roles.first() || (args[2] && message.guild.roles.cache.get(String(args[2]).replace(/[<@&>]/g, ""))));
        const user = !ch && !role && (message.mentions.users.first() || (args[2] && await client.users.fetch(String(args[2]).replace(/[<@!>]/g, "")).catch(() => null)));
        if (!ch && !role && !user) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Mention or ID a channel, role or user.`)] });
        }
        const pull = (arr, id) => (arr || []).filter((x) => x !== id);
        if (ch) doc.ignoredChannels = action === "add" ? [...new Set([...(doc.ignoredChannels || []), ch.id])] : pull(doc.ignoredChannels, ch.id);
        if (role) doc.ignoredRoles = action === "add" ? [...new Set([...(doc.ignoredRoles || []), role.id])] : pull(doc.ignoredRoles, role.id);
        if (user) doc.bypassUsers = action === "add" ? [...new Set([...(doc.bypassUsers || []), user.id])] : pull(doc.bypassUsers, user.id);
        if (!(await persist(doc))) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(notSaved("the exemption change"))] });
        }
        const native = await syncNativeRules(client, message.guild);
        const syncNote = describeNativeSync(native);
        // User exemptions have no native equivalent, so say so at the moment the
        // exemption is added instead of letting native rules silently ignore it.
        const userNote = user && action === "add"
          ? "\nNote: Discord native rules can only exempt **roles** and **channels**, so this user can still be blocked by native rules."
          : "";
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | Exemption **${action === "add" ? "added" : "removed"}**.${syncNote}${userNote}`)] });
      }

      // Words blacklist
      if (sub === "words" || sub === "word" || sub === "blacklist") {
        const action = (args[1] || "").toLowerCase();
        if (action === "list" || !action) {
          const words = doc.words || [];
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setTitle(`Blacklisted words (${words.length})`)
            .setDescription(words.length ? words.map((w) => `\`${w}\``).join(", ").slice(0, 2000) : "_None — add with `automod words add <word...>`_")] });
        }
        if (action === "clear") {
          doc.words = [];
          if (!(await persist(doc))) {
            return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
              .setDescription(notSaved("the word list change"))] });
          }
          const native = await syncNativeRules(client, message.guild);
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${tick} | Word list cleared (native rule removed: \`${native.words}\`).`)] });
        }
        if (!["add", "remove"].includes(action)) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Usage: \`${prefix}automod words <add|remove|list|clear> <words...>\``)] });
        }
        const words = args.slice(2).map((w) => w.toLowerCase()).filter(Boolean);
        if (!words.length) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Give at least one word.`)] });
        }
        if (action === "add") {
          doc.words = [...new Set([...(doc.words || []), ...words])].slice(0, 200);
        } else {
          const set = new Set(words);
          doc.words = (doc.words || []).filter((w) => !set.has(w));
        }
        if (!(await persist(doc))) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(notSaved("the word list change"))] });
        }
        const native = await syncNativeRules(client, message.guild);
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | Words **${action === "add" ? "added" : "removed"}**: ${words.map((w) => `\`${w}\``).join(", ")}\nNative badge rule: \`${native.words}\`.`)] });
      }

      // Logging channel
      if (sub === "logging" || sub === "log") {
        const off = (args[1] || "").toLowerCase() === "off";
        const ch = !off && (message.mentions.channels.first() || (args[1] && message.guild.channels.cache.get(args[1])));
        if (!off && !ch?.isTextBased()) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Usage: \`${prefix}automod logging [#channel|off]\``)] });
        }
        doc.logChannelId = off ? null : ch.id;
        if (!(await persist(doc))) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(notSaved("the log channel change"))] });
        }
        const native = await syncNativeRules(client, message.guild);
        const syncNote = describeNativeSync(native);
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(off ? `${tick} | Automod log channel cleared.${syncNote}` : `${tick} | Automod logs → ${ch}.${syncNote}`)] });
      }

      // Native Discord AutoMod (opt-in) — explicit disclosure, admin controllable.
      if (sub === "native") {
        const action = (args[1] || "status").toLowerCase();

        if (action === "on" || action === "enable") {
          const res = await ensureNativeDefaults(client, message.guild, { extended: true, force: true });
          // Same reason-aware formatter as a bare enable: a database error must
          // never be reported as a missing permission, a failed fetch must never
          // read as a confirmed empty state, and a failed opt-in save must never
          // be presented as fully provisioned.
          const clean = res.ok && res.persisted && !(res.errors || []).length && !(res.skipped || []).length;
          const gaps = describeNativeExemptionGaps(doc, message.guild);
          // Only promise offline durability when the rules actually carry the
          // alert action, which needs the configured log channel to still resolve
          // (see alertAction) — a deleted channel means neither Discord nor the
          // listener can record anything.
          const canAlert = !!doc.logChannelId && !!message.guild.channels?.cache?.has?.(doc.logChannelId);
          const alertNote = canAlert
            ? "Discord posts each block to your automod log channel itself, so incidents stay recorded even while I am offline.\n"
            : "Blocks are logged by BAAZ while I am online — set an automod log channel to have Discord record them even while I am offline.\n";
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setTitle(res.ok && res.persisted ? "Native AutoMod enabled" : "Native AutoMod")
            .setDescription(
              `${clean ? tick : cross} |${describeNativeProvision(res)}${gaps}\n\n` +
              `These rules **block** spam, mention-spam and profanity **before** messages are posted.\n` +
              `Manage-Server roles, and your ignored roles/channels, are exempt. ${alertNote}` +
              `Turn them off anytime with \`${prefix}automod native off\`.`
            )] });
        }

        if (action === "off" || action === "disable") {
          const res = await deleteNativeDefaults(client, message.guild);
          if (res.reason === "no-permission") {
            return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
              .setDescription(`${cross} | I need **Manage Server** to change native AutoMod rules.`)] });
          }
          // Report rule deletion and opt-out persistence as separate outcomes.
          // The "backfill will skip it" promise is only made when the opt-out
          // was actually saved; a failed/absent save must never claim success.
          const body = describeNativeOff(res);
          const persistence = res.persisted
            ? "Opt-out recorded — a later sync/backfill will skip this server."
            : "I could **not** save the opt-out, so a later sync/backfill may recreate native rules. Please run this again.";
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${res.ok ? tick : cross} | ${body}\n${persistence}`)] });
        }

        // status — a non-destructive read of the live state. `rules === null`
        // means the rule list could not be fetched, which is reported as unknown
        // and never as "none".
        const statusDoc = await getOrCreate(message.guild.id);
        const rules = await listGuildNativeRules(client, message.guild);
        // Refresh the application flag so the badge line is current, not a
        // possibly-stale READY cache hint.
        const badge = await getBadgeFlag(client, { refresh: true }).catch(() => ({ known: false }));
        const list = rules === null
          ? "> _unknown — the native rule list could not be read (fetch failed or missing access)_"
          : rules.length
            ? rules.map((r) => `> \`${r.name}\` — type \`${r.triggerType}\` • ${r.enabled ? "on" : "off"}`).join("\n")
            : "> _none_";
        const gaps = describeNativeExemptionGaps(statusDoc, message.guild).trim();
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setTitle("Native AutoMod status")
          .setDescription(`${list}${gaps ? `\n${gaps}` : ""}`)
          .addFields(
            { name: "Opt-in", value: statusDoc.nativeOptOut ? "opted out" : statusDoc.nativeDefaultRules ? "enabled" : "not enabled", inline: true },
            { name: "Badge flag (1<<6)", value: badge.known ? (badge.hasBadge ? "set" : "not set") : "unknown", inline: true },
          )] });
      }

      // Reset (two-step)
      if (sub === "reset") {
        if ((args[1] || "").toLowerCase() !== "confirm") {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${client.emoji?.warn || "⚠️"} | This wipes ALL automod config **and deletes the Baaz native rules**.\nRun \`${prefix}automod reset confirm\` to proceed.`)] });
        }
        // Report what actually happened: a failed rule deletion and a failed
        // config wipe are both partial outcomes and must not read as a full reset.
        const removal = await deleteNativeRules(client, message.guild);
        const Automod = require("../../models/AutomodSchema.js");
        let cleared = true;
        await Automod.deleteOne({ guildId: message.guild.id }).catch(() => { cleared = false; });
        const clean = cleared && removal.reason !== "fetch-failed" && !(removal.errors || []).length;
        const configNote = cleared ? "" : "\nThe stored config could **not** be cleared — please run this again.";
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${clean ? tick : cross} | Automod reset. ${describeNativeOff(removal)}${configNote}`)] });
      }

      return message.reply({ embeds: [infoEmbed(client, prefix)] });
    } catch (err) {
      console.error("[AUTOMOD]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },

  // ---------- slash path ----------
  // Focused redesign: /automod <enable|disable|config>. It reuses the prefix
  // engine verbatim, so both surfaces enforce the exact same guards and native
  // rules — there is no second implementation to drift out of sync.
  data: new SlashCommandBuilder()
    .setName("automod")
    .setDescription("Configure BAAZ AutoMod")
    .addSubcommand((s) =>
      s.setName("enable")
        .setDescription("Turn AutoMod on: BAAZ guards + native Spam/Mention Spam/Profanity rules"))
    .addSubcommand((s) =>
      s.setName("disable")
        .setDescription("Turn AutoMod off and remove BAAZ-owned native rules"))
    .addSubcommand((s) =>
      s.setName("config")
        .setDescription("Show the current AutoMod configuration")),

  slashRun: async (client, interaction) => {
    const sub = interaction.options.getSubcommand(true);
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    // A minimal message-like view of the interaction so the single prefix
    // implementation can serve both entry points.
    const replies = [];
    const shim = {
      guild: interaction.guild,
      channel: interaction.channel,
      author: interaction.user,
      member: interaction.member,
      mentions: {
        channels: { first: () => null },
        roles: { first: () => null },
        users: { first: () => null },
      },
      reply: async (payload) => { replies.push(payload); return payload; },
    };

    const args = sub === "config" ? ["config"] : [sub];
    await module.exports.run(client, shim, args, "/");

    const payload = replies[replies.length - 1] || { content: "Done." };
    return interaction.editReply(payload);
  },
};
