const mongoose = require('mongoose');
const path = require('path');

let config = {};
try {
    config = require('../config.js');
} catch {
    try {
        config = require('../config.json');
    } catch {}
}

const MONGO_URI = process.env.MONGO_URI || config.mongourl || config.mongo_uri || "mongodb+srv://afkkteambusiness_db_user:Dhairya20924@cluster0.pup4xv1.mongodb.net/?appName=Cluster0";

// --- Mongoose Schemas ---
const ProfileSchema = new mongoose.Schema({
    userId: { type: String, required: true, unique: true, index: true },
    bio: { type: String, default: 'No bio set' },
    badges: { type: [String], default: [] },
    friends: { type: [String], default: [] },
    marry: { type: String, default: 'None' },
    rank: { type: String, default: 'User' },
    deniedCommands: { type: [String], default: [] },
    allowedCommands: { type: [String], default: [] }
}, { versionKey: false, timestamps: true });

const LikedSchema = new mongoose.Schema({
    userId: { type: String, required: true, unique: true, index: true },
    songs: { type: Array, default: [] }
}, { versionKey: false });

const NoPrefixSchema = new mongoose.Schema({
    userId: { type: String, required: true, index: true },
    guildId: { type: String, default: 'GLOBAL', index: true },
    noprefix: { type: Boolean, default: false },
    expiresAt: { type: String, default: null }
}, { versionKey: false });

const NoPrefixClaimSchema = new mongoose.Schema({
    userId: { type: String, required: true, unique: true, index: true },
    claimedAt: { type: Date, default: Date.now }
}, { versionKey: false });

const BlacklistSchema = new mongoose.Schema({
    userId: { type: String, required: true, unique: true, index: true },
    reason: { type: String, default: 'No reason provided' },
    developer: { type: String, default: null }
}, { versionKey: false });

const PrefixSchema = new mongoose.Schema({
    guildId: { type: String, required: true, unique: true, index: true },
    prefix: { type: String, required: true }
}, { versionKey: false });

const RankPermissionSchema = new mongoose.Schema({
    rank: { type: String, required: true, unique: true, index: true },
    allowedCommands: { type: [String], default: [] },
    deniedCommands: { type: [String], default: [] }
}, { versionKey: false });

const IgnoreChannelSchema = new mongoose.Schema({
    guildId: { type: String, required: true, index: true },
    channelId: { type: String, required: true, index: true }
}, { versionKey: false });
IgnoreChannelSchema.index({ guildId: 1, channelId: 1 }, { unique: true });

const UserPreferenceSchema = new mongoose.Schema({
    userId: { type: String, required: true, unique: true, index: true },
    musicSource: { type: String, default: 'ytmsearch' }
}, { versionKey: false });

const SetupSchema = new mongoose.Schema({
    guildId: { type: String, required: true, unique: true, index: true },
    channelId: { type: String, default: null },
    messageId: { type: String, default: null },
    voiceChannelId: { type: String, default: null }
}, { versionKey: false });

const TwoFourSevenSchema = new mongoose.Schema({
    guildId: { type: String, required: true, unique: true, index: true },
    textId: { type: String, default: null },
    voiceId: { type: String, default: null }
}, { versionKey: false });

const AutoRoleSchema = new mongoose.Schema({
    guildId: { type: String, required: true, unique: true, index: true },
    roles: { type: [String], default: [] }
}, { versionKey: false });

const VoiceRoleSchema = new mongoose.Schema({
    guildId: { type: String, required: true, unique: true, index: true },
    roleId: { type: String, default: null },
    voiceChannelId: { type: String, default: null }
}, { versionKey: false });

const VcStatusSchema = new mongoose.Schema({
    guildId: { type: String, required: true, unique: true, index: true },
    status: { type: String, default: null }
}, { versionKey: false });

const RebootSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true, index: true },
    channelId: { type: String, default: null },
    messageId: { type: String, default: null },
    guildId: { type: String, default: null }
}, { versionKey: false });

const GiveawaySchema = new mongoose.Schema({
    messageId: { type: String, required: true, unique: true, index: true },
    guildId: { type: String, required: true, index: true },
    channelId: { type: String, default: null },
    hostId: { type: String, default: null },
    prize: { type: String, default: null },
    winnerCount: { type: Number, default: 1 },
    endTime: { type: Number, default: 0, index: true },
    ended: { type: Boolean, default: false, index: true },
    participants: { type: Array, default: [] },
    createdAt: { type: Number, default: () => Date.now() }
}, { versionKey: false });

const SpotifyProfileSchema = new mongoose.Schema({
    userId: { type: String, required: true, unique: true, index: true },
    profileUrl: { type: String, required: true },
    displayName: { type: String, default: null },
    linkedAt: { type: Date, default: Date.now }
}, { versionKey: false });

const PlaylistSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    name: { type: String, required: true },
    description: { type: String, default: null },
    tracks: { type: Array, default: [] },
    totalDuration: { type: Number, default: 0 },
    trackCount: { type: Number, default: 0 },
    createdAt: { type: Number, default: () => Date.now() },
    updatedAt: { type: Number, default: () => Date.now() }
}, { versionKey: false });

const AfkSchema = new mongoose.Schema({
    userId: { type: String, required: true, index: true },
    guildId: { type: String, required: true, index: true },
    reason: { type: String, default: "I'm AFK" },
    timestamp: { type: Number, default: () => Date.now() }
}, { versionKey: false });
AfkSchema.index({ guildId: 1, userId: 1 }, { unique: true });

