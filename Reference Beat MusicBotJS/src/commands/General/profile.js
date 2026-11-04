const {
    AttachmentBuilder,
    ContainerBuilder,
    TextDisplayBuilder,
    MessageFlags
} = require('discord.js');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const axios = require('axios');
const emoji = require('../../emojis');

module.exports = {
    name: 'profile',
    aliases: ['pr'],
    description: "Displays Your Custom Bot Profile Image.",
    category: 'General',

    async execute(message, args, client) {
        try {
            let user;
            try {
                user = message.mentions?.users?.first()
                    || (args[0] && await client.users.fetch(args[0]).catch(() => null))
                    || message.author;
            } catch {
                user = message.author;
            }

            const member = await message.guild?.members?.fetch(user.id).catch(() => null);
            const presence = member?.presence;
            const status = presence?.status || 'offline';
            const isStreaming = presence?.activities?.some(a => a.type === 1) || false;
            const activeStatus = isStreaming ? 'streaming' : status;

            // Safe database fetch
            let profileData = null;
            let npData = null;
            try {
                profileData = client.db?.profiles?.get?.(user.id) || null;
                npData = client.db?.noprefix?.getGlobal?.(user.id) || client.db?.noprefix?.get?.(user.id, 'GLOBAL') || null;
            } catch (err) {
                console.error("[Profile DB Fetch Error]:", err.message);
            }

            const isOwner = client.isOwner
                ? client.isOwner(user.id)
                : (Array.isArray(client.owners) && client.owners.includes(user.id)) || client.config?.ownerID?.includes?.(user.id);

            const rank = profileData?.rank || "User";
            const rawBio = profileData?.bio;
            const bio = (rawBio && rawBio !== 'No bio set' && rawBio !== 'No Bio Is Set.') ? rawBio : null;
            const hasNp = !!npData && (!npData.expiresAt || new Date(npData.expiresAt).getTime() > Date.now());

            // 1. Fetch User Avatar safely
            let avatarImg = null;
            try {
                const avatarUrl = user.displayAvatarURL({ extension: 'png', size: 512, forceStatic: true });
                const res = await axios.get(avatarUrl, { responseType: 'arraybuffer', timeout: 4000 });
                avatarImg = await loadImage(Buffer.from(res.data));
            } catch {
                avatarImg = null;
            }

            // 2. Fetch Bot Icon safely
            let botIcon = null;
            try {
                const botAvatarUrl = client.user?.displayAvatarURL({ extension: 'png', size: 128, forceStatic: true });
                if (botAvatarUrl) {
                    const res = await axios.get(botAvatarUrl, { responseType: 'arraybuffer', timeout: 3000 });
                    botIcon = await loadImage(Buffer.from(res.data));
                }
            } catch {
                botIcon = null;
            }

            // 3. Collect Unique Badges
            const systemBadgeConfig = {
                'owner': { name: 'Owner', color: '#f1c40f', icon: '👑', priority: 1 },
                'developer': { name: 'Developer', color: '#3e8aff', icon: '💻', priority: 2 },
                'dev': { name: 'Developer', color: '#3e8aff', icon: '💻', priority: 2 },
                'manager': { name: 'Manager', color: '#ffcc00', icon: '⚡', priority: 3 },
                'admin': { name: 'Admin', color: '#00ff66', icon: '🛡️', priority: 4 },
                'staff': { name: 'Staff', color: '#9147ff', icon: '🔮', priority: 5 },
                'vip': { name: 'VIP', color: '#ff3eff', icon: '🌸', priority: 6 },
                'noprefix': { name: 'No Prefix', color: '#ff0077', icon: '⚡', priority: 7 }
            };

            const seenBadgeKeys = new Set();
            const badgesList = [];

            const addBadge = (rawName) => {
                if (!rawName) return;
                const cleanKey = rawName.toLowerCase().replace(/[^a-z0-9]/g, '');
                if (!cleanKey || cleanKey === 'user' || seenBadgeKeys.has(cleanKey)) return;
                seenBadgeKeys.add(cleanKey);

                const sys = systemBadgeConfig[cleanKey];
                if (sys) {
                    badgesList.push({
                        name: sys.name,
                        color: sys.color,
                        icon: sys.icon,
                        priority: sys.priority
                    });
                } else {
                    const formattedName = rawName.charAt(0).toUpperCase() + rawName.slice(1).trim();
                    badgesList.push({
                        name: formattedName,
                        color: '#ff9a9e',
                        icon: '✨',
                        priority: 10
                    });
                }
            };

            if (isOwner) addBadge('Owner');
            if (rank && rank.toLowerCase() !== 'user') addBadge(rank);
            if (hasNp) addBadge('noprefix');

            if (Array.isArray(profileData?.badges)) {
                for (const b of profileData.badges) {
                    addBadge(b);
                }
            }

            badgesList.sort((a, b) => a.priority - b.priority);

            // 4. Determine Prime Status
            let isPrime = false;
            let primeTier = '';
            let primeExpiry = 'Lifetime';

            if (isOwner) {
                isPrime = true;
                primeTier = 'Owner Access';
                primeExpiry = 'Lifetime';
            } else if (['developer', 'dev', 'manager', 'admin', 'vip'].includes(rank.toLowerCase())) {
                isPrime = true;
                primeTier = `${rank} Tier`;
                primeExpiry = 'Lifetime';
            } else if (hasNp) {
                isPrime = true;
                primeTier = 'No Prefix Member';
                primeExpiry = npData?.expiresAt ? new Date(npData.expiresAt).toLocaleDateString() : 'Lifetime';
            }

            // 5. Canvas Drawing (Cute Theme matching screenshot)
            const width = 880;
            const height = 460;
            const canvas = createCanvas(width, height);
            const ctx = canvas.getContext('2d');

            const fontMain = "'Segoe UI', -apple-system, BlinkMacSystemFont, 'Inter', 'Roboto', 'Helvetica Neue', sans-serif";

            function roundRect(x, y, w, h, r) {
                ctx.beginPath();
                ctx.moveTo(x + r, y);
                ctx.arcTo(x + w, y, x + w, y + h, r);
                ctx.arcTo(x + w, y + h, x, y + h, r);
                ctx.arcTo(x, y + h, x, y, r);
                ctx.arcTo(x, y, x + w, y, r);
                ctx.closePath();
            }

            // Outer Card Background (Soft cute dark slate gradient)
            roundRect(0, 0, width, height, 28);
            const bgGrad = ctx.createLinearGradient(0, 0, width, height);
            bgGrad.addColorStop(0, '#2b2c35');
            bgGrad.addColorStop(0.5, '#26272f');
            bgGrad.addColorStop(1, '#212228');
            ctx.fillStyle = bgGrad;
            ctx.fill();

            // Subtle warm pastel glow in top-right corner
            const glow = ctx.createRadialGradient(width - 80, 70, 10, width - 80, 70, 280);
            glow.addColorStop(0, 'rgba(255, 182, 193, 0.05)');
            glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = glow;
            ctx.fill();

            // Outer border
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            // Inner panel helper
            function drawPanel(x, y, w, h, r = 18) {
                roundRect(x, y, w, h, r);
                ctx.fillStyle = '#1a1b20';
                ctx.fill();
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
                ctx.lineWidth = 1;
                ctx.stroke();
            }

            // ==================== LEFT COLUMN ====================
            // 1. Avatar Card
            drawPanel(36, 36, 230, 185, 20);

            const avatarCenterX = 36 + 115;
            const avatarCenterY = 36 + 92;
            const avatarRadius = 60;

            // Avatar circle clip
            ctx.save();
            ctx.beginPath();
            ctx.arc(avatarCenterX, avatarCenterY, avatarRadius, 0, Math.PI * 2);
            ctx.clip();
            if (avatarImg) {
                ctx.drawImage(avatarImg, avatarCenterX - avatarRadius, avatarCenterY - avatarRadius, avatarRadius * 2, avatarRadius * 2);
            } else {
                // Cute pastel fallback avatar
                const avGrad = ctx.createLinearGradient(avatarCenterX - avatarRadius, avatarCenterY - avatarRadius, avatarCenterX + avatarRadius, avatarCenterY + avatarRadius);
                avGrad.addColorStop(0, '#ff9a9e');
                avGrad.addColorStop(1, '#fecfef');
                ctx.fillStyle = avGrad;
                ctx.fillRect(avatarCenterX - avatarRadius, avatarCenterY - avatarRadius, avatarRadius * 2, avatarRadius * 2);
                ctx.fillStyle = '#ffffff';
                ctx.font = `bold 42px ${fontMain}`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText((user.username || 'U')[0].toUpperCase(), avatarCenterX, avatarCenterY);
            }
            ctx.restore();

            // Avatar ring
            ctx.beginPath();
            ctx.arc(avatarCenterX, avatarCenterY, avatarRadius, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
            ctx.lineWidth = 2.5;
            ctx.stroke();

            // Status Indicator Dot
            const statusColors = {
                online: '#23a55a',
                idle: '#f0b232',
                dnd: '#f23f43',
                offline: '#80848e',
                streaming: '#593695'
            };
            const sColor = statusColors[activeStatus] || statusColors.offline;
            const statusX = avatarCenterX + avatarRadius * 0.7;
            const statusY = avatarCenterY + avatarRadius * 0.7;

            ctx.beginPath();
            ctx.arc(statusX, statusY, 11, 0, Math.PI * 2);
            ctx.fillStyle = '#1a1b20';
            ctx.fill();

            ctx.beginPath();
            ctx.arc(statusX, statusY, 8, 0, Math.PI * 2);
            ctx.fillStyle = sColor;
            ctx.fill();

            // 2. About Me Section
            ctx.textAlign = 'left';
            ctx.textBaseline = 'alphabetic';
            ctx.fillStyle = '#dcddde';
            ctx.font = `600 15px ${fontMain}`;
            ctx.fillText('About me', 40, 248);

            drawPanel(36, 260, 230, 164, 18);
            const bioText = bio || 'Nothing to say...';
            ctx.fillStyle = bio ? '#c7c9ce' : '#8a8e94';
            ctx.font = `13px ${fontMain}`;

            const maxBioWidth = 194;
            const bioWords = bioText.split(/\s+/);
            let currentLine = '';
            let bioY = 288;
            const maxBioY = 405;

            for (const word of bioWords) {
                const testLine = currentLine ? `${currentLine} ${word}` : word;
                const metrics = ctx.measureText(testLine);
                if (metrics.width > maxBioWidth && currentLine) {
                    ctx.fillText(currentLine, 52, bioY);
                    currentLine = word;
                    bioY += 20;
                    if (bioY > maxBioY) break;
                } else {
                    currentLine = testLine;
                }
            }
            if (currentLine && bioY <= maxBioY) {
                ctx.fillText(currentLine, 52, bioY);
            }

            // ==================== MIDDLE COLUMN ====================
            // 1. Username Section
            ctx.fillStyle = '#dcddde';
            ctx.font = `600 15px ${fontMain}`;
            ctx.fillText('Username', 294, 52);

            drawPanel(290, 64, 265, 38, 19);
            ctx.fillStyle = '#e0e2e6';
            ctx.font = `500 14px ${fontMain}`;

            let dispName = user.username || 'User';
            if (ctx.measureText(dispName).width > 220) {
                while (ctx.measureText(dispName + '...').width > 220 && dispName.length > 3) {
                    dispName = dispName.slice(0, -1);
                }
                dispName += '...';
            }
            ctx.fillText(dispName, 312, 88);

            // 2. Badges Section
            ctx.fillStyle = '#dcddde';
            ctx.font = `600 15px ${fontMain}`;
            ctx.fillText('Badges', 294, 128);

            drawPanel(290, 140, 265, 284, 18);

            if (badgesList.length === 0) {
                ctx.fillStyle = '#8a8e94';
                ctx.font = `13px ${fontMain}`;
                ctx.fillText("Uh oh! you don't have any badge!", 310, 172);
            } else {
                let badgeY = 154;
                for (const b of badgesList.slice(0, 5)) {
                    roundRect(304, badgeY, 237, 40, 12);
                    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
                    ctx.fill();
                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
                    ctx.lineWidth = 1;
                    ctx.stroke();

                    // Badge Icon
                    ctx.fillStyle = b.color || '#ff9a9e';
                    ctx.font = `bold 16px ${fontMain}`;
                    ctx.fillText(b.icon || '🌸', 316, badgeY + 26);

                    // Badge Name
                    ctx.fillStyle = '#ffffff';
                    ctx.font = `600 13px ${fontMain}`;
                    ctx.fillText(b.name, 348, badgeY + 25);

                    badgeY += 48;
                }
            }

            // ==================== RIGHT COLUMN ====================
            // 1. Bot Branding Header
            const botName = client.user?.username || 'BlaZe Bot';
            ctx.save();
            ctx.beginPath();
            ctx.arc(598, 83, 16, 0, Math.PI * 2);
            ctx.clip();
            if (botIcon) {
                ctx.drawImage(botIcon, 582, 67, 32, 32);
            } else {
                const botGrad = ctx.createLinearGradient(582, 67, 614, 99);
                botGrad.addColorStop(0, '#6366f1');
                botGrad.addColorStop(1, '#a855f7');
                ctx.fillStyle = botGrad;
                ctx.fillRect(582, 67, 32, 32);
                ctx.fillStyle = '#ffffff';
                ctx.font = `bold 14px ${fontMain}`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('B', 598, 83);
            }
            ctx.restore();

            ctx.textAlign = 'left';
            ctx.textBaseline = 'alphabetic';
            ctx.fillStyle = '#ffffff';
            ctx.font = `bold 18px ${fontMain}`;
            ctx.fillText(botName, 626, 89);

            // 2. Prime Section
            ctx.fillStyle = '#dcddde';
            ctx.font = `600 15px ${fontMain}`;
            ctx.fillText('Prime', 586, 128);

            drawPanel(580, 140, 264, 284, 18);

            if (!isPrime) {
                ctx.fillStyle = '#8a8e94';
                ctx.font = `13px ${fontMain}`;
                const primeText = "You don't have any premium subscription.";
                const maxPrimeW = 224;
                const words = primeText.split(/\s+/);
                let pLine = '';
                let pY = 172;
                for (const w of words) {
                    const test = pLine ? `${pLine} ${w}` : w;
                    if (ctx.measureText(test).width > maxPrimeW && pLine) {
                        ctx.fillText(pLine, 600, pY);
                        pLine = w;
                        pY += 20;
                    } else {
                        pLine = test;
                    }
                }
                if (pLine) ctx.fillText(pLine, 600, pY);
            } else {
                roundRect(596, 156, 232, 78, 14);
                const primeGrad = ctx.createLinearGradient(596, 156, 828, 234);
                primeGrad.addColorStop(0, 'rgba(255, 215, 0, 0.14)');
                primeGrad.addColorStop(1, 'rgba(255, 105, 180, 0.14)');
                ctx.fillStyle = primeGrad;
                ctx.fill();
                ctx.strokeStyle = 'rgba(255, 215, 0, 0.35)';
                ctx.lineWidth = 1;
                ctx.stroke();

                ctx.fillStyle = '#ffd700';
                ctx.font = `bold 14px ${fontMain}`;
                ctx.fillText('⭐ Prime Member', 612, 184);

                ctx.fillStyle = '#ffffff';
                ctx.font = `500 12px ${fontMain}`;
                ctx.fillText(`Tier: ${primeTier}`, 612, 204);

                ctx.fillStyle = '#a0a3a9';
                ctx.font = `11px ${fontMain}`;
                ctx.fillText(`Expires: ${primeExpiry}`, 612, 222);
            }

            // 6. Generate buffer & reply
            const buffer = canvas.toBuffer('image/png');
            const attachment = new AttachmentBuilder(buffer, { name: 'profile.png' });

            return await message.reply({ files: [attachment] });

        } catch (error) {
            console.error("[Profile Command Error]:", error);
            try {
                const errContainer = new ContainerBuilder().addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`${emoji.warn || "⚠️"} Failed To Generate Profile Card.`)
                );
                return await message.reply({ components: [errContainer], flags: MessageFlags.IsComponentsV2 }).catch(() => {});
            } catch { }
        }
    }
};
