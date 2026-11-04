// Baaz ™ persistent trial-button handler.
//
// Panels are posted by the owner command sendnoprefix → NOPREFIX_CHANNEL_ID
// and must survive bot restarts — so all "Try Now" clicks are handled HERE
// (wired from interactionCreate.js), never by in-memory collectors in the
// posting commands.
//
// Grants (once-only, 7 days each):
//   redeem_noprefix → NoPrefixSchema { userId, expireAt } (the live access model)

const { MessageFlags, WebhookClient } = require("discord.js");
const NoPrefixSchema = require("../models/NoPrefixSchema.js");
const { activatedEmbed, claimedEmbed } = require("../utils/trialPanels.js");

const TRIAL_DAYS = 7;

function trialLog(client, text) {
    try {
        if (!client?.config?.trialLog) return;
        new WebhookClient({ url: client.config.trialLog })
            .send({ content: text }).catch(() => {});
    } catch {}
}

async function handleNoprefixTrial(client, interaction) {
    const existing = await NoPrefixSchema.findOne({ userId: interaction.user.id }).catch(() => null);
    if (existing) {
        return interaction.reply({ embeds: [claimedEmbed(client, "No Prefix")], flags: MessageFlags.Ephemeral });
    }

    const expiryDate = new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
    await NoPrefixSchema.create({ userId: interaction.user.id, expireAt: expiryDate.getTime() });

    trialLog(client, `🎉 \`${interaction.user.tag}\` (${interaction.user.id}) claimed No Prefix trial (7d).`);
    return interaction.reply({
        embeds: [activatedEmbed(client, "No Prefix", expiryDate, "prefix-free commands everywhere")],
        flags: MessageFlags.Ephemeral,
    });
}

module.exports = async (client, interaction) => {
    if (!interaction.isButton()) return;
    try {
        if (interaction.customId === "redeem_noprefix") return handleNoprefixTrial(client, interaction);
    } catch (err) {
        console.error("[TRIAL] button error:", err);
        try {
            if (!interaction.replied && !interaction.deferred) {
                await interaction.reply({ content: "⚠️ Something went wrong while claiming your trial.", flags: MessageFlags.Ephemeral });
            }
        } catch {}
    }
};