const GuildPremiumSchema = new mongoose.Schema({
    guildId: { type: String, required: true, unique: true, index: true },
    addedBy: { type: String, default: null },
    addedAt: { type: Number, default: () => Date.now() },
    expiresAt: { type: Number, default: null },
    warned24h: { type: Boolean, default: false }
}, { versionKey: false });

// Register models safely
const Models = {
    Profile: mongoose.models.Profile || mongoose.model('Profile', ProfileSchema),
    Liked: mongoose.models.Liked || mongoose.model('Liked', LikedSchema),
    NoPrefix: mongoose.models.NoPrefix || mongoose.model('NoPrefix', NoPrefixSchema),
    Blacklist: mongoose.models.Blacklist || mongoose.model('Blacklist', BlacklistSchema),
    Prefix: mongoose.models.Prefix || mongoose.model('Prefix', PrefixSchema),
    RankPermission: mongoose.models.RankPermission || mongoose.model('RankPermission', RankPermissionSchema),
    IgnoreChannel: mongoose.models.IgnoreChannel || mongoose.model('IgnoreChannel', IgnoreChannelSchema),
    UserPreference: mongoose.models.UserPreference || mongoose.model('UserPreference', UserPreferenceSchema),
    Setup: mongoose.models.Setup || mongoose.model('Setup', SetupSchema),
    TwoFourSeven: mongoose.models.TwoFourSeven || mongoose.model('TwoFourSeven', TwoFourSevenSchema),
    AutoRole: mongoose.models.AutoRole || mongoose.model('AutoRole', AutoRoleSchema),
    VoiceRole: mongoose.models.VoiceRole || mongoose.model('VoiceRole', VoiceRoleSchema),
    VcStatus: mongoose.models.VcStatus || mongoose.model('VcStatus', VcStatusSchema),
    Reboot: mongoose.models.Reboot || mongoose.model('Reboot', RebootSchema),
    Giveaway: mongoose.models.Giveaway || mongoose.model('Giveaway', GiveawaySchema),
    SpotifyProfile: mongoose.models.SpotifyProfile || mongoose.model('SpotifyProfile', SpotifyProfileSchema),
    Playlist: mongoose.models.Playlist || mongoose.model('Playlist', PlaylistSchema),
    Afk: mongoose.models.Afk || mongoose.model('Afk', AfkSchema),
    GuildPremium: mongoose.models.GuildPremium || mongoose.model('GuildPremium', GuildPremiumSchema),
    NoPrefixClaim: mongoose.models.NoPrefixClaim || mongoose.model('NoPrefixClaim', NoPrefixClaimSchema)
};

// --- In-Memory Caches for Instant Synchronous Reads ---
const caches = {
    profiles: new Map(),
    liked: new Map(),
    noprefix: new Map(),
    blacklist: new Map(),
    prefixes: new Map(),
    rankPermissions: new Map(),
    ignorechannels: new Map(),
    userpreferences: new Map(),
    setup: new Map(),
    twofourseven: new Map(),
    autorole: new Map(),
    voicerole: new Map(),
    vcstatus: new Map(),
    reboot: new Map(),
    giveaways: new Map(),
    spotify: new Map(),
    playlists: new Map(),
    afk: new Map(),
    guildPremium: new Map(),
    noprefixClaims: new Map()
};

// Generic createManager for simple key-value collections
const createManager = (name, primaryKey, Model) => {
    return {
        get: (pkValue) => {
            if (!pkValue) return null;
            return caches[name].get(String(pkValue)) || null;
        },
        set: (pkValue, data) => {
            if (!pkValue) return;
            const strPk = String(pkValue);
            const current = caches[name].get(strPk) || {};
            const updated = { ...current, ...data, [primaryKey]: strPk };
            caches[name].set(strPk, updated);

            Model.updateOne(
                { [primaryKey]: strPk },
                { $set: updated },
                { upsert: true }
            ).catch(err => console.error(`[DB Error] ${name}.set:`, err.message));
        },
        delete: (pkValue) => {
            if (!pkValue) return;
            const strPk = String(pkValue);
            caches[name].delete(strPk);
            Model.deleteOne({ [primaryKey]: strPk })
                .catch(err => console.error(`[DB Error] ${name}.delete:`, err.message));
        },
        getAll: () => {
            return Array.from(caches[name].values());
        }
    };
};

const managers = {};

