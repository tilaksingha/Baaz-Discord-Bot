// Payment activity log → PAYMENT_LOG webhook (.env).
// Logged: who generated which QR (user + UPI ID + amount + note + where),
// QR views, and failures. Fire-and-forget — never breaks the command.

const { EmbedBuilder, WebhookClient } = require("discord.js");

function whereOf(ctx) {
    // ctx: { guild?, user } — guild null means DM.
    if (ctx.guild) return `Server: ${ctx.guild.name} (${ctx.guild.id})`;
    return `DM with ${ctx.user.tag} (${ctx.user.id})`;
}

async function sendPaymentLog(client, { action, user, guild, upiId, amount, note, ok, detail }) {
    try {
        if (!client?.config?.paymentLog) return;
        const web = new WebhookClient({ url: client.config.paymentLog });
        const embed = new EmbedBuilder()
            .setColor(client.color)
            .setTitle(`Payment Log — ${action}`)
            .addFields(
                { name: "User", value: `${user.tag} (${user.id})`, inline: false },
                { name: "Where", value: whereOf({ guild, user }), inline: false },
            )
            .setTimestamp();
        if (upiId) embed.addFields({ name: "UPI ID", value: `\`${upiId}\``, inline: true });
        if (amount !== undefined && amount !== null) {
            embed.addFields({ name: "Amount", value: `₹${Number(amount).toLocaleString("en-IN")}`, inline: true });
        }
        if (note) embed.addFields({ name: "Note", value: String(note).slice(0, 200), inline: false });
        embed.addFields({ name: "Status", value: ok ? "✅ success" : `❌ ${detail || "failed"}`, inline: false });
        await web.send({ embeds: [embed] }).catch(() => {});
    } catch {}
}

module.exports = { sendPaymentLog };
