const {
    MessageFlags,
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder
} = require('discord.js');
const emoji = require('../../emojis');

module.exports = {
    name: 'badge',
    description: 'Add Or Remove Badges From A User.',
    category: 'Owner',
    usage: 'badge <add|remove> <user> <badge_name>',
    example: 'badge add @user Staff',
    owner: true,

    async execute(message, args, client) {
        const prefix = client.prefix;
        const user = message.author;
        const validRanks = ['Owner', 'Developer', 'Manager', 'Admin', 'Staff', 'VIP'];

        if (!args[0] || !['add', 'remove', 'show', 'list'].includes(args[0].toLowerCase())) {
            const container = new ContainerBuilder()
                .addTextDisplayComponents(new TextDisplayBuilder().setContent(`**${emoji.info} Usage: \`${prefix}Badge <Add|Remove|Show|List> [User] [Badge]\`**`));

            return message.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
        }

        const action = args[0].toLowerCase();

        if (action === 'list') {
            const systemBadges = ['Owner', 'Developer', 'Manager', 'Admin', 'Staff', 'VIP'];
            const badgeStr = systemBadges.map(b => `${emoji[b.toLowerCase()] || ''} \`${b}\``).join(' ');

            const container = new ContainerBuilder()
                .addTextDisplayComponents(new TextDisplayBuilder().setContent(`**${emoji.info} Available Badges:** ${badgeStr}`));

            return message.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
        }

        const targetId = args[1]?.replace(/[<@!>]/g, '');
        if (!targetId) {
            const container = new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(`**${emoji.warn} Please Provide A User.**`));
            return message.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
        }

        const targetUser = await client.users.fetch(targetId).catch(() => null);
        if (!targetUser) {
            const container = new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(`**${emoji.warn} User Not Found.**`));
            return message.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
        }

        if (action === 'show') {
            const profile = client.db.profiles.get(targetUser.id);
            const badges = profile?.badges || [];
            const rank = (profile?.rank && profile?.rank !== 'User') ? profile.rank : null;

            const badgeStr = badges.length > 0 ? badges.join(', ') : 'None';
            const statusStr = rank ? `**Rank:** \`${rank}\` • **Badges:** ${badgeStr}` : `**Badges:** ${badgeStr}`;

            const container = new ContainerBuilder()
                .addTextDisplayComponents(new TextDisplayBuilder().setContent(`**${emoji.info} Status For ${targetUser.username}:** ${statusStr}`));

            return message.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
        }

        const badgeName = args.slice(2).join(' ');
        if (!badgeName) {
            const container = new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(`${emoji.warn} Please Provide A Name.`));
            return message.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
        }

        const getBase = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
        const matchedRank = validRanks.find(r => getBase(r) === getBase(badgeName));

        let profile = client.db.profiles.get(targetUser.id);
        if (!profile) profile = { userId: targetUser.id, badges: [], rank: 'User' };

        if (action === 'add') {
            if (profile.badges.includes(badgeName)) {
                const container = new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(`${emoji.warn} **${targetUser.username}** Already Has The **${badgeName}** Badge.`));
                return message.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
            }
            profile.badges.push(badgeName);
            client.db.profiles.set(targetUser.id, profile);
            const container = new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(`${emoji.check} Success! Added Badge **${badgeName}** For **${targetUser.username}**.`));
            return message.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });

        } else if (action === 'remove') {
            const idx = profile.badges.indexOf(badgeName);
            if (idx === -1) {
                const container = new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(`${emoji.warn} **${targetUser.username}** Does Not Have The **${badgeName}** Badge.`));
                return message.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
            }

            profile.badges.splice(idx, 1);
            client.db.profiles.set(targetUser.id, profile);
            const container = new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(`${emoji.check} Success! Removed Badge **${badgeName}** From **${targetUser.username}**.`));
            return message.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
        }
    }
};