// 1. profiles
managers.profiles = {
    get: (userId) => {
        if (!userId) return null;
        const row = caches.profiles.get(String(userId));
        if (!row) return null;
        return {
            ...row,
            badges: Array.isArray(row.badges) ? row.badges : [],
            friends: Array.isArray(row.friends) ? row.friends : [],
            deniedCommands: Array.isArray(row.deniedCommands) ? row.deniedCommands : [],
            allowedCommands: Array.isArray(row.allowedCommands) ? row.allowedCommands : []
        };
    },
    set: (userId, data) => {
        if (!userId) return;
        const strId = String(userId);
        const existing = caches.profiles.get(strId) || {
            userId: strId,
            bio: 'No bio set',
            badges: [],
            friends: [],
            marry: 'None',
            rank: 'User',
            deniedCommands: [],
            allowedCommands: []
        };
        const updated = { ...existing, ...data, userId: strId };
        caches.profiles.set(strId, updated);

        Models.Profile.updateOne(
            { userId: strId },
            { $set: updated },
            { upsert: true }
        ).catch(err => console.error('[DB Error] profiles.set:', err.message));
    },
    find: (filter = {}) => {
        const results = [];
        for (const row of caches.profiles.values()) {
            let match = true;
            if (filter && typeof filter === 'object') {
                for (const key in filter) {
                    if (filter[key] !== undefined && row[key] !== filter[key]) {
                        match = false;
                        break;
                    }
                }
            }
            if (match) {
                results.push({
                    ...row,
                    badges: Array.isArray(row.badges) ? row.badges : [],
                    friends: Array.isArray(row.friends) ? row.friends : [],
                    deniedCommands: Array.isArray(row.deniedCommands) ? row.deniedCommands : [],
                    allowedCommands: Array.isArray(row.allowedCommands) ? row.allowedCommands : []
                });
            }
        }
        return results;
    },
    findOne: (filter = {}) => {
        const list = managers.profiles.find(filter);
        return list.length > 0 ? list[0] : null;
    },
    getAll: () => {
        return managers.profiles.find();
    },
    all: () => {
        return managers.profiles.find();
    },
    delete: (userId) => {
        if (!userId) return;
        const strId = String(userId);
        caches.profiles.delete(strId);
        Models.Profile.deleteOne({ userId: strId })
            .catch(err => console.error('[DB Error] profiles.delete:', err.message));
    },
    deleteMany: (filterOrQuery) => {
        if (typeof filterOrQuery === 'string' && filterOrQuery.toUpperCase().includes('UPDATE')) {
            for (const [userId, row] of caches.profiles.entries()) {
                row.rank = 'User';
                row.badges = [];
                row.allowedCommands = [];
                row.deniedCommands = [];
                caches.profiles.set(userId, row);
            }
            Models.Profile.updateMany(
                {},
                { $set: { rank: 'User', badges: [], allowedCommands: [], deniedCommands: [] } }
            ).catch(err => console.error('[DB Error] profiles.deleteMany reset:', err.message));
            return;
        }

        if (!filterOrQuery || (typeof filterOrQuery === 'object' && Object.keys(filterOrQuery).length === 0)) {
            caches.profiles.clear();
            Models.Profile.deleteMany({})
                .catch(err => console.error('[DB Error] profiles.deleteMany wipe:', err.message));
            return;
        }

        if (typeof filterOrQuery === 'object') {
            for (const [userId, row] of caches.profiles.entries()) {
                let match = true;
                for (const key in filterOrQuery) {
                    if (row[key] !== filterOrQuery[key]) {
                        match = false;
                        break;
                    }
                }
                if (match) {
                    caches.profiles.delete(userId);
                }
            }
            Models.Profile.deleteMany(filterOrQuery)
                .catch(err => console.error('[DB Error] profiles.deleteMany:', err.message));
        }
    }
};

// 2. liked
managers.liked = {
    get: (userId) => {
        if (!userId) return [];
        const songs = caches.liked.get(String(userId));
        return Array.isArray(songs) ? songs : [];
    },
    set: (userId, songs) => {
        if (!userId) return;
        const strId = String(userId);
        const songArr = Array.isArray(songs) ? songs : [];
        caches.liked.set(strId, songArr);

        Models.Liked.updateOne(
            { userId: strId },
            { $set: { songs: songArr } },
            { upsert: true }
        ).catch(err => console.error('[DB Error] liked.set:', err.message));
    }
};

