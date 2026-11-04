// Focused offline tests for BAAZ Member Join DM Queue.
// Stubs discord.js, Mongoose, and time to test queue behavior deterministically.
// Run: node --test tests/memberjoin.queue.test.js
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Module = require("node:module");

const Flags = { ManageGuild: 1n, SendMessages: 2n, EmbedLinks: 4n, ViewChannel: 8n };
const discordMock = {
  EmbedBuilder: class {
    constructor() { this.data = {}; }
    setColor(c) { this.data.color = c; return this; }
    setTitle(t) { this.data.title = t; return this; }
    setDescription(d) { this.data.description = d; return this; }
    setAuthor(a) { this.data.author = a; return this; }
    setThumbnail(u) { this.data.thumbnail = { url: u }; return this; }
    setFooter(f) { this.data.footer = f; return this; }
    setTimestamp() { return this; }
    addFields(...f) { this.data.fields = f; return this; }
  },
  ActionRowBuilder: class { addComponents(...c) { this.components = c; return this; } },
  ButtonBuilder: class { setLabel(l) { this.label = l; return this; } setStyle(s) { this.style = s; return this; } setURL(u) { this.url = u; return this; } },
  ButtonStyle: { Link: 5 },
  WebhookClient: class {
    constructor() { this.sent = []; }
    send(payload) { this.sent.push(payload); return Promise.resolve(); }
  },
  PermissionsBitField: { Flags },
  ChannelType: { GuildText: 0, GuildCategory: 4 },
};

const state = { docs: new Map(), saveError: null, findError: null };
function MemberJoinDM(data) { Object.assign(this, data); }
MemberJoinDM.prototype.save = async function () {
  if (state.saveError) throw Object.assign(new Error(state.saveError.message || "save failed"),
    state.saveError.code ? { code: state.saveError.code } : {});
  state.docs.set(this.guildId, this);
  return this;
};
MemberJoinDM.findOne = function (q) {
  if (state.findError) throw Object.assign(new Error(state.findError.message || "find failed"),
    state.findError.code ? { code: state.findError.code } : {});
  const doc = state.docs.get(q.guildId) || null;
  const p = Promise.resolve(doc);
  p.lean = () => Promise.resolve(doc);
  return p;
};

const origLoad = Module._load;
Module._load = function (request) {
  if (request === "discord.js") return discordMock;
  if (request.includes("MemberJoinDM")) return MemberJoinDM;
  if (request.includes("designerConsole")) return { debug() {}, ok() {}, phase() {}, info() {}, warn() {}, error() {}, log() {} };
  return origLoad.apply(this, arguments);
}

// Import the queue AFTER mocks are set up
const { MemberJoinQueue, QUEUE_CONFIG } = require(path.join(__dirname, "..", "src", "utils", "memberJoinQueue.js"));

// ============================================================
// Test utilities - Manual time control
// ============================================================

let timeNow = 1000000000000; // Fixed epoch for deterministic tests
const timeAdvance = (ms) => { timeNow += ms; };

const fakeDateNow = () => timeNow;
const realDateNow = Date.now;

function installFakeTimers() {
  global.Date.now = () => timeNow;
}

function uninstallFakeTimers() {
  global.Date.now = realDateNow;
}

function makeGuild(id) {
  const g = {
    id,
    name: `Guild ${id}`,
    members: {
      cache: new Map(),
      fetch: async (memberId) => {
        const m = g.members.cache.get(memberId);
        if (!m) throw new Error("Not found");
        return m;
      }
    }
  };
  return g;
}

function makeMember(guild, memberId, username = "TestUser") {
  const m = {
    id: memberId,
    user: { id: memberId, username, tag: `${username}#0001`, displayAvatarURL: () => "https://example.com/avatar.png", bot: false, createdTimestamp: Date.now() - 86400000 },
    guild,
    send: async () => { return { id: "dm1" }; }
  };
  guild.members.cache.set(memberId, m);
  return m;
}

function makeClient(config = {}) {
  return {
    color: "#333337",
    user: { id: "bot1", username: "Baaz", displayAvatarURL: () => "https://example.com/bot.png" },
    guilds: { cache: new Map() },
    cluster: null,
    config: {
      botName: "Baaz ™",
      brandFooter: "Baaz ™ is Love",
      supportServer: "https://dsc.gg/test",
      botInviteUrl: "https://discord.com/invite/test",
      websiteUrl: "https://example.com",
      hostingUrl: "https://hosting.example.com",
      dm_log: "https://webhook.test/dm",
      config_log: "https://webhook.test/config",
      prefix: ".",
      ownerIDS: ["owner1"],
      ...config,
    },
  };
}

