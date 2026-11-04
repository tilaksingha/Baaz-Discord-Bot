const { Client, GatewayIntentBits, Collection } = require("discord.js");
const { Kazagumo, Plugins } = require("kazagumo");
const { readdirSync, existsSync } = require("fs");
const { Connectors } = require("shoukaku");
const Spotify = require("kazagumo-spotify");
const { ClusterClient, getInfo } = require("discord-hybrid-sharding");
const loadPlayerManager = require("../loaders/loadPlayerManager");
const permissionHandler = require("../events/Client/PremiumChecks");
const VoiceHealthMonitor = require("../utils/voiceHealthMonitor");

class MusicBot extends Client {
  constructor() {
    let clusterInfo = null;
    try {
      clusterInfo = getInfo();
    } catch {
      clusterInfo = null;
    }

    const clientOptions = {
      intents: 34803,
      partials: ["MESSAGE", "CHANNEL", "REACTION"],
      properties: {
        browser: "Discord Android",
      },
      allowedMentions: {
        parse: ["roles", "users", "everyone"],
        repliedUser: false,
      },
      rest: {
        timeout: 60000
      }
    };

    if (clusterInfo?.SHARD_LIST && clusterInfo?.TOTAL_SHARDS) {
      clientOptions.shards = clusterInfo.SHARD_LIST;
      clientOptions.shardCount = clusterInfo.TOTAL_SHARDS;
    }

    super(clientOptions);
    this._clusterInfo = clusterInfo;

    this.commands = new Collection();
    this.slashCommands = new Collection();
    this.config = require("../config.js");

    // Support multiple owners from config.json (array, comma/space-separated string, or single string)
    const rawOwners = this.config.ownerID || [];
    this.owners = Array.isArray(rawOwners)
      ? rawOwners.map(id => String(id).trim()).filter(Boolean)
      : typeof rawOwners === "string"
      ? rawOwners.split(/[\s,]+/).map(id => id.trim()).filter(Boolean)
      : [];

    this.isOwner = (userId) => {
      if (!userId) return false;
      const id = String(userId).trim();
      if (Array.isArray(this.owners) && this.owners.includes(id)) return true;
      if (Array.isArray(this.config?.ownerID) && this.config.ownerID.map(String).includes(id)) return true;
      if (typeof this.config?.ownerID === "string" && this.config.ownerID === id) return true;
      try {
        const profile = this.db?.profiles?.get?.(id);
        if (profile?.rank === 'Owner') return true;
      } catch { }
      return false;
    };

    this.syncOwners = () => {
      try {
        if (this.db?.profiles) {
          const teamProfiles = this.db.profiles.find();
          if (Array.isArray(teamProfiles)) {
            for (const p of teamProfiles) {
              if (p?.rank === 'Owner' && p?.userId && !this.owners.includes(String(p.userId))) {
                this.owners.push(String(p.userId));
              }
            }
          }
        }
      } catch { }
    };

    this.prefix = this.config.prefix;
    this.color = this.config.color;
    this.embedColor = this.config.color;
    this.button = require("../custom/button.js");
    this.embed = require("../custom/embed.js")(this.color);
    require("../custom/numformat")(this);
    this.aliases = new Collection();
    this.logger = require("../utils/logger.js");
    if (this._clusterInfo) {
      try {
        this.cluster = new ClusterClient(this);
      } catch {
        this.cluster = null;
      }
    }
    if (!this.cluster) {
      this.cluster = {
        id: 0,
        totalShards: 1,
        count: 1,
        respawnAll: async () => { process.exit(0); },
        broadcastEval: async (fn) => [await fn(this)],
        send: () => {}
      };
    }
    this.emoji = require("../emojis.js");
    if (!this.token) this.token = this.config.token;
    this.manager = null;
    this.cooldowns = new Collection();
    this.sendErrorLog = (error, context) => require("../utils/errorLogger")(this, error, context);
    this.db = require("./Database");
    this.syncOwners();
    this.logger.log("[DB] MongoDB Initialized", "ready");

    try {
      this.voiceHealthMonitor = new VoiceHealthMonitor(this);
      this.logger.log("[VoiceHealth] Monitor Initialized Successfully", "ready");
    } catch (err) {
      this.logger.log(`[VoiceHealth] Failed to initialize: ${err.message}`, "error");
      console.error(err);
    }

    permissionHandler(this);
    loadPlayerManager(this);
    [
      "loadClients",
      "loadCommands",
      "loadNodes",
      "loadPlayers",
    ].forEach((handler) => {
      require(`../loaders/${handler}`)(this);
    });
  }

  connect() {
    return super.login(this.token);
  }
}

module.exports = MusicBot;
