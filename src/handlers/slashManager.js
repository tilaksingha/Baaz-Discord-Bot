// Baaz ™ global slash manager.
//
// GLOBAL level (this file): discovers every command's individual slash definition,
// deploys them globally, routes ChatInputCommand interactions, and enforces the
// shared guards (blacklist, cooldown, permissions, premium, VC, owner-only, logging).
//
// INDIVIDUAL level (each command file): exports `data` (SlashCommandBuilder) +
// `slashRun(client, interaction, player)`. Field-specific options/choices/attachments
// live in the command file — one-size-fits-all is intentionally avoided.
//
// Prefix/noprefix (`run`/`execute`) keeps working untouched — slash is an extra path.

const fs = require("fs");
const path = require("path");
const {
  Collection,
  EmbedBuilder,
  MessageFlags,
  PermissionsBitField,
  REST,
  Routes,
  WebhookClient
} = require("discord.js");

const COMMANDS_DIR = path.join(__dirname, "..", "commands");
const con = require("../console/designerConsole");
const { isUnknownInteractionError } = require("../utils/interactionHelper.js");

// Commands exempt from the voice-related permission precheck (mirrors messageCreate.js)
const PERM_EXEMPT = ["help", "stats", "ping", "invite", "support"];

// ---------- discovery ----------

function collectSlashDefinitions() {
    const out = [];
    if (!fs.existsSync(COMMANDS_DIR)) return out;
    for (const folder of fs.readdirSync(COMMANDS_DIR)) {
        const dir = path.join(COMMANDS_DIR, folder);
        if (!fs.statSync(dir).isDirectory()) continue;
        for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".js"))) {
            try {
                const mod = require(path.join(dir, file));
                // TEMPORARILY REMOVED-SLASH support: files flagged with
                // `slashDisabled: true` keep prefix `run` working but are
                // skipped for global slash deploy (frees 100-command slots).
                if (mod && mod.slashDisabled) continue;
                if (mod && mod.data && typeof mod.slashRun === "function") {
                    out.push({ folder, file, name: mod.data.name, json: mod.data.toJSON(), command: mod });
                }
            } catch (err) {
                con.error("SLASH", `load ${folder}/${file} — ${err.message}`);
            }
        }
    }
    return out;
}

function loadSlashCommands(client) {
    client.slashCommands = new Collection();
    for (const def of collectSlashDefinitions()) {
        if (client.slashCommands.has(def.name)) {
            con.warn("SLASH", `duplicate "${def.name}" (${def.folder}/${def.file}) — skipped`);
            continue;
        }
        client.slashCommands.set(def.name, def.command);
    }
    con.ok("SLASH", `${client.slashCommands.size} slash command(s) ready`);
    return client.slashCommands;
}

// ---------- global deploy (application commands) ----------

async function deploySlashCommands() {
    try { require("dotenv").config(); } catch {}
    const token = process.env.TOKEN;
    const clientId = process.env.CLIENT_ID;
    if (!token || !clientId) {
        console.log("[SLASH] deploy skipped — TOKEN or CLIENT_ID missing in .env");
        return { deployed: 0, skipped: true };
    }
    const defs = collectSlashDefinitions();
    const body = defs.map((d) => d.json);
    const rest = new REST({ version: "10" }).setToken(token);
    await rest.put(Routes.applicationCommands(clientId), { body });
    con.ok("SLASH", `deployed ${body.length} global command(s)`);
    return { deployed: body.length, skipped: false, names: defs.map((d) => "/" + d.name) };
}

// ---------- interaction router + shared guards ----------

async function safeSlashError(interaction, text) {
    const payload = { content: text, flags: MessageFlags.Ephemeral };
    try {
        if (interaction.replied || interaction.deferred) await interaction.followUp(payload);
        else await interaction.reply(payload);
    } catch (err) {
        // An expired or already-acknowledged interaction cannot be responded to — Discord rejects it.
        // Surface anything else so production failures are visible instead of silently swallowed.
        if (!isUnknownInteractionError(err)) {
            con.error("SLASH", `error response failed — ${con.shortError(err)}`);
        }
    }
}

