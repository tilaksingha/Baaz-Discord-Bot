// Baaz ™ persistent ticket + verification interaction handler.
//
// Every panel/action button, the ticket select menu and the CAPTCHA modal
// are routed HERE (wired from interactionCreate.js) — never by in-memory
// collectors in the posting commands — so all clicks survive bot restarts.
// State is re-loaded from Mongo on every interaction (stateless).
//
// Custom IDs:
//   ticket_create_<categoryId> · ticket_panel_select
//   ticket_lock|unlock|claim|close|reopen|transcript|delete
//   verify_btn · verify_captcha · verify_enter:<guildId>
//   modal verify_modal:<guildId> (input verify_code)

const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require("discord.js");
const TicketCategory = require("../models/TicketCategory.js");
const Ticket = require("../models/Ticket.js");
const VerificationConfig = require("../models/VerificationConfig.js");
const {
  ticketActionsRow, isTicketStaff, staffRolesFor,
  createTicket, sendTranscript, ticketLog,
} = require("../utils/tickets.js");
const {
  generateCaptchaCode, createCaptchaImage, putCaptcha, peekCaptcha, captchaStore,
  buildVerifyPanel, captchaDMEmbed, verifyLog, grantVerified,
} = require("../utils/verification.js");

const TICK = "<:check:1466333427304497153>";
const CROSS = "<:icons_cross:1466118143301652584>";

const errEp = (interaction, text) => interaction.reply({
  embeds: [new EmbedBuilder().setColor("Red").setDescription(`${CROSS} | ${text}`)],
  flags: MessageFlags.Ephemeral,
}).catch(() => {});
const errEdit = (interaction, text) => interaction.editReply({
  embeds: [new EmbedBuilder().setColor("Red").setDescription(`${CROSS} | ${text}`)],
}).catch(() => {});

// ---------- tickets ----------

