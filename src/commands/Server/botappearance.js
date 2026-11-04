const { EmbedBuilder, MessageFlags, PermissionsBitField, SlashCommandBuilder } = require("discord.js");
const PremiumGuildSchema = require("../../models/PremiumGuildSchema.js");
const {
    getGuildAppearance,
    setGuildAppearance,
    clearGuildAppearance,
} = require("../../utils/guildAppearance.js");

// Per-server appearance via the GUILD MEMBER endpoint only:
//   PATCH /guilds/{guild.id}/members/@me  (nick / avatar / banner / bio)
// The global bot profile (client.user) is NEVER edited — verified by grep:
// no `user.edit(`, `setAvatar(`, `setBanner(`, `setUsername(` on the bot user.

const URL_RE = /^https?:\/\/\S+$/i;
const MAX_NAME = 32;   // Discord nickname limit
const MAX_BIO = 190;   // Discord per-guild member bio limit
const MAX_BYTES = 8 * 1024 * 1024;
const BIO_CLEAR_WORDS = new Set(["", "clear", "reset", "none", "remove"]);

// ================= shared core (prefix + slash) =================

// Access: bot owner bypass. Otherwise the invoker must hold a
// moderator-level server permission AND the guild must hold active guild
// premium (the managed premium system).
const MOD_PERMS = [
    PermissionsBitField.Flags.Administrator,
    PermissionsBitField.Flags.ManageGuild,
    PermissionsBitField.Flags.ManageMessages,
    PermissionsBitField.Flags.ModerateMembers,
];

function isGuildPremiumActive(doc) {
    if (!doc) return false;
    if (doc.Permanent) return true;
    return Date.now() <= doc.Expire;
}

async function checkAppearanceAccess(client, guild, invokerMember, userId) {
    if ((client.config.ownerIDS || []).includes(userId)) return { allowed: true };
    let member = invokerMember;
    try {
        if (!member && guild) member = await guild.members.fetch(userId);
    } catch {}
    const hasModPerm = !!member && MOD_PERMS.some((f) => member.permissions.has(f));
    if (!hasModPerm) {
        return { allowed: false, reason: "mod" };
    }
    try {
        const guildId = guild?.id;
        if (guildId) {
            const premiumData = await PremiumGuildSchema.findOne({ Guild: guildId }).catch(() => null);
            if (premiumData && isGuildPremiumActive(premiumData)) {
                return { allowed: true };
            }
            if (premiumData && !premiumData.Permanent && Date.now() > premiumData.Expire) {
                await PremiumGuildSchema.deleteOne({ Guild: guildId }).catch(() => {});
            }
        }
        return { allowed: false, reason: "premium" };
    } catch {
        return { allowed: false, reason: "db" };
    }
}

// rawText: "name=X | avatar=Y | avatar_url=Z | ..." — imageUrls fill missing in order.
function parseAppearanceInput(rawText, imageUrls = []) {
    const fields = {};
    const provided = new Set();
    const ignored = [];
    const raw = String(rawText || "").trim();
    if (raw) {
        for (const part of raw.split("|").map((s) => s.trim()).filter(Boolean)) {
            const m = part.match(/^(name|avatar|avatar_url|banner|banner_url|bio)\s*=\s*([\s\S]*)$/i);
            if (!m) { ignored.push(part); continue; }
            const key = m[1].toLowerCase();
            provided.add(key === "avatar_url" ? "avatar" : key === "banner_url" ? "banner" : key);
            fields[key] = m[2].trim();
        }
    }
    // avatar_url/banner_url are URL spellings of avatar/banner
    if (!fields.avatar && fields.avatar_url) fields.avatar = fields.avatar_url;
    if (!fields.banner && fields.banner_url) fields.banner = fields.banner_url;
    for (const key of ["avatar", "banner"]) {
        if (fields[key]) continue;
        const spare = imageUrls.find((u) => u !== fields.avatar && u !== fields.banner);
        if (spare) { fields[key] = spare; fields[key + "_src"] = "attachment"; provided.add(key); }
    }
    delete fields.avatar_url;
    delete fields.banner_url;
    return { fields, ignored, provided };
}

