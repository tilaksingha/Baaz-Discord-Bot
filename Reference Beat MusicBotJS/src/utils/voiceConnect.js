const {
    ContainerBuilder,
    TextDisplayBuilder,
    MessageFlags
} = require('discord.js');

async function updateVoiceChannel(client, player, restore = false) {
    try {
        const vcStatus = client.db.vcstatus.get(player.guildId);
        if (!vcStatus) return;

        const channel = client.channels.cache.get(player.voiceId);
        if (!channel || !channel.manageable) return;

        if (restore) {
            const defaultName = channel.name.replace(/🎵\s*.*$/, '').trim();
            await channel.setName(defaultName);
        } else {
            return;
        }
    } catch (error) {
        console.error('Error updating voice channel:', error);
    }
}

module.exports = {
    connectToVoice: async function (player, message, client) {
        try {
            const userVoiceId = message.member?.voice?.channel?.id;
            if (!userVoiceId) {
                throw new Error('You must be in a voice channel to use this command');
            }

            const is247 = client.db.twofourseven.get(message.guild.id);

            if (player.connected && player.voiceId === userVoiceId) {
                return true;
            }

            if (player.connected && player.voiceId !== userVoiceId) {
                if (is247) {
                    throw new Error('Bot is in 24/7 mode. Please join the bot\'s voice channel');
                } else {
                    await player.setVoiceChannel(userVoiceId);
                    return true;
                }
            }


            if (!player.connected) {
                try {
                    await player.connect();

                    if (is247) {
                        client.db.twofourseven.set(message.guild.id, {
                            textId: message.channel.id,
                            voiceId: userVoiceId
                        });
                    }
                } catch (err) {
                    console.error('Connection error:', err);
                    throw new Error('Failed to establish connection');
                }
            }


            if (!player.connected) {
                throw new Error('Failed to establish connection');
            }

            return true;
        } catch (error) {
            console.error('Voice connection error:', error);

            const errorDisplay = new TextDisplayBuilder()
                .setContent(`**${client.emoji.cross} ${error.message}**`);

            const errorContainer = new ContainerBuilder()
                .addTextDisplayComponents(errorDisplay);

            await message.channel.send({
                components: [errorContainer],
                flags: MessageFlags.IsComponentsV2
            }).catch(() => null);

            throw error;
        }
    },
    updateVoiceChannel
}
