const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    MessageFlags
} = require('discord.js');
const emoji = require('../../emojis');

module.exports = {
    name: 'ping',
    aliases: ['latency', 'pong'],
    description: "Displays The Bot's Various Latencies.",
    category: 'General',

    async execute(message, args, client) {

        const startHeader = new TextDisplayBuilder()
            .setContent(`# <:emoji_23:1546149445530423326> Bot Latency`);

        const loadingBlock = new TextDisplayBuilder()
            .setContent(
                `### <:emoji_23:1546149445530423326> Fetching Real Time Latency And Measuring Infrastructure Metrics\n`
            );

        const loadingContainer = new ContainerBuilder()
            .addTextDisplayComponents(startHeader)
            .addSeparatorComponents(new SeparatorBuilder())
            .addTextDisplayComponents(loadingBlock);

        const msg = await message.reply({
            components: [loadingContainer],
            flags: MessageFlags.IsComponentsV2
        });

        const api_latency = Math.max(0, client.ws?.ping ?? 0);
        const response_time = Math.max(0, msg.createdTimestamp - message.createdTimestamp);

        const [db_latency, lavalink_latency] = await Promise.all([
            (async () => {
                const db_start = performance.now();
                try {
                    if (typeof client.db.ping === 'function') {
                        const ms = await client.db.ping();
                        if (ms >= 0) return ms < 1 ? `${ms.toFixed(2)}ms` : `${Math.round(ms)}ms`;
                    }
                    client.db.db.prepare('SELECT 1').get();
                    const elapsed = performance.now() - db_start;
                    return elapsed < 1 ? `${elapsed.toFixed(3)}ms` : `${Math.round(elapsed)}ms`;
                } catch {
                    return 'Error';
                }
            })(),

            (async () => {
                try {
                    const nodes = client.manager?.shoukaku?.nodes;
                    if (nodes && nodes.size > 0) {
                        const node = Array.from(nodes.values())[0];
                        if (node && node.state === 1) {
                            const start = Date.now();
                            try {
                                await node.rest.resolve('ytsearch:test');
                                return `${Date.now() - start}ms`;
                            } catch {
                                return 'Connected';
                            }
                        }
                    }
                    return 'Disconnected';
                } catch {
                    return 'Error';
                }
            })()
        ]);

        const finalHeader = new TextDisplayBuilder()
            .setContent(`# <:emoji_23:1546149445530423326> Bot Latency`);

        const metricsBlock = new TextDisplayBuilder()
            .setContent(
                `\`\`\`yaml\n` +
                `WebSocket Ping    : ${api_latency}Ms\n` +
                `Roundtrip Latency : ${response_time}Ms\n` +
                `Database Latency  : ${db_latency}\n` +
                `Lavalink Node     : ${lavalink_latency}\n` +
                `\`\`\``
            );

        const container = new ContainerBuilder()
            .addTextDisplayComponents(finalHeader)
            .addSeparatorComponents(new SeparatorBuilder())
            .addTextDisplayComponents(metricsBlock);

        try {
            await msg.edit({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        } catch (error) {
            if (error.code !== 10008) {
                console.error('Error editing ping message:', error);
            }
        }
    },
};