function validateAppearance(fields, provided) {
    if (provided.has("name") && (!fields.name || fields.name.length > MAX_NAME)) {
        return fields.name ? `Name must be 1–**${MAX_NAME}** characters.` : `Name cannot be empty.`;
    }
    for (const k of ["avatar", "banner"]) {
        if (provided.has(k) && fields[k] && !URL_RE.test(fields[k])) {
            return `\`${k}\` must be a valid \`http(s)\` link or an image attachment.`;
        }
    }
    if (provided.has("bio") && fields.bio && fields.bio.length > MAX_BIO) {
        return `Bio must be under **${MAX_BIO}** characters (you sent ${fields.bio.length}).`;
    }
    return null;
}

async function fetchImageBytes(url, label) {
    if (!url || !URL_RE.test(url)) throw new Error(`${label}: URL must start with \`https://\`.`);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) throw new Error(`${label}: download failed (HTTP ${res.status}) — check the link is public.`);
        const type = res.headers.get("content-type") || "";
        if (type && !type.startsWith("image/")) throw new Error(`${label}: link is not an image (${type}).`);
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length < 10) throw new Error(`${label}: image is empty.`);
        if (buf.length > MAX_BYTES) throw new Error(`${label}: image exceeds 8MB.`);
        return buf;
    } catch (e) {
        if (e.message.startsWith(label + ":")) throw e;
        throw new Error(`${label}: could not download image.`);
    } finally {
        clearTimeout(timer);
    }
}

// Applies fields via guild.members.editMe(...) — the ONLY endpoint Discord
// honors for a bot's own per-server avatar/banner/bio/nick
// (PATCH /guilds/{guild.id}/members/@me).
// NOTE: GuildMember.edit() routes anywhere EXCEPT sole-nick to the manage-members
// endpoint, where Discord silently ignores avatar/banner/bio — never use it here.
// Each field is VERIFIED by re-reading the member; only verified changes are
// reported as applied. Returns { applied[], errors[] }.
async function applyAppearance(client, guild, input, authorId) {
    const applied = [];
    const errors = [];
    const audit = {};
    const reason = `botappearance by ${authorId} per-guild`;
    const editMe = (body) => guild.members.editMe({ ...body, reason });

    // 1) Name → per-server nick (global username untouched)
    if (input.name) {
        try {
            await editMe({ nick: input.name });
            const fresh = await refreshMe(guild);
            if (fresh?.nickname === input.name) {
                applied.push(`**Name** → \`${input.name}\``);
                audit.name = input.name;
            } else {
                errors.push("Name: Discord did not apply the nickname (permission or hierarchy)");
            }
        } catch {
            errors.push("Name: missing `Change Nickname` permission or role hierarchy");
        }
    }

    // 2) Avatar → per-server member avatar (global avatar untouched)
    if (input.avatarBytes) {
        try {
            await editMe({ avatar: input.avatarBytes });
            const fresh = await refreshMe(guild);
            if (fresh?.avatar) {
                applied.push(`**Avatar** → updated from ${input.avatarSource}`);
                audit.avatar = input.avatarSource;
            } else {
                errors.push("Avatar: Discord did not apply the image (global avatar untouched)");
            }
        } catch (e) {
            errors.push(`Avatar failed: ${shortErr(e)} (global avatar untouched)`);
        }
    }

    // 3) Banner → per-guild member banner (global banner untouched)
    if (input.bannerBytes) {
        try {
            await editMe({ banner: input.bannerBytes });
            const fresh = await refreshMe(guild);
            if (fresh?.banner) {
                applied.push(`**Banner** → updated from ${input.bannerSource}`);
                audit.banner = input.bannerSource;
            } else {
                errors.push("Banner failed: guild may not support member banners (global untouched)");
            }
        } catch (e) {
            errors.push(`Banner failed: ${shortErr(e)} (global untouched)`);
        }
    }

    // 4) Bio → per-guild member bio (global bio untouched; not re-readable, trust no-throw)
    if (input.bioAction === "set") {
        try {
            await editMe({ bio: input.bioText });
            applied.push(`**Bio** → \`${truncate(input.bioText, 80)}\``);
        } catch (e) {
            errors.push(`Bio failed: ${shortErr(e)} — still stored per-guild, global untouched`);
        }
        audit.bio = input.bioText;
    } else if (input.bioAction === "clear") {
        try {
            await editMe({ bio: "" });
            applied.push("**Bio** → cleared");
        } catch (e) {
            errors.push(`Bio clear failed: ${shortErr(e)} — clearing stored copy anyway`);
        }
        audit.bio = null;
    }

    // Audit copy (display only — appearance lives as Discord member overrides)
    try {
        await setGuildAppearance(guild.id, { ...audit, bio: audit.bio ?? undefined }, authorId);
    } catch {
        errors.push("Audit store failed (database unavailable) — Discord appearance above still stands");
    }

    return { applied, errors, audit };
}