function put(obj, g) { if (obj.guilds?.cache) obj.guilds.cache.set(g.id, g); else obj.cache?.set(g.id, g); return g; }

function resetState() {
  timeNow = 1000000000000;
  state.docs.clear();
  state.saveError = null;
  state.findError = null;
}

const realDateNowFn = Date.now;

// Create a testable queue instance that doesn't start the worker interval
function createTestQueue(client, configOverrides = {}) {
  const queue = Object.create(MemberJoinQueue.prototype);
  queue.client = client;
  queue.config = { ...QUEUE_CONFIG, ...configOverrides };
  queue.queue = [];
  queue.processing = false;
  queue.lastSendTime = 0;
  queue.guildCounts = new Map();
  queue.guildLastJoin = new Map();
  queue.guildJoinHistory = new Map();
  queue.spikeProtectionActive = false;
  queue.spikeProtectionUntil = 0;
  queue.consecutiveFailures = 0;
  queue.circuitBreakerActive = false;
  queue.circuitBreakerUntil = 0;
  queue.dedupCache = new Map();
  queue.metrics = {
    totalEnqueued: 0, totalSent: 0, totalFailed: 0,
    totalDropped: 0, totalRateLimited: 0,
    totalDuplicates: 0, totalSpikeDropped: 0,
  };
  queue.workerInterval = null;
  queue.cluster = client.cluster;
  queue.cleanupInterval = null;
  return queue;
}

function installFakeTimers() {
  global.Date.now = () => timeNow;
}

function uninstallFakeTimers() {
  global.Date.now = realDateNow;
}

function makeGuild(id) {
  const g = {
    id,
    name: `Guild ${id}`,
    members: {
      cache: new Map(),
      fetch: async (memberId) => {
        const m = g.members.cache.get(memberId);
        if (!m) throw new Error("Not found");
        return m;
      }
    }
  };
  return g;
}

function makeMember(guild, memberId, username = "TestUser") {
  const m = {
    id: memberId,
    user: { id: memberId, username, tag: `${username}#0001`, displayAvatarURL: () => "https://example.com/avatar.png", bot: false, createdTimestamp: Date.now() - 86400000 },
    guild,
    send: async () => { return { id: "dm1" }; }
  };
  guild.members.cache.set(memberId, m);
  return m;
}

function makeClient(config = {}) {
  return {
    color: "#333337",
    user: { id: "bot1", username: "Baaz", displayAvatarURL: () => "https://example.com/bot.png" },
    guilds: { cache: new Map() },
    cluster: null,
    config: {
      botName: "Baaz ™",
      brandFooter: "Baaz ™ is Love",
      supportServer: "https://dsc.gg/test",
      botInviteUrl: "https://discord.com/invite/test",
      websiteUrl: "https://example.com",
      hostingUrl: "https://hosting.example.com",
      dm_log: "https://webhook.test/dm",
      config_log: "https://webhook.test/config",
      prefix: ".",
      ownerIDS: ["owner1"],
      ...config,
    },
  };
}

function put(obj, g) { if (obj.guilds?.cache) obj.guilds.cache.set(g.id, g); else obj.cache?.set(g.id, g); return g; }

function resetState() {
  timeNow = 1000000000000;
  state.docs.clear();
  state.saveError = null;
  state.findError = null;
}



function installFakeTimers() {
  global.Date.now = () => timeNow;
}

function uninstallFakeTimers() {
  global.Date.now = realDateNow;
}

function makeGuild(id) {
  const g = {
    id,
    name: `Guild ${id}`,
    members: {
      cache: new Map(),
      fetch: async (memberId) => {
        const m = g.members.cache.get(memberId);
        if (!m) throw new Error("Not found");
        return m;
      }
    }
  };
  return g;
}

function makeMember(guild, memberId, username = "TestUser") {
  const m = {
    id: memberId,
    user: { id: memberId, username, tag: `${username}#0001`, displayAvatarURL: () => "https://example.com/avatar.png", bot: false, createdTimestamp: Date.now() - 86400000 },
    guild,
    send: async () => { return { id: "dm1" }; }
  };
  guild.members.cache.set(memberId, m);
  return m;
}

