// Spotify Unlink Command
// Unlinks User's Connected Spotify Profile

const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    MessageFlags,
} = require("discord.js");

module.exports = {
    name: "spotifyunlink",
    category: "Spotify",
    aliases: ["spotify-unlink", "unlinkspotify", "unlink-spotify"],
    cooldown: 5,
    description: "Unlink Your Spotify Profile",

    async execute(message, args, client, prefix) {
        return this.handleUnlink(message, client, message.author);
    },

    async handleUnlink(context, client, user) {
        const profile = client.db.spotify.get(user.id);
        if (!profile || !profile.profileUrl) {
            const container = new ContainerBuilder().addTextDisplayComponents(
                new TextDisplayBuilder().setContent(
                    `**${client.emoji.cross || "❌"} You Do Not Have Any Spotify Profile Linked To Your Account.**`
                ),
            );

            return this.reply(context, container);
        }

        const profileName = profile.displayName ? ` (\`${profile.displayName}\`)` : "";
        client.db.spotify.unlink(user.id);

        const container = new ContainerBuilder().addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `**${client.emoji.check || "✅"} Successfully Unlinked Your Spotify Profile${profileName}.**`
            ),
        );

        return this.reply(context, container);
    },

    async reply(context, container) {
        const payload = {
            components: [container],
            flags: MessageFlags.IsComponentsV2,
        };

        if (context.deferred) {
            return await context.editReply(payload);
        } else if (context.replied) {
            return await context.followUp(payload);
        } else if (typeof context.reply === "function") {
            return await context.reply(payload);
        } else if (context.channel && typeof context.channel.send === "function") {
            return await context.channel.send(payload);
        }
    },
};
