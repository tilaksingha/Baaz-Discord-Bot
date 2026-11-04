// Baaz ™ automod — owner badge-readiness + backfill tool.
// Prefix-only (owner). Nothing is created without an explicit `confirm`; the
// default run is a dry-run report. Uses the shared native AutoMod utility so
// behavior stays identical to `automod native on`.
//
// Usage:
//   automodbadge                       → scan: BAAZ-owned rule count + badge flag
//   automodbadge scan [all|<n>]        → scan a larger/smaller guild window
//   automodbadge backfill              → DRY RUN: what would be created per guild
//   automodbadge backfill confirm      → apply CORE defaults (skips opted-out guilds)
//   automodbadge backfill confirm force→ apply incl. opted-out guilds

const { EmbedBuilder } = require("discord.js");
const {
  ensureNativeDefaults,
  countNativeRules,
  getBadgeFlag,
} = require("../../utils/automod.js");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = {
  name: "automodbadge",
  aliases: ["amodbadge", "automodbackfill"],
  description: "Native AutoMod badge readiness: rule count, badge flag, and owner backfill.",
  category: "Owner",
  ownerOnly: true,
  cooldown: 5,
  slashDisabled: true,

  run: async (client, message, args, prefix) => {
    if (!(client.config.ownerIDS || []).includes(message.author.id)) return;
    const cross = client.emoji?.cross || "✖";
    const tick = client.emoji?.tick || "✔";
    const sub = (args[0] || "status").toLowerCase();

    try {
      // ---------------- Backfill (dry-run by default) ----------------
      if (sub === "backfill" || sub === "fill") {
        const flags = args.slice(1).map((a) => a.toLowerCase());
        const confirm = flags.includes("confirm");
        const force = flags.includes("force");
        const dryRun = !confirm;
        const guilds = [...client.guilds.cache.values()];

        const acc = { created: 0, wouldCreate: 0, existing: 0, recovered: 0, capBlocked: 0, conflicts: 0, optedOut: 0, noPerm: 0, failed: 0 };
        const lines = [];
        let progress = null;
        try {
          progress = await message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${dryRun ? "Dry-run" : "Applying"} native AutoMod CORE defaults across **${guilds.length}** guild(s)…`)] });
        } catch { /* reply may fail — continue anyway */ }

        for (const guild of guilds) {
          let res;
          try {
            res = await ensureNativeDefaults(client, guild, { extended: false, dryRun, force });
          } catch (err) {
            acc.failed++;
            lines.push(`> ${cross} **${guild.name}** — \`${String(err?.message || err).slice(0, 80)}\``);
            await sleep(500);
            continue;
          }

          if (res.reason === "opted-out") { acc.optedOut++; await sleep(500); continue; }
          if (res.reason === "no-permission") { acc.noPerm++; await sleep(500); continue; }

          const capBlocked = dryRun
            ? res.wouldFail.length
            : res.skipped.filter((s) => String(s).endsWith(":rule-limit")).length;
          const conflicts = res.conflicts.length;
          const skipped = res.skipped.length;
          // A rule Discord accepted while the response was lost: it exists, but it
          // was not an observed create and not an "already existed" match either.
          const recovered = res.recovered?.length || 0;
          const changed = dryRun ? res.wouldCreate : res.created;

          if (!res.ok && !changed.length && !recovered && !res.existing.length && !capBlocked && !conflicts && !skipped) {
            acc.failed++;
            await sleep(500);
            continue;
          }

          acc.existing += res.existing.length;
          acc.recovered += recovered;
          acc.capBlocked += capBlocked;
          acc.conflicts += conflicts;
          if (dryRun) acc.wouldCreate += changed.length;
          else acc.created += changed.length;

          const notes = [];
          if (capBlocked) notes.push(`${capBlocked} blocked by trigger cap`);
          if (conflicts) notes.push(`${conflicts} name conflict`);
          if (recovered) notes.push(`${recovered} recovered after a lost create response`);
          if (changed.length) {
            lines.push(`> ${tick} **${guild.name}** — ${dryRun ? "would create" : "created"} ${changed.map((n) => `\`${n}\``).join(", ")}${notes.length ? ` _(${notes.join("; ")})_` : ""}`);
          } else if (notes.length) {
            lines.push(`> ${cross} **${guild.name}** — ${notes.join("; ")}`);
          }

          if (progress && lines.length && lines.length % 15 === 0) {
            await progress.edit({ embeds: [new EmbedBuilder().setColor(client.color)
              .setDescription(`${dryRun ? "Dry-run" : "Applying"}… ${lines.length} guild(s) with changes so far.`)] }).catch(() => {});
          }
          await sleep(500); // stay well inside Discord rate limits
        }

        const body = lines.slice(0, 25).join("\n") || "> _no changes_";
        const more = lines.length > 25 ? `\n…and **${lines.length - 25}** more (see server console for the rest).` : "";
        const summary = new EmbedBuilder().setColor(client.color)
          .setTitle(dryRun ? "Native AutoMod backfill — DRY RUN" : "Native AutoMod backfill — applied")
          .setDescription(body + more)
          .addFields(
            { name: dryRun ? "Would create" : "Created", value: String(dryRun ? acc.wouldCreate : acc.created), inline: true },
            { name: "Already existed", value: String(acc.existing), inline: true },
            { name: "Recovered (create response lost)", value: String(acc.recovered), inline: true },
            { name: dryRun ? "Would fail (caps)" : "Blocked (caps)", value: String(acc.capBlocked), inline: true },
            { name: "Name conflicts", value: String(acc.conflicts), inline: true },
            { name: "Skipped", value: `opt-out ${acc.optedOut} • no-perm ${acc.noPerm} • failed ${acc.failed}`, inline: true },
          );
        if (dryRun) summary.setFooter({ text: `Run \`${prefix}automodbadge backfill confirm\` to apply.` });

        if (lines.length > 25) console.log(`[AUTOMODBADGE] ${lines.join("\n")}`);
        if (progress) { if (await progress.edit({ embeds: [summary] }).catch(() => null)) return; }
        return message.reply({ embeds: [summary] });
      }

      // ---------------- Status / scan ----------------
      const limit = (args[1] || "").toLowerCase() === "all" ? 0 : (parseInt(args[1], 10) || 100);
      const count = await countNativeRules(client, { limit, fetch: true, pause: 300 });
      const badge = await getBadgeFlag(client, { refresh: true });

      const sample = count.rules.slice(0, 10).map((r) => `> **${r.guildName}** • \`${r.name}\``).join("\n");
      const embed = new EmbedBuilder().setColor(client.color)
        .setTitle("Native AutoMod — badge readiness")
        .setDescription(
          `**BAAZ-owned native rules found:** \`${count.total}\`\n` +
          `**Guilds with rules:** \`${count.guildsWithRules}\`\n` +
          `**Guilds inspected:** \`${count.checked}\` / \`${count.guildsConsidered}\`` +
          (count.truncated ? " _(window truncated — pass `all` to widen)_" : "") + `\n\n` +
          `Discord's **Uses AutoMod** badge reflects native AutoMod rule usage across servers. ` +
          `The exact threshold is not officially documented, so this count is a guide, not a guarantee.\n` +
          (count.total >= 100
            ? `${tick} \`${count.total}\` owned rule(s) in this window — above the commonly cited ~100.`
            : `${cross} \`${Math.max(0, 100 - count.total)}\` more rule(s) in this window to reach the commonly cited ~100.`)
        )
        .addFields(
          { name: "App badge flag (1<<6)", value: badge.known
            ? (badge.hasBadge ? "**set** — profile shows Uses AutoMod" : "**not set** — Discord has not awarded it yet")
            : "_unknown (application data unavailable)_", inline: false },
          { name: "Skipped (no permission)", value: String(count.skipped.length), inline: true },
          { name: "Inaccessible (fetch failed)", value: String(count.inaccessible.length), inline: true },
        )
        .setFooter({ text: count.complete ? "Complete scan." : "Partial scan — some guilds were not checked; this is not a global total." });

      if (sample) embed.addFields({ name: "Sample", value: sample.slice(0, 1000) });
      return message.reply({ embeds: [embed] });
    } catch (err) {
      console.error("[AUTOMODBADGE]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red")
        .setDescription(`${cross} | automodbadge failed: \`${String(err?.message || err).slice(0, 120)}\``)] }).catch(() => {});
    }
  },
};