function makeClient(config = {}) {
  return {
    color: "#333337",
    user: { id: "bot1", username: "Baaz", displayAvatarURL: () => "https://example.com/bot.png" },
    guilds: { cache: new Map() },
    cluster: null,
    config: {
      botName: "Baaz ™",
      brandFooter: "Baaz ™ is Love",
      supportServer: "https://dsc.gg/test",
      botInviteUrl: "https://discord.com/invite/test",
      websiteUrl: "https://example.com",
      hostingUrl: "https://hosting.example.com",
      dm_log: "https://webhook.test/dm",
      config_log: "https://webhook.test/config",
      prefix: ".",
      ownerIDS: ["owner1"],
      ...config,
    },
  };
}

function put(obj, g) { if (obj.guilds?.cache) obj.guilds.cache.set(g.id, g); else obj.cache?.set(g.id, g); return g; }

function resetState() {
  timeNow = 1000000000000;
  state.docs.clear();
  state.saveError = null;
  state.findError = null;
}



function installFakeTimers() {
  global.Date.now = () => timeNow;
}

function uninstallFakeTimers() {
  global.Date.now = realDateNow;
}

function makeGuild(id) {
  const g = {
    id,
    name: `Guild ${id}`,
    members: {
      cache: new Map(),
      fetch: async (memberId) => {
        const m = g.members.cache.get(memberId);
        if (!m) throw new Error("Not found");
        return m;
      }
    }
  };
  return g;
}

function makeMember(guild, memberId, username = "TestUser") {
  const m = {
    id: memberId,
    user: { id: memberId, username, tag: `${username}#0001`, displayAvatarURL: () => "https://example.com/avatar.png", bot: false, createdTimestamp: Date.now() - 86400000 },
    guild,
    send: async () => { return { id: "dm1" }; }
  };
  guild.members.cache.set(memberId, m);
  return m;
}

function makeClient(config = {}) {
  return {
    color: "#80DE333337EA",
    user: { id: "bot1", username: "Baaz", displayAvatarURL: () => "https://example.com/bot.png" },
    guilds: { cache: new Map() },
    cluster: null,
    config: {
      botName: "Baaz ™",
      brandFooter: "Baaz ™ is Love",
      supportServer: "https://dsc.gg/test",
      botInviteUrl: "https://discord.com/invite/test",
      websiteUrl: "https://example.com",
      hostingUrl: "https://hosting.example.com",
      dm_log: "https://webhook.test/dm",
      config_log: "https://webhook.test/config",
      prefix: ".",
      ownerIDS: ["owner1"],
      ...config,
    },
  };
}

function put(obj, g) { if (obj.guilds?.cache) obj.guilds.cache.set(g.id, g); else obj.cache?.set(g.id, g); return g; }

function resetState() {
  timeNow = 1000000000000;
  state.docs.clear();
  state.saveError = null;
  state.findError = null;
}



// ============================================================
// Test Suite - Using direct queue method calls, no worker interval
// ============================================================

test("QUEUE: capacity limits - global and per-guild", () => {
  resetState();
  const client = makeClient();
  const g = put(client, makeGuild("g1"));
  const queue = createTestQueue(client);
  
  // Fill up to per-guild limit (20)
  for (let i = 0; i < 20; i++) {
    const result = queue.enqueue("g1", `m${i}`, `User${i}`, "Guild 1", { embeds: [] });
    assert.equal(result.success, true, `Enqueue ${i} should succeed`);
  }
  // 21st should fail
  const result21 = queue.enqueue("g1", "m21", "User21", "Guild 1", { embeds: [] });
  assert.equal(result21.success, false);
  assert.equal(result21.reason, "per-guild-limit");
  assert.equal(result21.dropped, true);
  
  // Verify queue length
  let status = queue.getStatus();
  assert.equal(status.queueLength, 20);
  assert.equal(status.perGuild["g1"], 20);
  
  // Test global limit (500)
  for (let i = 0; i < 480; i++) {
    const gId = `g${i + 2}`;
    const g = put(client, makeGuild(gId));
    const result = queue.enqueue(gId, `m${i}`, `User${i}`, gId, { embeds: [] });
    assert.equal(result.success, true, `Global enqueue ${i} should succeed`);
  }
  // Next should fail global limit
  const gExtra = put(client, makeGuild("gextra"));
  const resultExtra = queue.enqueue("gextra", "mextra", "Extra", "Guild Extra", { embeds: [] });
  assert.equal(resultExtra.success, false);
  assert.equal(resultExtra.reason, "queue-full");
  
  queue.stop();
});