// 3. noprefix
let noprefixCounter = 1;
managers.noprefix = {
    get: (userId, guildId = 'GLOBAL') => {
        if (!userId) return null;
        const strId = String(userId);
        const strGuild = String(guildId);
        for (const item of caches.noprefix.values()) {
            if (item.userId === strId && item.guildId === strGuild) {
                return { ...item, noprefix: !!item.noprefix };
            }
        }
        return null;
    },
    set: (userId, guildId, status, expiresAt = null) => {
        if (!userId) return;
        const strId = String(userId);
        const strGuild = String(guildId);
        const boolStatus = !!status;

        let found = null;
        for (const item of caches.noprefix.values()) {
            if (item.userId === strId && item.guildId === strGuild) {
                found = item;
                break;
            }
        }

        if (found) {
            found.noprefix = boolStatus;
            found.expiresAt = expiresAt;
            Models.NoPrefix.updateOne(
                { _id: found._id || found.id },
                { $set: { noprefix: boolStatus, expiresAt } }
            ).catch(err => console.error('[DB Error] noprefix.set update:', err.message));
        } else {
            const newItem = {
                id: (noprefixCounter++).toString(),
                userId: strId,
                guildId: strGuild,
                noprefix: boolStatus,
                expiresAt
            };
            caches.noprefix.set(newItem.id, newItem);
            Models.NoPrefix.create({
                userId: strId,
                guildId: strGuild,
                noprefix: boolStatus,
                expiresAt
            }).then(doc => {
                newItem._id = doc._id;
            }).catch(err => console.error('[DB Error] noprefix.set create:', err.message));
        }
    },
    find: (filter = {}) => {
        const results = [];
        for (const item of caches.noprefix.values()) {
            let match = true;
            for (const key in filter) {
                let expected = filter[key];
                if (typeof expected === 'boolean') expected = expected ? true : false;
                let actual = item[key];
                if (typeof actual === 'boolean') actual = actual ? true : false;
                if (actual != expected) {
                    match = false;
                    break;
                }
            }
            if (match) results.push({ ...item, noprefix: !!item.noprefix });
        }
        return results;
    },
    findOne: (filter = {}) => {
        const list = managers.noprefix.find(filter);
        return list.length > 0 ? list[0] : null;
    },
    create: (data) => {
        const newItem = {
            id: (noprefixCounter++).toString(),
            ...data,
            noprefix: !!data.noprefix,
            expiresAt: data.expiresAt instanceof Date ? data.expiresAt.toISOString() : data.expiresAt
        };
        caches.noprefix.set(newItem.id, newItem);
        Models.NoPrefix.create(newItem).then(doc => {
            newItem._id = doc._id;
        }).catch(err => console.error('[DB Error] noprefix.create:', err.message));
    },
    updateOne: (filter, data) => {
        let target = null;
        for (const item of caches.noprefix.values()) {
            let match = true;
            for (const key in filter) {
                if (item[key] != filter[key]) {
                    match = false;
                    break;
                }
            }
            if (match) {
                target = item;
                break;
            }
        }
        if (target) {
            Object.assign(target, data);
            if (data.noprefix !== undefined) target.noprefix = !!data.noprefix;
            Models.NoPrefix.updateOne(
                { _id: target._id || target.id },
                { $set: data }
            ).catch(err => console.error('[DB Error] noprefix.updateOne:', err.message));
        }
    },
    deleteOne: (filter) => {
        for (const [id, item] of caches.noprefix.entries()) {
            let match = true;
            for (const key in filter) {
                if (item[key] != filter[key]) {
                    match = false;
                    break;
                }
            }
            if (match) {
                caches.noprefix.delete(id);
                Models.NoPrefix.deleteOne(filter)
                    .catch(err => console.error('[DB Error] noprefix.deleteOne:', err.message));
                break;
            }
        }
    },
    deleteMany: (filter) => {
        let count = 0;
        for (const [id, item] of caches.noprefix.entries()) {
            let match = true;
            for (const key in filter) {
                if (item[key] != filter[key]) {
                    match = false;
                    break;
                }
            }
            if (match) {
                caches.noprefix.delete(id);
                count++;
            }
        }
        Models.NoPrefix.deleteMany(filter)
            .catch(err => console.error('[DB Error] noprefix.deleteMany:', err.message));
        return { deletedCount: count };
    },
    findExpired: (now) => {
        const results = [];
        const nowDate = typeof now === 'string' ? now : (now instanceof Date ? now.toISOString() : new Date().toISOString());
        for (const item of caches.noprefix.values()) {
            if (item.expiresAt && item.expiresAt < nowDate) {
                results.push({ ...item, noprefix: !!item.noprefix });
            }
        }
        return results;
    },
    delete: (id) => {
        const strId = String(id);
        const item = caches.noprefix.get(strId);
        caches.noprefix.delete(strId);
        if (item && item._id) {
            Models.NoPrefix.deleteOne({ _id: item._id })
                .catch(err => console.error('[DB Error] noprefix.delete:', err.message));
        } else if (mongoose.Types.ObjectId.isValid(strId)) {
            Models.NoPrefix.deleteOne({ _id: strId })
                .catch(err => console.error('[DB Error] noprefix.delete:', err.message));
        }
    },
    getGlobal: (userId) => {
        if (!userId) return null;
        const strId = String(userId);
        for (const [id, item] of caches.noprefix.entries()) {
            if (item.userId === strId && item.guildId === 'GLOBAL' && item.noprefix) {
                if (item.expiresAt && new Date(item.expiresAt).getTime() < Date.now()) {
                    managers.noprefix.delete(id);
                    return null;
                }
                return { ...item, noprefix: !!item.noprefix };
            }
        }
        return null;
    }
};

managers.noprefixClaims = {
    hasClaimed: (userId) => {
        if (!userId) return false;
        return caches.noprefixClaims.has(String(userId));
    },
    setClaimed: (userId) => {
        if (!userId) return;
        const strId = String(userId);
        caches.noprefixClaims.set(strId, { userId: strId, claimedAt: new Date() });
        Models.NoPrefixClaim.updateOne(
            { userId: strId },
            { $set: { claimedAt: new Date() } },
            { upsert: true }
        ).catch(err => console.error('[DB Error] noprefixClaims.setClaimed:', err.message));
    }
};

// 4. blacklist
managers.blacklist = createManager('blacklist', 'userId', Models.Blacklist);

// 5. prefixes
managers.prefixes = createManager('prefixes', 'guildId', Models.Prefix);

// 6. rankPermissions
managers.rankPermissions = {
    get: (rank) => {
        if (!rank) return { rank: 'User', allowedCommands: [], deniedCommands: [] };
        const row = caches.rankPermissions.get(String(rank));
        if (!row) return { rank, allowedCommands: [], deniedCommands: [] };
        return {
            ...row,
            allowedCommands: Array.isArray(row.allowedCommands) ? row.allowedCommands : [],
            deniedCommands: Array.isArray(row.deniedCommands) ? row.deniedCommands : []
        };
    },
    set: (rank, data) => {
        if (!rank) return;
        const strRank = String(rank);
        const current = caches.rankPermissions.get(strRank) || { rank: strRank, allowedCommands: [], deniedCommands: [] };
        const updated = { ...current, ...data, rank: strRank };
        caches.rankPermissions.set(strRank, updated);

        Models.RankPermission.updateOne(
            { rank: strRank },
            { $set: updated },
            { upsert: true }
        ).catch(err => console.error('[DB Error] rankPermissions.set:', err.message));
    },
    deleteMany: () => {
        caches.rankPermissions.clear();
        Models.RankPermission.deleteMany({})
            .catch(err => console.error('[DB Error] rankPermissions.deleteMany:', err.message));
    }
};