async function handleTicketCreate(client, interaction, categoryId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});
  if (!/^[a-f\d]{24}$/i.test(categoryId || "")) return errEdit(interaction, "That category no longer exists.");
  const { channel, error } = await createTicket(client, interaction.guild, interaction.member, categoryId);
  if (error) return errEdit(interaction, error);
  return interaction.editReply({
    embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${TICK} | Your ticket is ready: ${channel}`)],
  }).catch(() => {});
}

async function handleTicketAction(client, interaction) {
  const ticket = await Ticket.findOne({ channelId: interaction.channelId }).catch(() => null);
  if (!ticket) {
    return (interaction.deferred || interaction.replied)
      ? errEdit(interaction, "This isn't a ticket channel.")
      : errEp(interaction, "This isn't a ticket channel.");
  }
  const roles = await staffRolesFor(ticket);
  if (!isTicketStaff(interaction.member, roles)) return errEp(interaction, "Ticket staff only.");
  const id = interaction.customId;
  const channel = interaction.channel
    || await client.channels.fetch(interaction.channelId).catch(() => null);
  if (!channel?.isTextBased()) return errEp(interaction, "Ticket channel not found.");
  const creator = await interaction.guild.members.fetch(ticket.creatorId).catch(() => null);
  const cat = ticket.categoryId && await TicketCategory.findById(ticket.categoryId).lean().catch(() => null);

  if (id === "ticket_lock" || id === "ticket_unlock") {
    const lock = id === "ticket_lock";
    if (ticket.closedAt) return errEp(interaction, "Ticket is closed — reopen it first.");
    if (!!ticket.locked === lock) return errEp(interaction, lock ? "Already locked." : "Already unlocked.");
    if (creator) await channel.permissionOverwrites.edit(creator.id, { SendMessages: !lock }).catch(() => {});
    ticket.locked = lock;
    await ticket.save().catch(() => {});
    await ticketLog(client, interaction.guild, lock ? "Ticket Locked" : "Ticket Unlocked",
      `> **Ticket:** ${channel} \`#${ticket.ticketNumber}\`\n> **By:** <@${interaction.user.id}>`);
    return interaction.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${TICK} | ${lock ? "Locked" : "Unlocked"}.`) ] }).catch(() => {});
  }

  if (id === "ticket_claim") {
    if (ticket.closedAt) return errEp(interaction, "Ticket is closed — reopen it first.");
    if (ticket.claimed && ticket.claimedById !== interaction.user.id) {
      return errEp(interaction, `Already claimed by <@${ticket.claimedById}>.`);
    }
    ticket.claimed = true;
    ticket.claimedById = interaction.user.id;
    await ticket.save().catch(() => {});
    await ticketLog(client, interaction.guild, "Ticket Claimed",
      `> **Ticket:** ${channel} \`#${ticket.ticketNumber}\`\n> **By:** <@${interaction.user.id}>`);
    return interaction.reply({ content: `🤝 Claimed by <@${interaction.user.id}> — they'll handle this one.` }).catch(() => {});
  }

  if (id === "ticket_close") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});
    if (ticket.closedAt) return errEdit(interaction, "Already closed.");
    ticket.closedAt = new Date();
    ticket.closedById = interaction.user.id;
    await ticket.save().catch(() => {});
    if (creator) await channel.permissionOverwrites.edit(creator.id, { ViewChannel: false, SendMessages: false }).catch(() => {});
    const { getOrCreateClosedCategory } = require("../utils/tickets.js");
    const closedCat = await getOrCreateClosedCategory(interaction.guild);
    if (closedCat) await channel.edit({ parent: closedCat.id }).catch(() => {});
    await ticketLog(client, interaction.guild, "Ticket Closed",
      `> **Ticket:** ${channel} \`#${ticket.ticketNumber}\`\n> **Creator:** <@${ticket.creatorId}>\n> **By:** <@${interaction.user.id}>\n> **Category:** ${cat?.name || "unknown"}`);
    await channel.send({
      embeds: [new EmbedBuilder().setColor(client.color).setTitle("Ticket Closed")
        .setDescription(`Closed by <@${interaction.user.id}>. Staff can reopen, pull a transcript, or delete below.`)
        .addFields(
          { name: "Creator", value: `<@${ticket.creatorId}>`, inline: true },
          { name: "Category", value: cat?.name || "unknown", inline: true },
        )],
      components: ticketActionsRow(true),
    }).catch(() => {});
    try { await interaction.message?.edit({ components: [] }).catch(() => {}); } catch {}
    return interaction.editReply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${TICK} | Ticket closed and archived.`)] }).catch(() => {});
  }

  if (id === "ticket_reopen") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});
    if (!ticket.closedAt) return errEdit(interaction, "Ticket is already open.");
    ticket.closedAt = null;
    ticket.closedById = null;
    ticket.locked = false;
    await ticket.save().catch(() => {});
    if (creator) await channel.permissionOverwrites.edit(creator.id, { ViewChannel: true, SendMessages: true }).catch(() => {});
    if (cat?.discordCategoryId) {
      const home = interaction.guild.channels.cache.get(cat.discordCategoryId)
        || await interaction.guild.channels.fetch(cat.discordCategoryId).catch(() => null);
      if (home) await channel.edit({ parent: home.id }).catch(() => {});
    }
    await ticketLog(client, interaction.guild, "Ticket Reopened",
      `> **Ticket:** ${channel} \`#${ticket.ticketNumber}\`\n> **By:** <@${interaction.user.id}>`);
    await channel.send({
      embeds: [new EmbedBuilder().setColor(client.color).setTitle("Ticket Reopened").setDescription(`Reopened by <@${interaction.user.id}>.`)],
      components: ticketActionsRow(false),
    }).catch(() => {});
    try { await interaction.message?.edit({ components: [] }).catch(() => {}); } catch {}
    return interaction.editReply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${TICK} | Ticket reopened.`)] }).catch(() => {});
  }

  if (id === "ticket_transcript" || id === "ticket_delete") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});
    const { dmOk, count } = await sendTranscript(client, interaction.guild, interaction.user, ticket, channel, id === "ticket_delete");
    if (id === "ticket_delete") {
      await interaction.editReply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${TICK} | Transcript archived (\`${count}\` messages)${dmOk ? " + sent to your DMs" : ""}. Deleting in **10 seconds**…`)] }).catch(() => {});
      setTimeout(async () => {
        await channel.delete("Baaz ticket deleted").catch(() => {});
        await Ticket.deleteOne({ channelId: channel.id }).catch(() => {});
      }, 10_000);
      return;
    }
    return interaction.editReply({ embeds: [new EmbedBuilder().setColor(client.color)
      .setDescription(`${TICK} | Transcript archived to logs (\`${count}\` messages)${dmOk ? " + sent to your DMs" : " — **DMs closed**, grab it from the log channel"}.`)] }).catch(() => {});
  }
  return false;
}

