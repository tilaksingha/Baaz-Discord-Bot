const {
  Client,
  Collection,
  GatewayIntentBits,
  Partials,
  WebhookClient
} = require("discord.js");
const mongoose = require("mongoose");
const { Riffy } = require("riffy");
const fs = require("fs");
const { ClusterClient, getInfo } = require("discord-hybrid-sharding");
const Topgg = require("@top-gg/sdk");
const { sendText } = require("../utils/logWebhooks.js");
const con = require("../console/designerConsole");

class MainClient extends Client {
  constructor() {
    super({
      shards: getInfo().SHARD_LIST,
      shardCount: getInfo().TOTAL_SHARDS,
      allowedMentions: {
        parse: ["roles", "users", "everyone"],
        repliedUser: false,
      },
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildPresences, // streamer live alerts (notify)
        GatewayIntentBits.DirectMessages,
      ],
    });

    this.config = require("../config/config");
    this.emoji = require("../config/emoji");
    this.color = this.config.color;
    con.ok("CONFIG", `brand ${this.color} • prefix "${this.config.prefix}" • presence ${this.config.presence?.status} • ${this.config.nodes.length} lavalink node(s)`);
    this.invite = this.config.botInviteUrl || this.config.invite;
    this.commands = new Collection();
    this.aliases = new Collection();
    this.cluster = new ClusterClient(this);
    this.topgg = new Topgg.Api(this.config.topgg_Api);
    this.error = new WebhookClient({ url: this.config.error_log });

    con.info("LAVALINK", this.config.nodes.map((n) => `${n.name} (${n.host}:${n.port}${n.secure ? ", ssl" : ""})`).join("  •  "));

    try {
      con.debug("LAVALINK", "initializing manager...");

      this.manager = new Riffy(this, this.config.nodes, {
        // ✅ Safe send function (fixed for all Riffy/Lavalink versions)
        send: (packet) => {
          if (!packet) return;

          const guildId = packet.guild_id || (packet.d && packet.d.guild_id);
          if (!guildId) return;

          const guild = this.guilds.cache.get(guildId);
          if (guild && guild.shard) guild.shard.send(packet);
        },

        defaultSearchPlatform: "ytmsearch",
        restVersion: "v4",

        // Patient retries for rate-limited public nodes (Riffy reads these
        // ONLY at this level — per-node values would be silently ignored).
        reconnectTimeout: 15000,
        reconnectTries: 5,

        // AjieDev's proxy answers WS + /v4/loadtracks but 404s /v4/info, so the
        // mandatory info check must not sink an otherwise healthy node.
        // (Verified live: INFO 404 vs LOADTRACKS 200 on the same host.)
        bypassChecks: { nodeFetchInfo: true },

        spotify: {
          clientId: this.config.spotiId,
          clientSecret: this.config.spotiSecret,
        },
      });

      con.ok("LAVALINK", "manager initialized");
    } catch (error) {
      con.error("LAVALINK", `init failed — ${con.shortError(error)}`);
      return;
    }

    // ✅ Riffy Node Events
    this.manager.on("nodeConnect", (node) => {
      con.ok("LAVALINK", `node ${node.name} connected`);
      // Re-seat 247 guilds whose players died with the outage (self-guarded).
      try {
        require("../handlers/rejoin247").resume247Guilds(this, "node-connect").catch(() => {});
      } catch {}
    });

    this.manager.on("nodeReady", (node) => {
      con.ok("LAVALINK", `node ${node.name} ready`);
    });

    this.manager.on("nodeError", (node, error) => {
      // Definitive failure (Riffy already exhausted its retries) — single report.
      con.error("LAVALINK", `node ${node.name} failed — ${con.shortError(error)}`);
    });

    this.manager.on("nodeDisconnect", (node, info) => {
      // Riffy owns the retry loop — a disconnect alone only means a retry is
      // in flight. The close code/reason is the real diagnostic (e.g. 4000 =
      // provider rate-limit), so always log it.
      const code = info?.event ?? info?.code ?? "?";
      const reason = info?.reason || "no reason given";
      con.debug("LAVALINK", `node ${node.name} dropped — Riffy retry in flight`, `close ${code} • ${reason}`);
    });

    this.manager.on("nodeReconnect", (node) => {
      con.debug("LAVALINK", `node ${node.name} retrying...`);
    });

    this.manager.on("playerException", (player, error) => {
      con.error("PLAYER", `${player.guildId} — ${con.shortError(error)}`);
    });

    con.debug("CLIENT", "riffy listeners armed + voice-state bridge on");

    // ✅ Voice state updates for Riffy
    this.on("raw", (data) => {
      if (!data?.t) return;
      if (data.t === "VOICE_STATE_UPDATE") {
        // Only forward state updates for the bot itself to reduce noise
        if (data.d?.user_id === this.user?.id) {
          this.manager.updateVoiceState(data);
        }
        return;
      }
      if (data.t === "VOICE_SERVER_UPDATE") {
        // Riffy's setServerUpdate requires endpoint + token.
        // Incomplete payloads (missing endpoint) are transient and will be
        // re-sent by Discord after a region change or session reconnect.
        // We safely ignore them instead of letting Riffy throw.
        if (data.d?.endpoint && data.d?.token) {
          this.manager.updateVoiceState(data);
        } else {
          con.debug("VOICE", `ignored VOICE_SERVER_UPDATE without endpoint/token for guild ${data.d?.guild_id || "unknown"}`);
        }
        return;
      }
    });