// 7. ignorechannels
managers.ignorechannels = {
    get: (guildId, channelId) => {
        if (!guildId || !channelId) return null;
        return caches.ignorechannels.get(`${guildId}:${channelId}`) || null;
    },
    getForGuild: (guildId) => {
        if (!guildId) return [];
        const results = [];
        const prefix = `${guildId}:`;
        for (const [key, val] of caches.ignorechannels.entries()) {
            if (key.startsWith(prefix)) results.push(val);
        }
        return results;
    },
    add: (guildId, channelId) => {
        if (!guildId || !channelId) return;
        const key = `${guildId}:${channelId}`;
        const item = { guildId: String(guildId), channelId: String(channelId) };
        caches.ignorechannels.set(key, item);

        Models.IgnoreChannel.updateOne(
            { guildId: String(guildId), channelId: String(channelId) },
            { $set: item },
            { upsert: true }
        ).catch(err => console.error('[DB Error] ignorechannels.add:', err.message));
    },
    remove: (guildId, channelId) => {
        if (!guildId || !channelId) return;
        const key = `${guildId}:${channelId}`;
        caches.ignorechannels.delete(key);

        Models.IgnoreChannel.deleteOne({ guildId: String(guildId), channelId: String(channelId) })
            .catch(err => console.error('[DB Error] ignorechannels.remove:', err.message));
    },
    deleteForGuild: (guildId) => {
        if (!guildId) return;
        const prefix = `${guildId}:`;
        for (const key of caches.ignorechannels.keys()) {
            if (key.startsWith(prefix)) caches.ignorechannels.delete(key);
        }
        Models.IgnoreChannel.deleteMany({ guildId: String(guildId) })
            .catch(err => console.error('[DB Error] ignorechannels.deleteForGuild:', err.message));
    }
};

// 8. userpreferences
managers.userpreferences = createManager('userpreferences', 'userId', Models.UserPreference);

// 9. setup
managers.setup = createManager('setup', 'guildId', Models.Setup);

// 10. twofourseven
managers.twofourseven = createManager('twofourseven', 'guildId', Models.TwoFourSeven);

// 11. autorole
managers.autorole = {
    get: (guildId) => {
        if (!guildId) return null;
        const row = caches.autorole.get(String(guildId));
        if (!row) return null;
        return { ...row, roles: Array.isArray(row.roles) ? row.roles : [] };
    },
    set: (guildId, roles) => {
        if (!guildId) return;
        const strId = String(guildId);
        const rolesArr = Array.isArray(roles) ? roles : [];
        const item = { guildId: strId, roles: rolesArr };
        caches.autorole.set(strId, item);

        Models.AutoRole.updateOne(
            { guildId: strId },
            { $set: item },
            { upsert: true }
        ).catch(err => console.error('[DB Error] autorole.set:', err.message));
    },
    delete: (guildId) => {
        if (!guildId) return;
        const strId = String(guildId);
        caches.autorole.delete(strId);
        Models.AutoRole.deleteOne({ guildId: strId })
            .catch(err => console.error('[DB Error] autorole.delete:', err.message));
    }
};

// 12. voicerole
managers.voicerole = createManager('voicerole', 'guildId', Models.VoiceRole);

// 13. vcstatus
managers.vcstatus = createManager('vcstatus', 'guildId', Models.VcStatus);

// 14. reboot
managers.reboot = createManager('reboot', 'id', Models.Reboot);



// 17. giveaways
managers.giveaways = {
    get: (messageId) => {
        if (!messageId) return null;
        const row = caches.giveaways.get(String(messageId));
        if (!row) return null;
        return { ...row, participants: Array.isArray(row.participants) ? row.participants : [] };
    },
    set: (messageId, data) => {
        if (!messageId) return;
        const strId = String(messageId);
        const current = caches.giveaways.get(strId) || {
            messageId: strId,
            participants: [],
            ended: false,
            winnerCount: 1,
            createdAt: Date.now()
        };
        const updated = {
            ...current,
            ...data,
            messageId: strId,
            ended: data.ended !== undefined ? !!data.ended : current.ended,
            participants: Array.isArray(data.participants) ? data.participants : (current.participants || [])
        };
        caches.giveaways.set(strId, updated);

        Models.Giveaway.updateOne(
            { messageId: strId },
            { $set: updated },
            { upsert: true }
        ).catch(err => console.error('[DB Error] giveaways.set:', err.message));
    },
    getAll: () => {
        return Array.from(caches.giveaways.values()).map(row => ({
            ...row,
            participants: Array.isArray(row.participants) ? row.participants : []
        }));
    },
    delete: (messageId) => {
        if (!messageId) return;
        const strId = String(messageId);
        caches.giveaways.delete(strId);
        Models.Giveaway.deleteOne({ messageId: strId })
            .catch(err => console.error('[DB Error] giveaways.delete:', err.message));
    },
    find: (filter = {}, complex = null) => {
        const results = [];
        for (const item of caches.giveaways.values()) {
            let match = true;
            for (const key in filter) {
                let val = item[key];
                let exp = filter[key];
                if (typeof exp === 'boolean') {
                    if (Boolean(val) !== exp) { match = false; break; }
                } else if (val != exp) {
                    match = false;
                    break;
                }
            }
            if (match && complex && complex.condition) {
                const cond = complex.condition;
                const param = complex.params?.[0];
                if (cond.includes('endTime <=') && item.endTime > param) match = false;
                else if (cond.includes('endTime <') && item.endTime >= param) match = false;
                else if (cond.includes('endTime >=') && item.endTime < param) match = false;
                else if (cond.includes('endTime >') && item.endTime <= param) match = false;
            }
            if (match) {
                results.push({ ...item, participants: Array.isArray(item.participants) ? item.participants : [] });
            }
        }
        return results;
    },
    deleteMany: (filter = {}, complex = null) => {
        const toDelete = managers.giveaways.find(filter, complex);
        let changes = 0;
        for (const item of toDelete) {
            caches.giveaways.delete(item.messageId);
            changes++;
        }
        if (toDelete.length > 0) {
            const ids = toDelete.map(i => i.messageId);
            Models.Giveaway.deleteMany({ messageId: { $in: ids } })
                .catch(err => console.error('[DB Error] giveaways.deleteMany:', err.message));
        }
        return { changes };
    },
    getActiveForChannel: (channelId) => {
        if (!channelId) return [];
        return Array.from(caches.giveaways.values())
            .filter(g => g.channelId === String(channelId) && !g.ended)
            .map(row => ({ ...row, participants: Array.isArray(row.participants) ? row.participants : [] }));
    },
    getEndedForChannel: (channelId) => {
        if (!channelId) return [];
        return Array.from(caches.giveaways.values())
            .filter(g => g.channelId === String(channelId) && g.ended)
            .map(row => ({ ...row, participants: Array.isArray(row.participants) ? row.participants : [] }));
    }
};