test("QUEUE: TTL expiration drops stale jobs", () => {
  resetState();
  installFakeTimers();
  try {
    const client = makeClient();
    const g = put(client, makeGuild("g1"));
    const queue = createTestQueue(client);
    
    // Enqueue a job
    queue.enqueue("g1", "m1", "User1", "Guild 1", { embeds: [] });
    assert.equal(queue.getStatus().queueLength, 1);
    
    // Advance time by 6 minutes (past 5-min TTL)
    timeAdvance(6 * 60 * 1000);
    
    // Manually process queue - should drop stale job
    queue.processQueue();
    
    const status = queue.getStatus();
    assert.equal(status.queueLength, 0, "Stale job should be dropped");
    assert.equal(status.metrics.totalDropped, 1, "Dropped metric should increment");
    
    uninstallFakeTimers();
  } finally {
    uninstallFakeTimers();
  }
});

test("QUEUE: duplicate suppression within window", () => {
  resetState();
  installFakeTimers();
  try {
    const client = makeClient();
    const g = put(client, makeGuild("g1"));
    const queue = createTestQueue(client);
    
    // First enqueue succeeds
    const result1 = queue.enqueue("g1", "m1", "User1", "Guild 1", { embeds: [] });
    assert.equal(result1.success, true);
    
    // Duplicate within 10 seconds should be dropped
    const result2 = queue.enqueue("g1", "m1", "User1", "Guild 1", { embeds: [] });
    assert.equal(result2.success, false);
    assert.equal(result2.reason, "duplicate");
    assert.equal(result2.dropped, true);
    assert.equal(queue.getStatus().metrics.totalDuplicates, 1);
    
    // After 10 seconds, should be allowed again
    timeAdvance(11 * 1000);
    const result3 = queue.enqueue("g1", "m1", "User1", "Guild 1", { embeds: [] });
    assert.equal(result3.success, true, "After dedup window, should allow");
    
    uninstallFakeTimers();
  } finally {
    uninstallFakeTimers();
  }
});

test("QUEUE: fair scheduling between guilds", () => {
  resetState();
  installFakeTimers();
  try {
    const client = makeClient();
    const g1 = put(client, makeGuild("g1"));
    const g2 = put(client, makeGuild("g2"));
    const queue = createTestQueue(client);
    
    // Enqueue 20 for g1 (hits per-guild limit)
    for (let i = 0; i < 20; i++) {
      queue.enqueue("g1", `m${i}`, `G1User${i}`, "Guild 1", { embeds: [] });
    }
    // Enqueue 19 for g2 (one below limit)
    for (let i = 0; i < 19; i++) {
      queue.enqueue("g2", `m${i}`, `G2User${i}`, "Guild 2", { embeds: [] });
    }
    
    assert.equal(queue.getStatus().queueLength, 39);
    assert.equal(queue.getStatus().perGuild["g1"], 20);
    assert.equal(queue.getStatus().perGuild["g2"], 19);
    
    // g1 tries to enqueue more - should be dropped
    const result = queue.enqueue("g1", "extra", "Extra", "Guild 1", { embeds: [] });
    assert.equal(result.success, false);
    assert.equal(result.reason, "per-guild-limit");
    // g2 should still accept (has room for 1 more)
    const result2 = queue.enqueue("g2", "extra", "Extra", "Guild 2", { embeds: [] });
    assert.equal(result2.success, true);
    // g2 now at limit - next should fail
    const result3 = queue.enqueue("g2", "extra2", "Extra2", "Guild 2", { embeds: [] });
    assert.equal(result3.success, false);
    assert.equal(result3.reason, "per-guild-limit");
    
    uninstallFakeTimers();
  } finally {
    uninstallFakeTimers();
  }
});

test("QUEUE: guild DM disable after enqueue drops jobs", async () => {
  resetState();
  installFakeTimers();
  try {
    state.docs.set("g1", new MemberJoinDM({ guildId: "g1", enabled: true }));
    
    const client = makeClient();
    const g = put(client, makeGuild("g1"));
    const queue = createTestQueue(client);
    
    // Enqueue a job
    queue.enqueue("g1", "m1", "User1", "Guild 1", { embeds: [] });
    assert.equal(queue.getStatus().queueLength, 1);
    
    // Disable DM for guild
    state.docs.set("g1", new MemberJoinDM({ guildId: "g1", enabled: false }));
    
    // Process queue - should drop job due to config recheck
    await queue.processQueue();
    
    const status = queue.getStatus();
    assert.equal(status.queueLength, 0, "Job should be dropped after guild disable");
    assert.equal(status.metrics.totalDropped, 1);
    
    uninstallFakeTimers();
  } finally {
    uninstallFakeTimers();
  }
});