    // ✅ Error Handling
    this.on("error", (error) => {
      con.error("CLIENT", con.shortError(error));
      if (error.message && !error.message.includes("ChannelNotCached")) {
        sendText(this, "error-log", `\`\`\`js\n${error.stack}\`\`\``);
      }
    });

    process.on("unhandledRejection", (error) => {
      // Known noisy probe: Lavalink stats fetch missed — connection stays healthy.
      if (error?.message?.includes("nodeFetchInfo")) {
        con.debug("LAVALINK", "stats probe missed (connection healthy, continuing)");
        return;
      }
      // Riffy advances the queue internally after trackEnd/loop; when it fires
      // against an empty queue it rejects with "Queue is empty" (e.g. a track
      // that ended with nothing pending). Expected race, not a bot bug.
      if (error?.message?.includes("Queue is empty")) {
        con.debug("PLAYER", "Riffy advanced an empty queue after track end — ignored");
        return;
      }
      // Riffy REST failures (play/pause/seek vs a flaky node) — music-scoped, concise.
      // NOTE: Riffy's play() fires updatePlayer without awaiting, so a dead
      // provider surfaces here (not in command catch blocks). Log host-only —
      // the raw message embeds the full session URL + query and spams logs.
      if (error?.message?.includes("Making Node Request")) {
        const m = String(error.message).match(/(GET|POST|PATCH|DELETE)\s+https?:\/\/([^/\s?]+)/i);
        con.error("LAVALINK", m ? `node ${m[2]} unreachable (${m[1]} failed) — failover on next resolve` : "Lavalink node unreachable — failover on next resolve");
      } else {
        con.error("REJECT", con.shortError(error, 2));
      }

      if (
        error.message &&
        (error.message.includes("Player is already destroyed") ||
          error.message.includes("ChannelNotCached") ||
          error.message.includes("Unknown Webhook"))
      ) {
        con.debug("HANDLED", error.message);
      } else {
        sendText(this, "error-log", `\`\`\`js\n${error.stack}\`\`\``);
      }
    });

    process.on("uncaughtException", (error) => {
      con.error("FATAL", con.shortError(error));
      con.errorDetail("FATAL", error);
      sendText(this, "error-log", `\`\`\`js\n${error.stack}\`\`\``);
    });

    // ✅ Load handlers dynamically
    con.phase(1, 5, "CORE", "loading handlers...");
    ["aliases", "mcommands"].forEach((x) => (this[x] = new Collection()));
    ["command", "player", "node", "shardLogger"].forEach((x) =>
      require(`../handlers/${x}`)(this)
    );
    // ✅ Global slash manager (discovers each command's individual slash definition)
    require("../handlers/slashManager")(this);
  }

  // � Node management helpers
  getAvailableNodes() {
    if (!this.manager || !this.manager.nodes) return [];

    const availableNodes = [];
    for (const nodeConfig of this.manager.nodes) {
      if (this.manager.nodeMap?.has(nodeConfig.name)) {
        const node = this.manager.nodeMap.get(nodeConfig.name);
        if (node?.connected) {
          availableNodes.push({ name: nodeConfig.name, node });
        }
      }
    }

    return availableNodes;
  }

  hasAvailableNodes() {
    return this.getAvailableNodes().length > 0;
  }

  // 🧹 Safe destroy for music players
  async destroyPlayerSafely(guildId) {
    try {
      const player = this.manager.players.get(guildId);
      if (player && !player.destroyed) {
        await player.destroy();
      }
    } catch (error) {
      if (
        !error.message ||
        !error.message.includes("Player is already destroyed")
      ) {
        console.error("[PLAYER DESTROY ERROR]", error);
      }
    }
  }

  // 💾 MongoDB Connection
  async ConnectMongo() {
    con.info("MONGO", "connecting...");
    mongoose.set("strictQuery", true);

    const mongoURI =
      this.config.Mongo ||
      "mongodb://EllenMusic:op@node3.nexcloud.xyz:2000/?directConnection=true&serverSelectionTimeoutMS=2000&appName=mongosh+2.5.8";

    const connectWithRetry = () => {
      mongoose
        .connect(mongoURI, {
          serverSelectionTimeoutMS: 30000,
          connectTimeoutMS: 30000,
          socketTimeoutMS: 30000,
          maxPoolSize: 10,
          heartbeatFrequencyMS: 10000,
        })
        .then(() => con.ok("MONGO", "connected"))
        .catch((error) => {
          con.error("MONGO", `connection failed, retrying in 5s — ${con.shortError(error)}`);
          setTimeout(connectWithRetry, 5000);
        });
    };

    connectWithRetry();
  }

  // 🧩 Event loader
  async loadEvents() {
    const files = fs.readdirSync("./src/events/");
    files.forEach((file) => {
      const eventName = file.split(".")[0];
      require(`${process.cwd()}/src/events/${file}`)(this);
      con.debug("EVENTS", `${eventName}.js hooked`);
    });
    con.ok("EVENTS", `${files.length} event file(s) hooked`);
    con.phase(3, 5, "EVENTS", "router armed");
  }

  // 🔄 Command hot reload
  async reloadCommand(commandName) {
    const folders = fs.readdirSync("./src/commands");
    for (const folder of folders) {
      const filePath = `./src/commands/${folder}/${commandName}.js`;
      if (fs.existsSync(filePath)) {
        try {
          delete require.cache[require.resolve(filePath)];
          const newCommand = require(filePath);
          this.commands.set(newCommand.name, newCommand);
          return { success: true, name: newCommand.name };
        } catch (err) {
          return { success: false, error: err };
        }
      }
    }
    return { success: false, error: new Error("Command not found") };
  }

  connect() {
    return super.login(this.config.token);
  }
}

module.exports = MainClient;
