const {
    ContainerBuilder,
    TextDisplayBuilder,
    MessageFlags
} = require("discord.js");

module.exports = {
    name: "likeall",
    category: "Favourite",
    description: "Add All Songs From The Current Queue To Your Favorites",
    args: false,
    usage: "",
    aliases: ["lall", "likequeue"],
    userPerms: [],
    owner: false,
    player: true,
    inVoiceChannel: true,
    sameVoiceChannel: true,

    async execute(message, args, client, prefix) {
        const userId = message.author.id;

        try {
            const player = client.manager.players.get(message.guild.id);
            if (!player || !player.queue) {
                const errorDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.cross} There Is No Queue To Add To Favorites!**`);

                const container = new ContainerBuilder()
                    .addTextDisplayComponents(errorDisplay);

                return message.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            }

            const queueTracks = Array.isArray(player.queue) ? player.queue : (player.queue?.tracks || []);
            const tracks = [player.queue.current, ...queueTracks].filter(track => Boolean(track));
            if (tracks.length === 0) {
                const errorDisplay = new TextDisplayBuilder()
                    .setContent(`**${client.emoji.cross} There Are No Songs In The Queue!**`);

                const container = new ContainerBuilder()
                    .addTextDisplayComponents(errorDisplay);

                return message.reply({
                    components: [container],
                    flags: MessageFlags.IsComponentsV2
                });
            }

            let songs = client.db.liked.get(userId);
            if (!songs) songs = [];

            let addedCount = 0;
            let alreadyLikedCount = 0;

            const existingUrls = new Set(songs.map(song => song.url));

            for (const track of tracks) {
                if (track.uri && !existingUrls.has(track.uri)) {
                    songs.push({
                        title: track.title,
                        url: track.uri,
                        duration: track.length || track.duration,
                        thumbnail: track.thumbnail,
                        author: track.author
                    });
                    existingUrls.add(track.uri);
                    addedCount++;
                } else if (track.uri && existingUrls.has(track.uri)) {
                    alreadyLikedCount++;
                }
            }

            if (addedCount > 0) {
                client.db.liked.set(userId, songs);
            }

            let description = ``;
            if (addedCount > 0) {
                description += `**${client.emoji.check} Added \`${addedCount}\` Songs To Your Favorites.**\n`;
            }
            if (alreadyLikedCount > 0) {
                description += `**${client.emoji.info} \`${alreadyLikedCount}\` Songs Were Already In Your Favorites.**\n`;
            }

            const resultDisplay = new TextDisplayBuilder()
                .setContent(description);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(resultDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });

        } catch (err) {
            console.error(err);

            const errorDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.cross} An Error Occurred While Adding Songs To Favorites!**`);

            const container = new ContainerBuilder()
                .addTextDisplayComponents(errorDisplay);

            return message.reply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        }
    }
};