async function handleChatInput(client, interaction) {
    const command = client.slashCommands?.get(interaction.commandName);
    if (!command) return safeSlashError(interaction, "� Unknown command.");

    try {
        // DMs only for commands explicitly flagged allowDM (e.g. Payments).
        const inDM = !interaction.guild;
        if (inDM && !command.allowDM) return safeSlashError(interaction, "� This command can only be used in a server.");

        const BlacklistUserSchema = require("../models/BlacklistUserSchema.js");
        const BlacklistServerSchema = require("../models/BlacklistServerSchema.js");

        if (await BlacklistUserSchema.findOne({ userId: interaction.user.id }).catch(() => null)) {
            return safeSlashError(interaction, "You are not allowed to use this command.");
        }
        if (!inDM && await BlacklistServerSchema.findOne({ serverId: interaction.guild.id }).catch(() => null)) {
            return safeSlashError(interaction, "This server is not allowed to use Baaz commands.");
        }

        // --- owner-only flag (prefix relies on per-command self-checks; manager enforces for slash)
        if (command.ownerOnly && !(client.config.ownerIDS || []).includes(interaction.user.id)) {
            return safeSlashError(interaction, "This command is owner-only.");
        }

        // --- permission precheck (mirrors prefix exempt list; servers only)
        if (!inDM && !PERM_EXEMPT.includes(command.name)) {
            const required = [
                PermissionsBitField.Flags.SendMessages,
                PermissionsBitField.Flags.ViewChannel,
                PermissionsBitField.Flags.EmbedLinks,
                PermissionsBitField.Flags.Connect,
                PermissionsBitField.Flags.Speak,
            ];
            const missing = interaction.guild.members.me?.permissions.missing(required) || [];
            if (missing.length > 0) {
                return interaction.reply({
                    flags: MessageFlags.Ephemeral,
                    embeds: [new EmbedBuilder().setColor("Red").setTitle("� Missing Permissions")
                        .setDescription(`I need:\n\n${missing.map((p) => `\`${p}\``).join(", ")}`)],
                });
            }
        }

        // --- guild premium flag (servers only)
        if (!inDM && command.premium) {
            const PremiumGuildSchema = require("../models/PremiumGuildSchema.js");
            const premiumData = await PremiumGuildSchema.findOne({ Guild: interaction.guild.id }).catch(() => null);
            if (!premiumData) {
                return interaction.reply({
                    flags: MessageFlags.Ephemeral,
                    embeds: [new EmbedBuilder().setColor(client.color).setTitle("Premium Required")
                        .setDescription(`You've discovered an exclusive **premium command**.\n\n[Click here to upgrade](${client.config.supportServer || client.config.ssLink})`)],
                });
            }
            if (!premiumData.Permanent && Date.now() > premiumData.Expire) {
                await PremiumGuildSchema.deleteOne({ Guild: interaction.guild.id }).catch(() => {});
                return interaction.reply({
                    flags: MessageFlags.Ephemeral,
                    embeds: [new EmbedBuilder().setColor(client.color).setDescription(`Your premium subscription has expired.`)],
                });
            }
        }

        // --- cooldowns (slash namespace, owner bypass)
        if (!(client.config.ownerIDS || []).includes(interaction.user.id)) {
            if (!client.slashCooldowns) client.slashCooldowns = new Collection();
            if (!client.slashCooldowns.has(command.name)) client.slashCooldowns.set(command.name, new Collection());
            const now = Date.now();
            const timestamps = client.slashCooldowns.get(command.name);
            const cooldownAmount = (command.cooldown || 5) * 1000;
            if (timestamps.has(interaction.user.id)) {
                const expiration = timestamps.get(interaction.user.id) + cooldownAmount;
                if (now < expiration) {
                    return safeSlashError(interaction, `� Wait **${((expiration - now) / 1000).toFixed(1)}s** before using this again.`);
                }
            }
            timestamps.set(interaction.user.id, now);
            setTimeout(() => timestamps.delete(interaction.user.id), cooldownAmount);
        }

        // --- member / bot permission flags (servers only — no member in DMs)
        if (!inDM && command.userPermissions && !interaction.member.permissions.has(PermissionsBitField.resolve(command.userPermissions))) {
            return safeSlashError(interaction, `� | You don't have permission for this command.`);
        }
        if (!inDM && command.botPermissions && !interaction.guild.members.me.permissions.has(PermissionsBitField.resolve(command.botPermissions))) {
            return safeSlashError(interaction, `� | I don't have required permissions.`);
        }

        // --- voice checks (servers only)
        if (!inDM && command.inVc && !interaction.member.voice?.channel) {
            return safeSlashError(interaction, `🎧 Join a voice channel first.`);
        }
        if (!inDM && command.sameVc && interaction.guild.members.me?.voice?.channel &&
            interaction.member.voice?.channelId !== interaction.guild.members.me.voice.channel.id) {
            return safeSlashError(interaction, `� | You must be in the same VC as me.`);
        }

        // --- restricted / ignored channels (servers only)
        if (!inDM) {
        const RestrictionSchema = require("../models/RestrictionSchema.js");
        const IgnoreChannelSchema = require("../models/IgnoreChannelSchema.js");
        const restrictionData = await RestrictionSchema.findOne({ guildId: interaction.guild.id }).catch(() => null);
        if (restrictionData?.restrictedTextChannels?.includes(interaction.channelId)) {
            return safeSlashError(interaction, `🚫 | Commands disabled here.`);
        }
        if (await IgnoreChannelSchema.findOne({ guildId: interaction.guild.id, channelId: interaction.channelId }).catch(() => null)) {
            return safeSlashError(interaction, `⚠� | Commands disabled in this channel.`);
        }
        }

        // --- dispatch to the command's individual slash handler
        const player = !inDM ? client.manager?.players.get(interaction.guild.id) : undefined;
        await command.slashRun(client, interaction, player);

        // --- command log (same webhook as prefix, tagged [SLASH])
        try {
            if (client.config.cmd_log) {
                const commandlogs = new WebhookClient({ url: `${client.config.cmd_log}` });
                const where = inDM
                    ? `DM with ${interaction.user.tag} (${interaction.user.id})`
                    : `Guild: ${interaction.guild.name} (${interaction.guild.id})\nChannel: ${interaction.channel?.name} (${interaction.channelId})`;
                await commandlogs.send({
                    embeds: [new EmbedBuilder().setTitle("Command Logs [SLASH]").setColor(client.color)
                        .addFields([{ name: "Information",
                            value: `Author: ${interaction.user.tag}\nCommand: \`/${interaction.commandName}\`\n${where}` }])
                        .setThumbnail(inDM ? null : interaction.guild.iconURL({ dynamic: true }))],
                }).catch(() => {});
            }
        } catch {}
    } catch (err) {
        // One concise line in terminal (full detail still goes to the error webhook via client.js)
        con.error("SLASH", `/${interaction.commandName} — ${con.shortError(err, 2)}`);
        return safeSlashError(interaction, "� | An error occurred while executing the command.");
    }
}

// Default export keeps the `require("../handlers/x")(client)` convention.
function slashHandler(client) {
    loadSlashCommands(client);
}
slashHandler.collectSlashDefinitions = collectSlashDefinitions;
slashHandler.loadSlashCommands = loadSlashCommands;
slashHandler.deploySlashCommands = deploySlashCommands;
slashHandler.handleChatInput = handleChatInput;

module.exports = slashHandler;