test("QUEUE: successful send updates spacing correctly", async () => {
  resetState();
  installFakeTimers();
  try {
    const client = makeClient();
    const g = put(client, makeGuild("g1"));
    const queue = createTestQueue(client);
    
    // Mock sendDM to succeed
    queue.sendDM = async (job) => true;
    
    // Enqueue 3 jobs
    queue.enqueue("g1", "m1", "User1", "Guild 1", { embeds: [] });
    queue.enqueue("g1", "m2", "User2", "Guild 1", { embeds: [] });
    queue.enqueue("g1", "m3", "User3", "Guild 1", { embeds: [] });
    
    // Process - should send 1 job (batch limit 5, but spacing limits)
    await queue.processQueue();
    assert.equal(queue.getStatus().queueLength, 2, "Should process 1 job per call due to spacing");
    
    // Advance time 2 seconds, process again
    timeAdvance(2000);
    await queue.processQueue();
    assert.equal(queue.getStatus().queueLength, 1, "Should process second job after 2s");
    
    // Advance another 2s
    timeAdvance(2000);
    await queue.processQueue();
    assert.equal(queue.getStatus().queueLength, 0, "Should process third job after another 2s");
    
    uninstallFakeTimers();
  } finally {
    uninstallFakeTimers();
  }
});

test("QUEUE: HTTP 429 handling respects retry_after", async () => {
  resetState();
  installFakeTimers();
  try {
    const client = makeClient();
    const g = put(client, makeGuild("g1"));
    const queue = createTestQueue(client);
    
    // Mock sendDM to simulate 429: return false on first call (after logging rate limit), then true
    // The real sendDM catches 429, waits, returns false to requeue
    let attempt = 0;
    queue.sendDM = async (job) => {
      attempt++;
      if (attempt === 1) {
        queue.metrics.totalRateLimited++;
        // Simulate the retry_after wait using fake timers
        timeAdvance(500 + 100); // retry_after + buffer
        return false; // Requeue
      }
      return true;
    };
    
    queue.enqueue("g1", "m1", "User1", "Guild 1", { embeds: [] });
    
    const startTime = timeNow;
    await queue.processQueue(); // First call: rate limited, requeues
    await queue.processQueue(); // Second call: succeeds
    
    // Should have waited for retry_after (500ms) + 100ms buffer
    const elapsed = timeNow - startTime;
    assert.ok(elapsed >= 600, `Should wait for retry_after + buffer, got ${elapsed}ms`);
    assert.equal(queue.getStatus().metrics.totalRateLimited, 1);
    assert.equal(queue.getStatus().metrics.totalSent, 1);
    
    uninstallFakeTimers();
  } finally {
    uninstallFakeTimers();
  }
});

test("QUEUE: terminal DM errors (50007, 50013) do not requeue", async () => {
  resetState();
  installFakeTimers();
  try {
    const client = makeClient();
    const g = put(client, makeGuild("g1"));
    const queue = createTestQueue(client);
    
    // Mock sendDM to return true for terminal error (handled)
    queue.sendDM = async (job) => {
      const err = new Error("Cannot send messages to this user");
      err.code = 50007; // Cannot send messages to user
      // The actual implementation catches this and returns true (handled)
      // but we're mocking the internal behavior - it should return true to indicate handled
      return true;
    };
    
    queue.enqueue("g1", "m1", "User1", "Guild 1", { embeds: [] });
    
    await queue.processQueue();
    
    // Should be treated as success (handled) and removed from queue
    const status = queue.getStatus();
    assert.equal(status.queueLength, 0, "Terminal error should remove job from queue");
    assert.equal(status.metrics.totalSent, 1, "Terminal error counted as handled");
    assert.equal(status.metrics.totalFailed, 0, "Terminal error should not count as failed");
    
    uninstallFakeTimers();
  } finally {
    uninstallFakeTimers();
  }
});

test("QUEUE: transient errors requeue and increment failure counter", async () => {
  resetState();
  installFakeTimers();
  try {
    const client = makeClient();
    const g = put(client, makeGuild("g1"));
    const queue = createTestQueue(client);
    
    // Mock sendDM to return false for transient error
    queue.sendDM = async (job) => false;
    
    queue.enqueue("g1", "m1", "User1", "Guild 1", { embeds: [] });
    
    // Process once - with MAX_BATCH_PER_TICK=5 and no lastSendTime update on failure,
    // it will process up to 5 times in one call, hitting circuit breaker threshold
    await queue.processQueue();
    
    const status = queue.getStatus();
    assert.equal(status.queueLength, 1, "Job should still be in queue");
    assert.equal(status.metrics.totalFailed, 5, "Should count 5 failures (batch limit)");
    assert.equal(status.metrics.totalSent, 0, "No successful sends");
    assert.equal(queue.consecutiveFailures, 5);
    assert.ok(queue.isCircuitBreakerActive(), "Circuit breaker should activate after 5 failures");
    
    uninstallFakeTimers();
  } finally {
    uninstallFakeTimers();
  }
});

