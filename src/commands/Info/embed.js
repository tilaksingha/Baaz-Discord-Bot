// Phase 7 — embed builder (prefix-only). Ported from Olympus Embed.py:
// pick a part from the select menu, answer the prompt, Send to a channel
// or Cancel. Manage Messages required. Author-only, per-message 30s prompts.

const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags, PermissionsBitField, StringSelectMenuBuilder } = require("discord.js");

const PARTS = ["Title", "Description", "Add Field", "Color", "Thumbnail", "Image", "Footer", "Author"];

// Permissions the bot needs before it may post into the chosen channel.
const REQUIRED_SEND_PERMS = [
  PermissionsBitField.Flags.ViewChannel,
  PermissionsBitField.Flags.SendMessages,
  PermissionsBitField.Flags.EmbedLinks,
];

// Resolve a user-typed target into a postable guild text channel.
// Accepts `<#id>`, a raw snowflake ID, or a channel name. Never silently falls
// back to the current channel: an unresolved target is reported as an error so
// the builder can't claim "posted" without a real destination.
async function resolveTargetChannel(guild, raw) {
  const text = String(raw || "").trim();
  if (!text) return { error: "No channel provided." };
  if (!guild) return { error: "This can only be used in a server." };

  const id = (text.match(/^<#(\d+)>$/) || text.match(/^(\d{15,21})$/))?.[1] || null;
  let channel = null;
  try {
    if (id) {
      channel = guild.channels.cache.get(id) || await guild.channels.fetch(id).catch(() => null);
    } else {
      const wanted = text.replace(/^#/, "").toLowerCase();
      channel = guild.channels.cache.find(
        (c) => typeof c?.name === "string" && c.name.toLowerCase() === wanted
      ) || null;
    }
  } catch {
    channel = null;
  }

  if (!channel) return { error: "I couldn't find that channel — mention it or paste its ID." };
  if (channel.guildId && String(channel.guildId) !== String(guild.id)) {
    return { error: "That channel belongs to another server." };
  }
  if (typeof channel.isTextBased === "function" && !channel.isTextBased()) {
    return { error: "That isn't a text channel." };
  }
  if (typeof channel.isDMBased === "function" && channel.isDMBased()) {
    return { error: "That isn't a server text channel." };
  }

  const me = guild.members?.me;
  if (me && typeof channel.permissionsFor === "function") {
    const missing = channel.permissionsFor(me)?.missing(REQUIRED_SEND_PERMS) || [];
    if (missing.length) {
      return { error: `I'm missing ${missing.map((p) => `\`${p}\``).join(", ")} in ${channel}.` };
    }
  }
  return { channel };
}

function embedSendErrorMessage(err) {
  if (err?.code === 50013) return "I don't have permission to post there.";
  if (err?.code === 50035) return "Discord rejected the embed — check field/image URLs and sizes.";
  return "Discord rejected the embed. Please check the fields and try again.";
}


module.exports = {
  name: "embed",
  aliases: ["mkembed", "sayembed"],
  description: "Interactively build an embed and post it to a channel.",
  category: "Info",
  cooldown: 10,
  userPermissions: [PermissionsBitField.Flags.ManageMessages],

  run: async (client, message) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    try {
      const embed = new EmbedBuilder().setColor(client.color)
        .setTitle("Edit your embed!")
        .setDescription("Pick a part from the menu below, then answer the prompt.\nEdit the title + description to replace these instructions.");

      const menu = new StringSelectMenuBuilder().setCustomId("emb_part").setPlaceholder("Choose what to edit")
        .addOptions(PARTS.map((p) => ({ label: p, value: p, description: `Edit the embed ${p.toLowerCase()}` })));
      const menuRow = new ActionRowBuilder().addComponents(menu);
      const btnRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("emb_send").setLabel("Send Embed").setStyle(ButtonStyle.Success).setEmoji("📤"),
        new ButtonBuilder().setCustomId("emb_cancel").setLabel("Cancel").setStyle(ButtonStyle.Danger).setEmoji("🗑️"),
      );
      // NOTE: deliberately channel.send, not message.reply. Replying attaches a
      // message_reference to the invoking message; if that message was deleted
      // (purge/AutoMod) Discord rejects the whole request with
      // "message_reference[MESSAGE_REFERENCE_UNKNOWN_MESSAGE]" and the builder
      // died before showing anything. A plain channel message has no reference.
      let msg;
      try {
        msg = await message.channel.send({ content: "Build it below — anything you type as an answer should be plain text (or an http image URL).", embeds: [embed], components: [menuRow, btnRow] });
      } catch (err) {
        console.error("[EMBED]", err?.message || err);
        return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | I can't build embeds here — check my Send Messages / Embed Links permissions.`)] }).catch(() => {});
      }

      const ask = async (prompt) => {
        const q = await message.channel.send(`${message.author} — ${prompt} _(30s)_`).catch(() => null);
        try {
          const collected = await message.channel.awaitMessages({
            filter: (m) => m.author.id === message.author.id && m.channel.id === message.channel.id,
            max: 1, time: 30000, errors: ["time"],
          });
          const answer = collected.first();
          await q?.delete().catch(() => {});
          await answer?.delete().catch(() => {});
          return answer?.content || null;
        } catch {
          await q?.delete().catch(() => {});
          return null;
        }
      };

      const collector = msg.createMessageComponentCollector({
        filter: (i) => i.user.id === message.author.id,
        time: 600000,
      });
      collector.on("collect", async (i) => {
        try {
          if (i.customId === "emb_cancel") {
            collector.stop();
            return i.update({ content: "Builder cancelled.", embeds: [], components: [] }).catch(() => {});
          }
          if (i.customId === "emb_send") {
            await i.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});
            const targetRaw = await ask("mention the **channel** to post this embed in (or type `here`):");
            if (!targetRaw) return i.editReply("Timed out.").catch(() => {});

            let resolved = null;
            let resolveErr = null;
            if (targetRaw.trim().toLowerCase() === "here") {
              resolved = message.channel;
            } else {
              ({ channel: resolved, error: resolveErr } = await resolveTargetChannel(message.guild, targetRaw));
            }
            if (!resolved) {
              return i.editReply(`${cross} | ${resolveErr || "That channel isn't usable."}`).catch(() => {});
            }

            // Report the REAL outcome — never claim "posted" after a failed send.
            try {
              await resolved.send({ embeds: [embed] });
            } catch (err) {
              console.error("[EMBED] send failed:", err?.message || err);
              return i.editReply(`${cross} | ${embedSendErrorMessage(err)}`).catch(() => {});
            }
            collector.stop();
            await i.editReply(`${tick} | Posted in ${resolved}.`).catch(() => {});
            return msg.edit({ content: "Done — embed posted.", components: [] }).catch(() => {});
          }
          // select menu → edit one part
          await i.deferUpdate().catch(() => {});
          const part = i.values?.[0];
          if (part === "Title") {
            const v = await ask("new **title**:");
            if (v) embed.setTitle(v.slice(0, 256));
          } else if (part === "Description") {
            const v = await ask("new **description**:");
            if (v) embed.setDescription(v.slice(0, 4000));
          } else if (part === "Add Field") {
            const name = await ask("**field title**:");
            if (!name) { await message.channel.send("Timed out.").catch(() => {}); }
            else {
              const value = await ask("**field value**:");
              if (value) embed.addFields({ name: name.slice(0, 256), value: value.slice(0, 1024), inline: false });
            }
          } else if (part === "Color") {
            const v = await ask("**color** as hex (e.g. `#FF0000`):");
            if (v && /^#?[0-9a-fA-F]{6}$/.test(v.trim())) embed.setColor(`#${v.trim().replace("#", "").toUpperCase()}`);
            else if (v) await message.channel.send(`${cross} | Bad hex — kept the old colour.`).catch(() => {});
          } else if (part === "Thumbnail" || part === "Image") {
            const v = await ask(`**${part.toLowerCase()} URL** (http…):`);
            if (v && /^https?:\/\//i.test(v.trim())) {
              if (part === "Thumbnail") embed.setThumbnail(v.trim());
              else embed.setImage(v.trim());
            } else if (v) await message.channel.send(`${cross} | That doesn't look like an http URL.`).catch(() => {});
          } else if (part === "Footer") {
            const v = await ask("**footer text**:");
            if (v) embed.setFooter({ text: v.slice(0, 2048) });
          } else if (part === "Author") {
            const v = await ask("**author text**:");
            if (v) embed.setAuthor({ name: v.slice(0, 256) });
          }
          await msg.edit({ embeds: [embed] }).catch(() => {});
        } catch {}
      });
      collector.on("end", () => msg.edit({ components: [] }).catch(() => {}));
    } catch (err) {
      console.error("[EMBED]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] }).catch(() => {});
    }
  },
};

// Exposed for offline tests (channel resolution / permission pre-checks).
module.exports.resolveTargetChannel = resolveTargetChannel;
