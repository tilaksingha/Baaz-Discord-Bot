// Baaz ™ trial panels + claim-result cards — one shared premium look.
// Panels: posted once by owners (sendnoprefix).
// Results: ephemeral replies from the persistent trial handler (buttonHandler.js).

const { EmbedBuilder } = require("discord.js");

const GREEN = "#57f287";
const RED = "#ed4245";

function base(client, title) {
    return new EmbedBuilder()
        .setColor(client.color)
        .setTitle(title)
        .setThumbnail(client.user.displayAvatarURL())
        .setImage(client.config.bannerImage)
        .setTimestamp();
}

// ---- panels (public, posted to trial channels) ----

function noprefixPanel(client) {
    return base(client, "No Prefix — 7-Day Trial")
        .setDescription(
            `Run every Baaz ™ command with **no prefix**, for **7 days**.\n\n` +
            `**Duration** — 7 days from activation\n` +
            `**Claims** — one per user, forever\n` +
            `**Unlocks** — prefix-free commands everywhere`
        )
        .setFooter({ text: `${client.config.botName || "Baaz ™"} • Trials`, iconURL: client.user.displayAvatarURL() });
}

// ---- ephemeral claim results ----

function activatedEmbed(client, kind, expiryDate, perks) {
    return new EmbedBuilder()
        .setColor(GREEN)
        .setTitle(`${kind} trial activated`)
        .setThumbnail(client.user.displayAvatarURL())
        .setDescription(
            `Your **7-day ${kind}** trial is live.\n\n` +
            `**Expires** — <t:${Math.floor(expiryDate.getTime() / 1000)}:R>\n` +
            `**Unlocks** — ${perks}`
        )
        .setFooter({ text: `${client.config.botName || "Baaz ™"} • Trials`, iconURL: client.user.displayAvatarURL() });
}

function claimedEmbed(client, kind) {
    return new EmbedBuilder()
        .setColor(RED)
        .setTitle("Already claimed")
        .setThumbnail(client.user.displayAvatarURL())
        .setDescription(
            `You've already claimed your **7-day ${kind}** trial.\n\n` +
            `One trial per user — check an earlier message for your expiry.`
        )
        .setFooter({ text: `${client.config.botName || "Baaz ™"} • Trials`, iconURL: client.user.displayAvatarURL() });
}

module.exports = { noprefixPanel, activatedEmbed, claimedEmbed };