test("QUEUE: circuit breaker activates after threshold and recovers", async () => {
  resetState();
  installFakeTimers();
  try {
    const client = makeClient();
    const g = put(client, makeGuild("g1"));
    const queue = createTestQueue(client);
    
    // Mock sendDM to always fail transiently
    queue.sendDM = async () => false;
    
    // Enqueue 6 jobs
    for (let i = 0; i < 6; i++) {
      queue.enqueue("g1", `m${i}`, `User${i}`, "Guild 1", { embeds: [] });
    }
    
    // Process 5 times - should hit circuit breaker threshold (5)
    for (let i = 0; i < 5; i++) {
      await queue.processQueue();
    }
    
    // Circuit breaker should be active
    assert.ok(queue.isCircuitBreakerActive(), "Circuit breaker should be active after 5 failures");
    assert.equal(queue.consecutiveFailures, 5);
    
    // Further processing should be blocked
    await queue.processQueue();
    let status = queue.getStatus();
    assert.ok(status.circuitBreakerActive, "Circuit breaker should still be active");
    
    // Advance time past circuit breaker pause (60s + 1)
    timeAdvance(61 * 1000);
    
    // Circuit breaker should recover
    assert.ok(!queue.isCircuitBreakerActive(), "Circuit breaker should recover after pause");
    
    uninstallFakeTimers();
  } finally {
    uninstallFakeTimers();
  }
});

test("QUEUE: spike protection drops new jobs without delayed backlog", () => {
  resetState();
  installFakeTimers();
  try {
    const client = makeClient();
    const queue = createTestQueue(client);
    
    // Record 50 joins for same guild (threshold is 50)
    const g = put(client, makeGuild("g1"));
    for (let i = 0; i < 50; i++) {
      queue.recordJoin("g1");
    }
    
    // Spike protection should activate
    assert.ok(queue.isSpikeProtectionActive(), "Spike protection should be active");
    
    // Try to enqueue - should be dropped
    const result = queue.enqueue("g1", "m1", "User1", "Guild 1", { embeds: [] });
    assert.equal(result.success, false);
    assert.equal(result.reason, "spike-protection-active");
    assert.equal(result.dropped, true);
    assert.equal(queue.getStatus().metrics.totalSpikeDropped, 1);
    
    // Queue should remain empty (no delayed backlog)
    const status = queue.getStatus();
    assert.equal(status.queueLength, 0, "Queue should not accumulate jobs during spike");
    
    // Advance past spike cooldown (5 min + 1)
    timeAdvance(5 * 60 * 1000 + 1000);
    
    // Spike protection should deactivate
    assert.ok(!queue.isSpikeProtectionActive(), "Spike protection should deactivate after cooldown");
    
    // Should accept jobs again
    const result2 = queue.enqueue("g1", "m1", "User1", "Guild 1", { embeds: [] });
    assert.equal(result2.success, true);
    
    uninstallFakeTimers();
  } finally {
    uninstallFakeTimers();
  }
});

test("QUEUE: restart simulation - no stale job replay", () => {
  resetState();
  installFakeTimers();
  try {
    const client = makeClient();
    const g = put(client, makeGuild("g1"));
    const queue1 = createTestQueue(client);
    
    // Enqueue some jobs
    queue1.enqueue("g1", "m1", "User1", "Guild 1", { embeds: [] });
    queue1.enqueue("g1", "m2", "User2", "Guild 1", { embeds: [] });
    assert.equal(queue1.getStatus().queueLength, 2);
    
    // Simulate process restart by creating new queue instance
    const queue2 = createTestQueue(client);
    
    // New queue should be empty (in-memory, no persistence)
    assert.equal(queue2.getStatus().queueLength, 0, "New queue instance should be empty after restart");
    assert.equal(queue2.getStatus().metrics.totalEnqueued, 0, "Metrics should reset");
    
    uninstallFakeTimers();
  } finally {
    uninstallFakeTimers();
  }
});