// Spotify Profile Management
managers.spotify = {
    get: (userId) => {
        if (!userId) return null;
        return caches.spotify.get(String(userId)) || null;
    },
    link: (userId, profileUrl, displayName = null) => {
        if (!userId) return;
        const strId = String(userId);
        const data = {
            userId: strId,
            profileUrl,
            displayName: displayName || null,
            linkedAt: new Date()
        };
        caches.spotify.set(strId, data);
        Models.SpotifyProfile.updateOne(
            { userId: strId },
            { $set: data },
            { upsert: true }
        ).catch(err => console.error('[DB Error] Spotify.link:', err.message));
        return data;
    },
    unlink: (userId) => {
        if (!userId) return;
        const strId = String(userId);
        caches.spotify.delete(strId);
        Models.SpotifyProfile.deleteOne({ userId: strId })
            .catch(err => console.error('[DB Error] Spotify.unlink:', err.message));
        return true;
    }
};

// Custom Playlist Management
managers.playlists = {
    generatePlaylistId: () => {
        return 'pl_' + Math.random().toString(36).substring(2, 10) + Date.now().toString(36);
    },
    createPlaylist: (userId, name, description = null) => {
        if (!name || name.length > 100) {
            throw new Error('Invalid playlist name');
        }
        if (description && description.length > 500) {
            throw new Error('Description too long');
        }
        const userPlaylists = managers.playlists.getUserPlaylists(userId);
        if (userPlaylists.length >= 25) {
            throw new Error('Maximum playlist limit reached');
        }
        const exists = userPlaylists.find(pl => pl.name.toLowerCase() === name.toLowerCase());
        if (exists) {
            throw new Error('Playlist with this name already exists');
        }
        const playlistId = managers.playlists.generatePlaylistId();
        const newPl = {
            id: playlistId,
            userId: String(userId),
            name,
            description: description || null,
            tracks: [],
            totalDuration: 0,
            trackCount: 0,
            createdAt: Date.now(),
            updatedAt: Date.now()
        };
        caches.playlists.set(playlistId, newPl);
        Models.Playlist.create(newPl)
            .catch(err => console.error('[DB Error] Playlists.create:', err.message));
        return newPl;
    },
    deletePlaylist: (playlistId, userId) => {
        const playlist = managers.playlists.getPlaylist(playlistId);
        if (!playlist) throw new Error('Playlist not found');
        if (playlist.userId !== String(userId)) throw new Error('Access denied');

        caches.playlists.delete(playlistId);
        Models.Playlist.deleteOne({ id: playlistId })
            .catch(err => console.error('[DB Error] Playlists.delete:', err.message));
        return true;
    },
    getPlaylist: (playlistId) => {
        if (!playlistId) return null;
        return caches.playlists.get(String(playlistId)) || null;
    },
    getUserPlaylists: (userId) => {
        if (!userId) return [];
        const strId = String(userId);
        const list = [];
        for (const pl of caches.playlists.values()) {
            if (pl.userId === strId) {
                list.push(pl);
            }
        }
        return list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    },
    updatePlaylist: (playlistId, userId, updates) => {
        const playlist = managers.playlists.getPlaylist(playlistId);
        if (!playlist || playlist.userId !== String(userId)) {
            throw new Error('Playlist not found or access denied');
        }
        if (updates.name !== undefined) {
            if (!updates.name || updates.name.length > 100) {
                throw new Error('Invalid playlist name');
            }
            const exists = managers.playlists.getUserPlaylists(userId).find(
                pl => pl.name.toLowerCase() === updates.name.toLowerCase() && pl.id !== playlistId
            );
            if (exists) {
                throw new Error('Playlist with this name already exists');
            }
            playlist.name = updates.name;
        }
        if (updates.description !== undefined) {
            if (updates.description && updates.description.length > 500) {
                throw new Error('Description too long');
            }
            playlist.description = updates.description;
        }
        playlist.updatedAt = Date.now();
        caches.playlists.set(playlistId, playlist);
        Models.Playlist.updateOne({ id: playlistId }, { $set: playlist })
            .catch(err => console.error('[DB Error] Playlists.update:', err.message));
        return playlist;
    },
    addTrackToPlaylist: (playlistId, userId, trackInfo) => {
        const playlist = managers.playlists.getPlaylist(playlistId);
        if (!playlist || playlist.userId !== String(userId)) {
            throw new Error('Playlist not found or access denied');
        }
        if (!trackInfo || !trackInfo.identifier) {
            throw new Error('Invalid track information');
        }
        const tracks = Array.isArray(playlist.tracks) ? playlist.tracks : [];
        if (tracks.length >= 500) {
            throw new Error('Playlist track limit reached');
        }
        if (tracks.some(t => t.identifier === trackInfo.identifier)) {
            throw new Error('Track already exists in playlist');
        }
        const trackEntry = {
            identifier: trackInfo.identifier,
            title: trackInfo.title || 'Unknown Track',
            author: trackInfo.author || 'Unknown Artist',
            uri: trackInfo.uri || null,
            duration: trackInfo.duration || 0,
            sourceName: trackInfo.sourceName || null,
            artworkUrl: trackInfo.artworkUrl || null,
            addedAt: Date.now()
        };
        tracks.push(trackEntry);
        playlist.tracks = tracks;
        playlist.trackCount = tracks.length;
        playlist.totalDuration = tracks.reduce((sum, t) => sum + (t.duration || 0), 0);
        playlist.updatedAt = Date.now();

        caches.playlists.set(playlistId, playlist);
        Models.Playlist.updateOne({ id: playlistId }, { $set: playlist })
            .catch(err => console.error('[DB Error] Playlists.addTrack:', err.message));
        return playlist;
    },
    removeTrackFromPlaylist: (playlistId, userId, trackIdentifier) => {
        const playlist = managers.playlists.getPlaylist(playlistId);
        if (!playlist || playlist.userId !== String(userId)) {
            throw new Error('Playlist not found or access denied');
        }
        let tracks = Array.isArray(playlist.tracks) ? playlist.tracks : [];
        const originalLength = tracks.length;
        tracks = tracks.filter(t => t.identifier !== trackIdentifier);
        if (tracks.length === originalLength) {
            throw new Error('Track not found in playlist');
        }
        playlist.tracks = tracks;
        playlist.trackCount = tracks.length;
        playlist.totalDuration = tracks.reduce((sum, t) => sum + (t.duration || 0), 0);
        playlist.updatedAt = Date.now();

        caches.playlists.set(playlistId, playlist);
        Models.Playlist.updateOne({ id: playlistId }, { $set: playlist })
            .catch(err => console.error('[DB Error] Playlists.removeTrack:', err.message));
        return playlist;
    },
    clearPlaylist: (playlistId, userId) => {
        const playlist = managers.playlists.getPlaylist(playlistId);
        if (!playlist || playlist.userId !== String(userId)) {
            throw new Error('Playlist not found or access denied');
        }
        playlist.tracks = [];
        playlist.trackCount = 0;
        playlist.totalDuration = 0;
        playlist.updatedAt = Date.now();

        caches.playlists.set(playlistId, playlist);
        Models.Playlist.updateOne({ id: playlistId }, { $set: playlist })
            .catch(err => console.error('[DB Error] Playlists.clear:', err.message));
        return playlist;
    },
    searchUserPlaylists: (userId, query) => {
        const all = managers.playlists.getUserPlaylists(userId);
        const lower = query.toLowerCase();
        return all.filter(pl => pl.name.toLowerCase().includes(lower) || (pl.description && pl.description.toLowerCase().includes(lower)));
    },
    getPlaylistStats: (userId) => {
        const userPlaylists = managers.playlists.getUserPlaylists(userId);
        const totalPlaylists = userPlaylists.length;
        let totalTracks = 0;
        let totalDuration = 0;
        for (const pl of userPlaylists) {
            totalTracks += pl.trackCount || 0;
            totalDuration += pl.totalDuration || 0;
        }
        return { totalPlaylists, totalTracks, totalDuration };
    }
};