async function refreshMe(guild) {
    try {
        return await guild.members.fetchMe({ force: true });
    } catch {
        return guild.members.me;
    }
}

function shortErr(e) {
    return String(e?.message || e).split("\n")[0].slice(0, 200);
}

function truncate(s, n) {
    s = String(s || "");
    return s.length > n ? s.slice(0, n) + "..." : s;
}

function accessDeniedEmbed(client, reason) {
    const msg = reason === "mod"
        ? `<:icons_cross:1466118143301652584> | You need a **moderator-level** server permission (Administrator, Manage Server, Manage Messages or Timeout Members) to use this.`
        : reason === "premium"
        ? `<:icons_cross:1466118143301652584> | This server needs **premium** — ask the server owner to upgrade via the support server, or contact the bot owner.`
        : `<:icons_cross:1466118143301652584> | Couldn't verify access — database is temporarily unavailable. Try again in a bit.`;
    return new EmbedBuilder().setColor(client.color).setDescription(msg);
}

// Current per-server state (live member data + audit DB), compact + readable.
async function currentStateEmbed(client, guild, prefix) {
    const me = guild.members.me;
    const botUser = client.user;
    let auditBio = null;
    try {
        const doc = await getGuildAppearance(guild.id);
        if (doc?.bio) auditBio = doc.bio;
    } catch {}
    const embed = new EmbedBuilder()
        .setColor(client.color)
        .setTitle(`Appearance in ${guild.name} — per-server`)
        .setThumbnail(me?.displayAvatarURL() || botUser.displayAvatarURL())
        .setDescription(
            `**Nick:** \`${me?.nickname || "(none)"}\` (global: \`${botUser.username}\`)\n` +
            `**Avatar:** \`${me?.avatar ? "custom here" : "global"}\`  •  ` +
            `**Banner:** \`${me?.banner ? "custom here" : "global/none"}\`  •  ` +
            `**Bio:** ` + (auditBio ? "`" + truncate(auditBio, 80) + "`" : "`not set`")
        )
        .addFields({
            name: "Change it (this server only)",
            value: `\`${prefix}botappearance name=Helper | avatar=<link> | banner=<link> | bio=text\`  •  \`bio=clear\` resets bio  •  attach images instead of links`,
            inline: false,
        })
        .setFooter({ text: "Per-server only • global profile untouched • mods + premium" });
    return embed;
}

// ================= command module (dual: prefix + slash) =================