// ---------- verification ----------

async function handleVerifyButton(client, interaction) {
  const cfg = await VerificationConfig.findOne({ guildId: interaction.guildId }).catch(() => null);
  if (!cfg?.enabled) return errEp(interaction, "Verification isn't set up on this server.");
  if (cfg.method === "captcha") return errEp(interaction, "This server uses CAPTCHA verification — click **Verify with CAPTCHA**.");
  const role = interaction.guild.roles.cache.get(cfg.roleId)
    || await interaction.guild.roles.fetch(cfg.roleId).catch(() => null);
  const res = await grantVerified(interaction.guild, interaction.member, role);
  if (res.error) return errEp(interaction, res.error);
  if (res.already) return errEp(interaction, "You're already verified!");
  await verifyLog(client, interaction.guild, interaction.user, "button", true);
  return interaction.reply({
    embeds: [new EmbedBuilder().setColor(client.color).setTitle("Welcome! 🎉")
      .setDescription(`**${interaction.user}** is verified — welcome to **${interaction.guild.name}**!\nYou now have access to every channel.`)],
    flags: MessageFlags.Ephemeral,
  }).catch(() => {});
}

async function handleVerifyCaptcha(client, interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});
  const cfg = await VerificationConfig.findOne({ guildId: interaction.guildId }).catch(() => null);
  if (!cfg?.enabled) return errEdit(interaction, "Verification isn't set up on this server.");
  if (cfg.method === "button") return errEdit(interaction, "This server uses one-click verification — click **Verify Now**.");
  const role = interaction.guild.roles.cache.get(cfg.roleId)
    || await interaction.guild.roles.fetch(cfg.roleId).catch(() => null);
  if (!role) return errEdit(interaction, "Verified role not found — ask staff to run verification `fix`.");
  if (interaction.member.roles.cache.has(role.id)) return errEdit(interaction, "You're already verified!");

  const code = generateCaptchaCode();
  putCaptcha(interaction.guildId, interaction.user.id, code);
  const image = createCaptchaImage(code);
  const enterRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`verify_enter:${interaction.guildId}`).setLabel("Enter Code").setStyle(ButtonStyle.Primary).setEmoji("⌨️"),
  );
  // DM-first (keeps the channel clean, proves a real account) with in-channel fallback.
  let dmOk = true;
  try {
    await interaction.user.send({
      embeds: [captchaDMEmbed(client, interaction.guild).setImage("attachment://captcha.png")],
      files: [new AttachmentBuilder(image, { name: "captcha.png" })],
      components: [enterRow],
    }).catch(() => { dmOk = false; });
  } catch { dmOk = false; }

  if (dmOk) {
    return interaction.editReply({ embeds: [new EmbedBuilder().setColor(client.color)
      .setDescription(`${TICK} | **Check your DMs** — I sent a CAPTCHA image.\nClick **Enter Code** there and paste the 6 characters (expires in 10 min).`)] }).catch(() => {});
  }
  return interaction.editReply({
    content: "⚠️ Your DMs are closed — solve it right here instead (enable DMs next time):",
    embeds: [captchaDMEmbed(client, interaction.guild).setImage("attachment://captcha.png")],
    files: [new AttachmentBuilder(image, { name: "captcha.png" })],
    components: [enterRow],
  }).catch(() => {});
}

async function handleVerifyEnter(client, interaction, guildId) {
  const guild = interaction.guild || await client.guilds.fetch(guildId).catch(() => null);
  if (!guild) return errEp(interaction, "Server not found — rejoin and try again.");
  if (!peekCaptcha(guild.id, interaction.user.id)) {
    return errEp(interaction, "No active code — click **Verify with CAPTCHA** again to get a fresh one.");
  }
  const modal = new ModalBuilder().setCustomId(`verify_modal:${guild.id}`).setTitle("Enter Verification Code");
  const input = new TextInputBuilder().setCustomId("verify_code").setLabel("6-character code")
    .setPlaceholder("e.g. aB3xK9").setStyle(TextInputStyle.Short)
    .setMinLength(6).setMaxLength(6).setRequired(true);
  modal.addComponents(new ActionRowBuilder().addComponents(input));
  try {
    await interaction.showModal(modal);
  } catch { /* double-click / expired interaction — safe to ignore */ }
  return true;
}