managers.afk = {
    get: (guildId, userId) => {
        if (!userId) return null;
        return caches.afk.get(`${guildId}:${userId}`) || caches.afk.get(`GLOBAL:${userId}`) || null;
    },
    set: (guildId, userId, reason = "I'm AFK") => {
        if (!userId) return;
        const key = `${guildId}:${userId}`;
        const item = {
            userId: String(userId),
            guildId: String(guildId),
            reason: String(reason || "I'm AFK"),
            timestamp: Date.now()
        };
        caches.afk.set(key, item);

        Models.Afk.updateOne(
            { guildId: String(guildId), userId: String(userId) },
            { $set: item },
            { upsert: true }
        ).catch(err => console.error('[DB Error] afk.set:', err.message));
    },
    delete: (guildId, userId) => {
        if (!userId) return;
        const key = `${guildId}:${userId}`;
        caches.afk.delete(key);
        Models.Afk.deleteOne({ guildId: String(guildId), userId: String(userId) })
            .catch(err => console.error('[DB Error] afk.delete:', err.message));
    }
};

managers.guildPremium = {
    get: (guildId) => {
        if (!guildId) return null;
        const strId = String(guildId);
        const data = caches.guildPremium.get(strId);
        if (!data) return null;
        if (data.expiresAt && data.expiresAt < Date.now()) {
            return null;
        }
        return data;
    },
    isPremium: (guildId) => {
        if (!guildId) return false;
        return Boolean(managers.guildPremium.get(guildId));
    },
    set: (guildId, data = {}) => {
        if (!guildId) return;
        const strId = String(guildId);
        const item = {
            guildId: strId,
            addedBy: data.addedBy || null,
            addedAt: data.addedAt || Date.now(),
            expiresAt: data.expiresAt !== undefined ? data.expiresAt : null,
            warned24h: data.warned24h !== undefined ? Boolean(data.warned24h) : false
        };
        caches.guildPremium.set(strId, item);
        Models.GuildPremium.updateOne(
            { guildId: strId },
            { $set: item },
            { upsert: true }
        ).catch(err => console.error('[DB Error] guildPremium.set:', err.message));
    },
    markWarned24h: (guildId, val = true) => {
        if (!guildId) return;
        const strId = String(guildId);
        const item = caches.guildPremium.get(strId);
        if (item) {
            item.warned24h = val;
            caches.guildPremium.set(strId, item);
        }
        Models.GuildPremium.updateOne(
            { guildId: strId },
            { $set: { warned24h: val } }
        ).catch(err => console.error('[DB Error] guildPremium.markWarned24h:', err.message));
    },
    delete: (guildId) => {
        if (!guildId) return;
        const strId = String(guildId);
        caches.guildPremium.delete(strId);
        Models.GuildPremium.deleteOne({ guildId: strId })
            .catch(err => console.error('[DB Error] guildPremium.delete:', err.message));
    },
    findExpiringSoon: (windowMs = 24 * 60 * 60 * 1000) => {
        const now = Date.now();
        const results = [];
        for (const item of caches.guildPremium.values()) {
            if (item.expiresAt && !item.warned24h) {
                const timeLeft = item.expiresAt - now;
                if (timeLeft > 0 && timeLeft <= windowMs) {
                    results.push({ ...item });
                }
            }
        }
        return results;
    },
    findExpired: () => {
        const now = Date.now();
        const results = [];
        for (const item of caches.guildPremium.values()) {
            if (item.expiresAt && item.expiresAt <= now) {
                results.push({ ...item });
            }
        }
        return results;
    },
    list: () => {
        const now = Date.now();
        const valid = [];
        for (const data of caches.guildPremium.values()) {
            if (!data.expiresAt || data.expiresAt >= now) {
                valid.push(data);
            }
        }
        return valid;
    }
};