module.exports = {
    name: "botappearance",
    aliases: ["botapp", "appearance"],
    description: "Change Baaz ™ PER-SERVER appearance (premium + owners) — global untouched",
    category: "Server",
    cooldown: 5,

    // ---------- prefix / noprefix path ----------
    run: async (client, message, args, prefix) => {
        const cross = "<:icons_cross:1466118143301652584>";
        if (!message.guild) {
            return message.reply({
                embeds: [new EmbedBuilder().setColor(client.color)
                    .setDescription(`${cross} | Guild only — use this command **in a server** (not DM). It edits the bot's per-server profile; the global profile is never touched.`)],
            });
        }

        const sub = (args[0] || "").toLowerCase();
        const images = message.attachments
            .filter((a) => a.contentType && a.contentType.startsWith("image/"))
            .map((a) => a.url);

        // No fields (or show) → current per-server state + help (public, like the reference)
        if (!args.length || sub === "show") {
            return message.reply({ embeds: [await currentStateEmbed(client, message.guild, prefix)] });
        }

        const access = await checkAppearanceAccess(client, message.guild, message.member, message.author.id);
        if (!access.allowed) {
            return message.reply({ embeds: [accessDeniedEmbed(client, access.reason)] });
        }

        if (sub === "reset" || sub === "clear") {
            return resetAppearance(client, message.guild, message.author.id,
                (payload) => message.reply(payload));
        }

        const { fields, ignored, provided } = parseAppearanceInput(args.join(" "), images);
        if (!provided.has("name") && !provided.has("avatar") && !provided.has("banner") && !provided.has("bio")) {
            return message.reply({ embeds: [await currentStateEmbed(client, message.guild, prefix)] });
        }
        const err = validateAppearance(fields, provided);
        if (err) {
            return message.reply({
                embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${err}`)],
            });
        }

        const input = await resolveInput(fields, provided, images);
        if (input.error) {
            return message.reply({
                embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${input.error}`)],
            });
        }
        const { applied, errors } = await applyAppearance(client, message.guild, input, message.author.id);
        return message.reply({ embeds: [resultEmbed(client, message.guild, message.author, applied, errors, ignored)] });
    },

    // ---------- slash path ----------
    data: new SlashCommandBuilder()
        .setName("botappearance")
        .setDescription("Change Baaz ™ PER-SERVER appearance (premium + owners) — global untouched")
        .addSubcommand((s) => s.setName("set").setDescription("Set per-server fields (this guild only)")
            .addStringOption((o) => o.setName("name").setDescription(`Per-server nickname (1-${MAX_NAME} chars)`).setMaxLength(MAX_NAME))
            .addAttachmentOption((o) => o.setName("avatar").setDescription("Avatar image file (<8MB, this guild only)"))
            .addStringOption((o) => o.setName("avatar_url").setDescription("Avatar CDN link (this guild only)"))
            .addAttachmentOption((o) => o.setName("banner").setDescription("Banner image file (<8MB, this guild only)"))
            .addStringOption((o) => o.setName("banner_url").setDescription("Banner CDN link (this guild only)"))
            .addStringOption((o) => o.setName("bio").setDescription(`Per-server bio (max ${MAX_BIO}; 'clear' resets)`).setMaxLength(MAX_BIO)))
        .addSubcommand((s) => s.setName("show").setDescription("View this server's current appearance"))
        .addSubcommand((s) => s.setName("reset").setDescription("Clear this server's appearance")),

    slashRun: async (client, interaction) => {
        const cross = "<:icons_cross:1466118143301652584>";
        if (!interaction.guild) {
            return interaction.reply({
                embeds: [new EmbedBuilder().setColor(client.color)
                    .setDescription(`${cross} | Guild only — use this command **in a server** (not DM).`)],
                flags: MessageFlags.Ephemeral,
            });
        }
        const sub = interaction.options.getSubcommand();

        if (sub === "show") {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            return interaction.editReply({ embeds: [await currentStateEmbed(client, interaction.guild, "/")] });
        }

        const access = await checkAppearanceAccess(client, interaction.guild, interaction.member, interaction.user.id);
        if (!access.allowed) {
            return interaction.reply({ embeds: [accessDeniedEmbed(client, access.reason)], flags: MessageFlags.Ephemeral });
        }
        await interaction.deferReply();

        if (sub === "reset") {
            return resetAppearance(client, interaction.guild, interaction.user.id,
                (payload) => interaction.editReply(payload));
        }

        // set — attachment wins over URL for the same field (mirrors reference)
        const getAtt = (k) => interaction.options.getAttachment(k);
        const avatarAtt = getAtt("avatar");
        const bannerAtt = getAtt("banner");
        const fields = {
            name: interaction.options.getString("name") || "",
            avatar: interaction.options.getString("avatar_url") || "",
            banner: interaction.options.getString("banner_url") || "",
            bio: interaction.options.getString("bio") ?? undefined,
        };
        const provided = new Set();
        if (fields.name) provided.add("name");
        if (avatarAtt || fields.avatar) provided.add("avatar");
        if (bannerAtt || fields.banner) provided.add("banner");
        if (fields.bio !== undefined) provided.add("bio");
        if (provided.size === 0) {
            return interaction.editReply({ embeds: [await currentStateEmbed(client, interaction.guild, "/")] });
        }

        const images = [];
        if (avatarAtt) images.push({ field: "avatar", url: avatarAtt.url, name: avatarAtt.name });
        if (bannerAtt) images.push({ field: "banner", url: bannerAtt.url, name: bannerAtt.name });
        const input = await resolveSlashInput(fields, images);
        if (input.error) {
            return interaction.editReply({
                embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${input.error}`)],
            });
        }
        const { applied, errors } = await applyAppearance(client, interaction.guild, input, interaction.user.id);
        return interaction.editReply({ embeds: [resultEmbed(client, interaction.guild, interaction.user, applied, errors, [])] });
    },
};

// Resolve prefix fields (URLs) + leftover attachments into input for applyAppearance.
async function resolveInput(fields, provided, images) {
    const input = {};
    if (provided.has("name")) input.name = fields.name;
    if (provided.has("bio")) {
        const raw = String(fields.bio ?? "").trim();
        if (BIO_CLEAR_WORDS.has(raw.toLowerCase())) {
            input.bioAction = "clear";
        } else {
            input.bioAction = "set";
            input.bioText = raw;
        }
    }
    // URL strings first; attachments already folded into fields.avatar/banner by the parser
    for (const key of ["avatar", "banner"]) {
        if (!provided.has(key) || !fields[key]) continue;
        const label = key === "avatar" ? "Avatar" : "Banner";
        try {
            input[key + "Bytes"] = await fetchImageBytes(fields[key], label);
            input[key + "Source"] = fields[key + "_src"] === "attachment" ? "attachment upload" : "link";
        } catch (e) {
            return { error: e.message };
        }
    }
    return input;
}

// Resolve slash fields + attachments (attachment wins per field).
async function resolveSlashInput(fields, images) {
    const input = {};
    if (fields.name) input.name = fields.name.trim();
    if (fields.bio !== undefined) {
        const raw = String(fields.bio ?? "").trim();
        if (BIO_CLEAR_WORDS.has(raw.toLowerCase())) {
            input.bioAction = "clear";
        } else {
            input.bioAction = "set";
            input.bioText = raw;
        }
    }
    for (const key of ["avatar", "banner"]) {
        const att = images.find((a) => a.field === key);
        const label = key === "avatar" ? "Avatar" : "Banner";
        try {
            if (att) {
                if (att.url && !URL_RE.test(att.url)) throw new Error(`${label}: bad attachment URL.`);
                if (att.name && att.name.length > 0 && /\.(png|jpg|jpeg|webp|gif)$/i.test(att.name) === false) {
                    // fall through to download — Discord validates the bytes
                }
                input[key + "Bytes"] = await fetchImageBytes(att.url, label);
                input[key + "Source"] = `attachment ${att.name || "upload"}`;
            } else if (fields[key]) {
                input[key + "Bytes"] = await fetchImageBytes(fields[key], label);
                input[key + "Source"] = `link`;
            }
        } catch (e) {
            return { error: e.message };
        }
    }
    return input;
}

async function resetAppearance(client, guild, authorId, send) {
    const tick = "<:check:1466333427304497153>";
    const errors = [];
    const applied = [];
    try {
        await guild.members.editMe(
            { nick: null, avatar: null, banner: null, bio: "" },
            `botappearance reset by ${authorId} per-guild`
        );
        const fresh = await refreshMe(guild);
        if (!fresh?.nickname) applied.push("**Name** → nickname restored");
        else errors.push("Name: nickname could not be restored");
        if (!fresh?.avatar) applied.push("**Avatar** → override cleared");
        else errors.push("Avatar: override could not be cleared");
        if (!fresh?.banner) applied.push("**Banner** → override cleared");
        else errors.push("Banner: override could not be cleared (guild may not support member banners)");
        applied.push("**Bio** → cleared");
    } catch (e) {
        errors.push(`Reset failed: ${shortErr(e)} (global untouched)`);
    }
    try {
        await clearGuildAppearance(guild.id);
    } catch {
        errors.push("Audit store failed (database unavailable) — Discord reset above still stands");
    }
    return send({
        embeds: [new EmbedBuilder().setColor(client.color)
            .setTitle(`${tick} Appearance reset — ${guild.name}`)
            .setDescription(
                (applied.length ? applied.join("\n") + "\n\n" : "") +
                (errors.length ? errors.join("\n") : "") +
                "\n*Per-server only • global untouched*"
            )
            .setFooter({ text: "Per-server only • global untouched" })],
    });
}

// Compact success embed showing the ACTUAL new per-server avatar + banner.
function resultEmbed(client, guild, author, applied, errors, ignored) {
    const tick = "<:check:1466333427304497153>";
    const me = guild.members.me;
    const embed = new EmbedBuilder()
        .setColor(client.color)
        .setTitle(`${tick} Appearance updated — ${guild.name}`)
        .setThumbnail(me?.displayAvatarURL() || client.user.displayAvatarURL());
    try {
        const b = me?.bannerURL?.();
        if (b) embed.setImage(b);
    } catch {}
    const lines = [];
    if (applied.length) lines.push(applied.join("\n"));
    if (errors.length) lines.push(errors.join("\n"));
    if (!lines.length) lines.push("No valid fields were applied.");
    lines.push("\n*Per-server only • global untouched*");
    embed.setDescription(lines.join("\n").slice(0, 2000));
    if (ignored && ignored.length) {
        embed.setFooter({ text: `Ignored: ${ignored.join(", ").slice(0, 80)} • per-server only` });
    } else {
        embed.setFooter({ text: "Per-server only • global untouched" });
    }
    return embed;
}