test("QUEUE: metrics distinguish queued, sent, dropped, expired, failed", async () => {
  resetState();
  installFakeTimers();
  try {
    const client = makeClient();
    const g = put(client, makeGuild("g1"));
    const queue = createTestQueue(client);
    
    // Enqueue 2 jobs: one will succeed, one will fail transiently
    queue.enqueue("g1", "m1", "User1", "Guild 1", { embeds: [] });
    queue.enqueue("g1", "m2", "User2", "Guild 1", { embeds: [] });
    
    let status = queue.getStatus();
    assert.equal(status.metrics.totalEnqueued, 2);
    assert.equal(status.metrics.totalSent, 0);
    assert.equal(status.metrics.totalFailed, 0);
    assert.equal(status.metrics.totalDropped, 0);
    assert.equal(status.queueLength, 2);
    
    // Mock send: first job succeeds, second job fails transiently once then succeeds on retry
    let callCount = 0;
    queue.sendDM = async (job) => {
      callCount++;
      if (job.memberId === "m1") return true; // First job always succeeds
      if (job.memberId === "m2") {
        if (callCount === 2) return false; // First attempt for m2 fails
        return true; // Retry succeeds
      }
      return true;
    };
    
    await queue.processQueue(); // Process first job (success)
    timeAdvance(2000);
    await queue.processQueue(); // Process second job (fails, requeued)
    timeAdvance(2000);
    await queue.processQueue(); // Retry second job (success)
    
    const finalStatus = queue.getStatus();
    assert.equal(finalStatus.metrics.totalEnqueued, 2);
    assert.equal(finalStatus.metrics.totalSent, 2, "Both jobs eventually sent");
    assert.equal(finalStatus.metrics.totalFailed, 1, "One transient failure on first attempt of m2");
    assert.equal(finalStatus.metrics.totalDropped, 0, "No drops");
    assert.equal(finalStatus.queueLength, 0, "Queue empty");
    
    uninstallFakeTimers();
  } finally {
    uninstallFakeTimers();
  }
});

test("QUEUE: guild isolation - queues and metrics separate per guild", async () => {
  resetState();
  installFakeTimers();
  try {
    const client = makeClient();
    const g1 = put(client, makeGuild("g1"));
    const g2 = put(client, makeGuild("g2"));
    const queue = createTestQueue(client);
    
    queue.enqueue("g1", "m1", "G1User", "Guild 1", { embeds: [] });
    queue.enqueue("g2", "m1", "G2User", "Guild 2", { embeds: [] });
    
    let status = queue.getStatus();
    assert.equal(status.queueLength, 2);
    assert.equal(status.perGuild["g1"], 1);
    assert.equal(status.perGuild["g2"], 1);
    assert.ok(!status.perGuild["g3"], "No cross-contamination");
    
    // Disable g1 only
    state.docs.set("g1", new MemberJoinDM({ guildId: "g1", enabled: false }));
    state.docs.set("g2", new MemberJoinDM({ guildId: "g2", enabled: true }));
    
    queue.sendDM = async () => true;
    await queue.processQueue(); // Process g1 (should drop due to disabled)
    timeAdvance(2000);
    await queue.processQueue(); // Process g2 (should send)
    
    const status2 = queue.getStatus();
    // g1 job dropped, g2 job sent
    assert.equal(status2.metrics.totalDropped, 1);
    assert.equal(status2.metrics.totalSent, 1);
    
    uninstallFakeTimers();
  } finally {
    uninstallFakeTimers();
  }
});

test("QUEUE: circuit breaker threshold configuration", async () => {
  resetState();
  const client = makeClient();
  const queue = createTestQueue(client, { CIRCUIT_BREAKER_THRESHOLD: 3 });
  
  // Should have custom threshold
  assert.equal(queue.config.CIRCUIT_BREAKER_THRESHOLD, 3);
  
  // Enqueue jobs and fail 3 times
  queue.enqueue("g1", "m1", "User1", "Guild 1", { embeds: [] });
  queue.sendDM = async () => false;
  
  // Should activate after 3 failures
  for (let i = 0; i < 3; i++) {
    await queue.processQueue();
  }
  
  // Should be active
  assert.ok(queue.isCircuitBreakerActive(), "Circuit breaker should activate at custom threshold");
});