// Database connectivity & cache loader
let isInitialized = false;
let initPromise = null;

async function init(uri = MONGO_URI) {
    if (isInitialized) return;
    if (initPromise) return initPromise;

    initPromise = (async () => {
        try {
            if (mongoose.connection.readyState !== 1) {
                console.log('[DB] Connecting to MongoDB...');
                await mongoose.connect(uri, {
                    serverSelectionTimeoutMS: 15000
                });
                console.log('[DB] MongoDB Connected Successfully!');
            }

            // Populate in-memory caches
            const [
                profiles, liked, noprefixes, blacklist, prefixes,
                rankPerms, ignoreChans, userPrefs, setup, twoFourSeven,
                autoRoles, voiceRoles, vcStatuses, reboots, giveaways,
                spotifyProfiles, customPlaylists, afks, guildPremiums,
                noprefixClaimDocs
            ] = await Promise.all([
                Models.Profile.find({}).lean(),
                Models.Liked.find({}).lean(),
                Models.NoPrefix.find({}).lean(),
                Models.Blacklist.find({}).lean(),
                Models.Prefix.find({}).lean(),
                Models.RankPermission.find({}).lean(),
                Models.IgnoreChannel.find({}).lean(),
                Models.UserPreference.find({}).lean(),
                Models.Setup.find({}).lean(),
                Models.TwoFourSeven.find({}).lean(),
                Models.AutoRole.find({}).lean(),
                Models.VoiceRole.find({}).lean(),
                Models.VcStatus.find({}).lean(),
                Models.Reboot.find({}).lean(),
                Models.Giveaway.find({}).lean(),
                Models.SpotifyProfile.find({}).lean(),
                Models.Playlist.find({}).lean(),
                Models.Afk.find({}).lean(),
                Models.GuildPremium.find({}).lean(),
                Models.NoPrefixClaim.find({}).lean()
            ]);

            profiles.forEach(p => caches.profiles.set(p.userId, p));
            liked.forEach(l => caches.liked.set(l.userId, l.songs || []));
            noprefixes.forEach(n => {
                const id = n._id ? n._id.toString() : (n.id || (noprefixCounter++).toString());
                caches.noprefix.set(id, { ...n, id });
            });
            blacklist.forEach(b => caches.blacklist.set(b.userId, b));
            prefixes.forEach(p => caches.prefixes.set(p.guildId, p));
            rankPerms.forEach(r => caches.rankPermissions.set(r.rank, r));
            ignoreChans.forEach(i => caches.ignorechannels.set(`${i.guildId}:${i.channelId}`, i));
            userPrefs.forEach(u => caches.userpreferences.set(u.userId, u));
            setup.forEach(s => caches.setup.set(s.guildId, s));
            twoFourSeven.forEach(t => caches.twofourseven.set(t.guildId, t));
            autoRoles.forEach(a => caches.autorole.set(a.guildId, a));
            voiceRoles.forEach(v => caches.voicerole.set(v.guildId, v));
            vcStatuses.forEach(v => caches.vcstatus.set(v.guildId, v));
            reboots.forEach(r => caches.reboot.set(r.id, r));
            giveaways.forEach(g => caches.giveaways.set(g.messageId, g));
            spotifyProfiles.forEach(s => caches.spotify.set(s.userId, s));
            customPlaylists.forEach(pl => caches.playlists.set(pl.id, pl));
            afks.forEach(a => caches.afk.set(`${a.guildId}:${a.userId}`, a));
            guildPremiums.forEach(gp => caches.guildPremium.set(gp.guildId, gp));
            (noprefixClaimDocs || []).forEach(c => caches.noprefixClaims.set(c.userId, c));

            console.log('[DB] In-Memory Cache Loaded from MongoDB.');
            isInitialized = true;
        } catch (err) {
            console.error('❌ [DB] MongoDB Initialization Error:', err.message);
        }
    })();

    return initPromise;
}

// Automatically start connecting in background
init().catch(() => {});

// Backward compatibility helper for legacy code that calls client.db.db.prepare('SELECT 1').get()
const db = {
    prepare: () => ({
        get: () => ({ '1': 1 }),
        all: () => [],
        run: () => ({ changes: 1 })
    }),
    admin: () => mongoose.connection?.db?.admin()
};

const Database = {
    db,
    init,
    ping: async () => {
        const start = performance.now();
        try {
            if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
                await mongoose.connection.db.admin().ping();
                return performance.now() - start;
            }
            return -1;
        } catch {
            return -1;
        }
    },
    ...managers
};

module.exports = Database;