async function handleVerifyModal(client, interaction, guildId) {
  const guild = await client.guilds.fetch(guildId).catch(() => null);
  if (!guild) {
    return interaction.reply({ content: `${CROSS} | Server not found.`, flags: MessageFlags.Ephemeral }).catch(() => {});
  }
  const member = await guild.members.fetch(interaction.user.id).catch(() => null);
  if (!member) {
    return interaction.reply({ content: `${CROSS} | You're not in that server.`, flags: MessageFlags.Ephemeral }).catch(() => {});
  }
  const cfg = await VerificationConfig.findOne({ guildId: guild.id }).catch(() => null);
  if (!cfg?.enabled) {
    return interaction.reply({ content: `${CROSS} | Verification is disabled here.`, flags: MessageFlags.Ephemeral }).catch(() => {});
  }
  const given = (interaction.fields.getTextInputValue("verify_code") || "").trim();
  const expected = peekCaptcha(guild.id, interaction.user.id);
  if (!expected) {
    return interaction.reply({ content: `${CROSS} | Code expired — click **Verify with CAPTCHA** again.`, flags: MessageFlags.Ephemeral }).catch(() => {});
  }
  if (given !== expected) {
    return interaction.reply({ embeds: [new EmbedBuilder().setColor("Red").setTitle("Incorrect Code")
      .setDescription("That doesn't match the image. Look carefully (case-sensitive) and try again — your code is still valid.")],
      flags: MessageFlags.Ephemeral }).catch(() => {});
  }
  captchaStore.delete(`${guild.id}:${interaction.user.id}`);
  const role = guild.roles.cache.get(cfg.roleId) || await guild.roles.fetch(cfg.roleId).catch(() => null);
  const res = await grantVerified(guild, member, role);
  if (res.error) {
    return interaction.reply({ content: `${CROSS} | ${res.error}`, flags: MessageFlags.Ephemeral }).catch(() => {});
  }
  await verifyLog(client, guild, interaction.user, "captcha", true);
  return interaction.reply({
    embeds: [new EmbedBuilder().setColor(client.color).setTitle("Verified! 🎉")
      .setDescription(`Welcome to **${guild.name}**, ${interaction.user} — every channel is now open to you.`)],
    flags: MessageFlags.Ephemeral,
  }).catch(() => {});
}

// ---------- router (returns true when handled) ----------

module.exports = async (client, interaction) => {
  try {
    if (interaction.isButton?.()) {
      const id = interaction.customId || "";
      if (id.startsWith("ticket_create_")) {
        await handleTicketCreate(client, interaction, id.slice("ticket_create_".length));
        return true;
      }
      if (["ticket_lock", "ticket_unlock", "ticket_claim", "ticket_close", "ticket_reopen", "ticket_transcript", "ticket_delete"].includes(id)) {
        await handleTicketAction(client, interaction);
        return true;
      }
      if (id === "verify_btn") { await handleVerifyButton(client, interaction); return true; }
      if (id === "verify_captcha") { await handleVerifyCaptcha(client, interaction); return true; }
      if (id.startsWith("verify_enter:")) {
        await handleVerifyEnter(client, interaction, id.split(":")[1]);
        return true;
      }
      return false;
    }
    if (interaction.isStringSelectMenu?.() && interaction.customId === "ticket_panel_select") {
      await handleTicketCreate(client, interaction, interaction.values?.[0]);
      return true;
    }
    if (interaction.isModalSubmit?.() && (interaction.customId || "").startsWith("verify_modal:")) {
      await handleVerifyModal(client, interaction, interaction.customId.split(":")[1]);
      return true;
    }
    return false;
  } catch (e) {
    console.error("[TICKETVERIFY]", e?.message || e);
    return true; // swallowed here so interactionCreate doesn't double-reply
  }
};