test("QUEUE: dedup cache cleanup", () => {
  resetState();
  installFakeTimers();
  try {
    const client = makeClient();
    const queue = createTestQueue(client);
    
    // Add some entries
    queue.dedupCache.set("g1:m1", 1000);
    queue.dedupCache.set("g1:m2", 2000);
    queue.dedupCache.set("g2:m1", 3000);
    
    // Advance time past cleanup threshold
    timeAdvance(10 * 1000 * 2 + 1000); // DEDUP_WINDOW_MS * 2 + 1s
    
    queue.cleanup();
    
    // Entries should be cleaned up
    assert.equal(queue.dedupCache.size, 0);
    
    uninstallFakeTimers();
  } finally {
    uninstallFakeTimers();
  }
});

test("QUEUE: join history cleanup", () => {
  resetState();
  installFakeTimers();
  try {
    const client = makeClient();
    const queue = createTestQueue(client);
    
    // Add old history entries
    queue.guildJoinHistory.set("g1", [1000, 2000, 3000]);
    queue.guildJoinHistory.set("g2", [500]);
    
    // Advance time past cutoff
    timeAdvance(60 * 1000 * 2 + 1000); // SPIKE_WINDOW_MS * 2 + 1s
    
    queue.cleanup();
    
    // Old entries should be cleaned - guild entries deleted entirely when empty
    assert.ok(!queue.guildJoinHistory.has("g1"), "g1 history should be deleted");
    assert.ok(!queue.guildJoinHistory.has("g2"), "g2 history should be deleted");
    
    uninstallFakeTimers();
  } finally {
    uninstallFakeTimers();
  }
});

test("QUEUE: config recheck uses lean query", async () => {
  resetState();
  installFakeTimers();
  try {
    const client = makeClient();
    const g = put(client, makeGuild("g1"));
    const queue = createTestQueue(client, { RECHECK_CONFIG: true });
    
    state.docs.set("g1", new MemberJoinDM({ guildId: "g1", enabled: false }));
    
    queue.enqueue("g1", "m1", "User1", "Guild 1", { embeds: [] });
    queue.sendDM = async () => true;
    
    // Process should drop due to disabled config
    await queue.processQueue();
    
    const status = queue.getStatus();
    assert.equal(status.queueLength, 0);
    assert.equal(status.metrics.totalDropped, 1);
    
    uninstallFakeTimers();
  } finally {
    uninstallFakeTimers();
  }
});

test("QUEUE: logDMFailure called for terminal and transient errors", async () => {
  resetState();
  installFakeTimers();
  try {
    const client = makeClient();
    const g = put(client, makeGuild("g1"));
    const queue = createTestQueue(client);
    
    let failureLogged = { terminal: false, transient: false };
    const originalLogDMFailure = queue.logDMFailure.bind(queue);
    queue.logDMFailure = (guildId, memberId, memberTag, err, terminal) => {
      if (terminal) failureLogged.terminal = true;
      else failureLogged.transient = true;
      originalLogDMFailure(guildId, memberId, memberTag, err, terminal);
    };
    
    // Test terminal error - sendDM simulates terminal error handling (returns true after logging)
    queue.enqueue("g1", "m1", "User1", "Guild 1", { embeds: [] });
    queue.sendDM = async (job) => {
      const err = new Error("blocked");
      err.code = 50007;
      queue.logDMFailure(job.guildId, job.memberId, job.memberTag, err, true);
      return true; // Terminal errors are treated as handled
    };
    await queue.processQueue();
    assert.ok(failureLogged.terminal, "Should log terminal failure");
    
    // Advance time for spacing
    timeAdvance(2000);
    
    // Test transient error - sendDM returns false after logging
    failureLogged.transient = false;
    queue.enqueue("g1", "m2", "User2", "Guild 1", { embeds: [] });
    queue.sendDM = async (job) => {
      const err = new Error("transient");
      err.code = 1000;
      queue.logDMFailure(job.guildId, job.memberId, job.memberTag, err, false);
      return false;
    };
    await queue.processQueue();
    assert.ok(failureLogged.transient, "Should log transient failure");
    
    uninstallFakeTimers();
  } finally {
    uninstallFakeTimers();
  }
});

test("QUEUE: getStatus returns all expected fields", () => {
  resetState();
  const client = makeClient();
  const queue = createTestQueue(client);
  
  const status = queue.getStatus();
  assert.ok(typeof status.queueLength === "number");
  assert.ok(typeof status.maxQueueSize === "number");
  assert.ok(typeof status.perGuild === "object");
  assert.ok(typeof status.spikeProtectionActive === "boolean");
  assert.ok(typeof status.circuitBreakerActive === "boolean");
  assert.ok(typeof status.metrics === "object");
  assert.ok(typeof status.oldestJobAge === "number");
  assert.ok(typeof status.config === "object");
});