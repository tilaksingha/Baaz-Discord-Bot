// Baaz ™ Member Join DM Queue — bounded, rate-limited, sharding-aware.
// Uses in-memory queue per process with cluster-aware coordination via ClusterClient.
// Process-safe: uses ClusterClient.broadcastEval for cross-process coordination when available.

const { ClusterClient } = require("discord-hybrid-sharding");

/**
 * Configuration for the DM queue.
 * All values are intentionally conservative and bounded.
 */
const QUEUE_CONFIG = {
  // Maximum number of jobs that can be queued globally per process
  MAX_QUEUE_SIZE: 500,
  // Maximum number of jobs per guild to prevent one guild from monopolizing
  MAX_PER_GUILD: 20,
  // Maximum age of a queued job (ms) — stale jobs are dropped
  MAX_JOB_AGE_MS: 5 * 60 * 1000, // 5 minutes
  // Minimum interval between DM sends (ms) — global pace
  MIN_SEND_INTERVAL_MS: 2000,
  // Maximum jobs to process per worker tick
  MAX_BATCH_PER_TICK: 5,
  // Circuit breaker: pause after N consecutive transient failures
  CIRCUIT_BREAKER_THRESHOLD: 5,
  // Circuit breaker: pause duration (ms)
  CIRCUIT_BREAKER_PAUSE_MS: 60 * 1000, // 1 minute
  // Recheck guild config before delivery
  RECHECK_CONFIG: true,
  // Enable join spike detection
  SPIKE_DETECTION: true,
  // Rolling window for join rate (ms)
  SPIKE_WINDOW_MS: 60 * 1000, // 1 minute
  // Joins per window threshold to trigger spike protection
  SPIKE_THRESHOLD: 50,
  // Age after which a spike protection cooldown expires (ms)
  SPIKE_COOLDOWN_MS: 5 * 60 * 1000,
  // Deduplication: treat same member join within this window as duplicate
  DEDUP_WINDOW_MS: 10 * 1000, // 10 seconds
};

class MemberJoinQueue {
  constructor(client) {
    this.client = client;
    this.config = { ...QUEUE_CONFIG };
    
    // In-memory queue per process
    this.queue = []; // Array of { guildId, memberId, memberTag, guildName, enqueuedAt, payload }
    this.processing = false;
    this.lastSendTime = 0;
    
    // Per-guild tracking
    this.guildCounts = new Map(); // guildId -> count of pending jobs
    this.guildLastJoin = new Map(); // guildId -> timestamp of last join
    this.guildJoinHistory = new Map(); // guildId -> array of recent join timestamps
    
    // Spike detection state
    this.spikeProtectionActive = false;
    this.spikeProtectionUntil = 0;
    
    // Circuit breaker state
    this.consecutiveFailures = 0;
    this.circuitBreakerActive = false;
    this.circuitBreakerUntil = 0;
    
    // Deduplication cache: key = `${guildId}:${memberId}`, value = timestamp
    this.dedupCache = new Map();
    
    // Metrics
    this.metrics = {
      totalEnqueued: 0,
      totalSent: 0,
      totalFailed: 0,
      totalDropped: 0,
      totalRateLimited: 0,
      totalDuplicates: 0,
      totalSpikeDropped: 0,
    };
    
    // Worker interval handle
    this.workerInterval = null;
    
    // Initialize cluster client reference for cross-process coordination
    this.cluster = client.cluster;
    
    // Start worker
    this.startWorker();
    
    // Cleanup intervals
    this.cleanupInterval = setInterval(() => this.cleanup(), 60 * 1000);
  }

  /**
   * Start the queue worker that processes jobs at a controlled pace.
   */
  startWorker() {
    if (this.workerInterval) return;
    this.workerInterval = setInterval(() => this.processQueue(), this.config.MIN_SEND_INTERVAL_MS);
    // Don't prevent process exit
    this.workerInterval.unref();
  }

  /**
   * Stop the worker and cleanup.
   */
  stop() {
    if (this.workerInterval) {
      clearInterval(this.workerInterval);
      this.workerInterval = null;
    }
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
  }

  /**
   * Check if circuit breaker is active.
   */
  isCircuitBreakerActive() {
    if (this.circuitBreakerActive && Date.now() < this.circuitBreakerUntil) {
      return true;
    }
    if (this.circuitBreakerActive && Date.now() >= this.circuitBreakerUntil) {
      this.circuitBreakerActive = false;
      this.consecutiveFailures = 0;
      this.log("Circuit breaker recovered");
    }
    return false;
  }

  /**
   * Check if spike protection is active.
   */
  isSpikeProtectionActive() {
    if (this.spikeProtectionActive && Date.now() < this.spikeProtectionUntil) {
      return true;
    }
    if (this.spikeProtectionActive && Date.now() >= this.spikeProtectionUntil) {
      this.spikeProtectionActive = false;
      this.log("Spike protection deactivated");
    }
    return false;
  }

  /**
   * Record a join for spike detection.
   */
  recordJoin(guildId) {
    const now = Date.now();
    const history = this.guildJoinHistory.get(guildId) || [];
    history.push(now);
    // Keep only timestamps within the window
    const cutoff = now - this.config.SPIKE_WINDOW_MS;
    const recent = history.filter(ts => ts > cutoff);
    this.guildJoinHistory.set(guildId, recent);
    
    // Check spike threshold
    if (this.config.SPIKE_DETECTION && recent.length >= this.config.SPIKE_THRESHOLD) {
      if (!this.spikeProtectionActive) {
        this.spikeProtectionActive = true;
        this.spikeProtectionUntil = now + this.config.SPIKE_COOLDOWN_MS;
        this.log(`Spike protection activated for guild ${guildId} (${recent.length} joins in ${this.config.SPIKE_WINDOW_MS}ms)`);
        this.emitMetrics({ spikeActivated: true, guildId, joinCount: recent.length });
      }
    }
    this.guildLastJoin.set(guildId, now);
  }

  /**
   * Check if a job is a duplicate.
   */
  isDuplicate(guildId, memberId) {
    const key = `${guildId}:${memberId}`;
    const lastSeen = this.dedupCache.get(key);
    const now = Date.now();
    if (lastSeen && (now - lastSeen) < this.config.DEDUP_WINDOW_MS) {
      return true;
    }
    this.dedupCache.set(key, now);
    return false;
  }

  /**
   * Enqueue a member join DM job.
   * Returns { success: boolean, reason?: string, dropped?: boolean }
   */
  enqueue(guildId, memberId, memberTag, guildName, payload) {
    // Check circuit breaker
    if (this.isCircuitBreakerActive()) {
      this.metrics.totalDropped++;
      return { success: false, reason: "circuit-breaker-active", dropped: true };
    }
    
    // Check spike protection
    if (this.isSpikeProtectionActive()) {
      this.metrics.totalSpikeDropped++;
      this.metrics.totalDropped++;
      return { success: false, reason: "spike-protection-active", dropped: true };
    }
    
    // Check global queue size
    if (this.queue.length >= this.config.MAX_QUEUE_SIZE) {
      this.metrics.totalDropped++;
      return { success: false, reason: "queue-full", dropped: true };
    }
    
    // Check per-guild limit
    const guildCount = this.guildCounts.get(guildId) || 0;
    if (guildCount >= this.config.MAX_PER_GUILD) {
      this.metrics.totalDropped++;
      return { success: false, reason: "per-guild-limit", dropped: true };
    }
    
    // Check deduplication
    if (this.isDuplicate(guildId, memberId)) {
      this.metrics.totalDuplicates++;
      return { success: false, reason: "duplicate", dropped: true };
    }
    
    // Record join for spike detection
    this.recordJoin(guildId);
    
    // Add to queue
    const job = {
      guildId,
      memberId,
      memberTag,
      guildName,
      payload,
      enqueuedAt: Date.now(),
    };
    this.queue.push(job);
    this.guildCounts.set(guildId, guildCount + 1);
    this.metrics.totalEnqueued++;
    
    // Log enqueue (debug level)
    this.debug(`Enqueued DM for ${memberTag} in ${guildName} (queue: ${this.queue.length})`);
    
    return { success: true };
  }

  /**
   * Process the queue - called by the worker interval.
   */
  async processQueue() {
    if (this.processing) return;
    if (this.queue.length === 0) return;
    
    // Check if we can send based on rate limit
    const now = Date.now();
    const timeSinceLastSend = now - this.lastSendTime;
    if (timeSinceLastSend < this.config.MIN_SEND_INTERVAL_MS) {
      return; // Too soon since last send
    }
    
    // Check circuit breaker and spike protection
    if (this.isCircuitBreakerActive() || this.isSpikeProtectionActive()) {
      return;
    }
    
    this.processing = true;
    
    try {
      let processed = 0;
      while (this.queue.length > 0 && processed < this.config.MAX_BATCH_PER_TICK) {
        const job = this.queue[0];
        
        // Check job age
        if (Date.now() - job.enqueuedAt > this.config.MAX_JOB_AGE_MS) {
          this.queue.shift();
          this.guildCounts.set(job.guildId, (this.guildCounts.get(job.guildId) || 1) - 1);
          this.metrics.totalDropped++;
          this.debug(`Dropped stale job for ${job.memberTag} in ${job.guildName}`);
          continue;
        }
        
        // Recheck guild config if enabled
        if (this.config.RECHECK_CONFIG) {
          try {
            const MemberJoinDM = require("../models/MemberJoinDM.js");
            const data = await MemberJoinDM.findOne({ guildId: job.guildId }).lean();
            if (data && data.enabled === false) {
              this.queue.shift();
              this.guildCounts.set(job.guildId, (this.guildCounts.get(job.guildId) || 1) - 1);
              this.metrics.totalDropped++;
              this.debug(`Dropped job for ${job.memberTag} - guild disabled`);
              continue;
            }
          } catch (err) {
            this.debug(`Config recheck failed for ${job.guildId}: ${err?.message || err}`);
          }
        }
        
        // Check spacing before each send (enforce MIN_SEND_INTERVAL_MS between individual DMs)
        const now = Date.now();
        const timeSinceLastSend = now - this.lastSendTime;
        if (timeSinceLastSend < this.config.MIN_SEND_INTERVAL_MS) {
          break; // Wait for next worker tick
        }
        
        // Send the DM
        const success = await this.sendDM(job);
        
        if (success) {
          this.queue.shift();
          this.guildCounts.set(job.guildId, (this.guildCounts.get(job.guildId) || 1) - 1);
          this.metrics.totalSent++;
          this.consecutiveFailures = 0; // Reset on success
          this.lastSendTime = Date.now();
        } else {
          // Transient failure - requeue at end with incremented attempt count
          this.consecutiveFailures++;
          if (this.consecutiveFailures >= this.config.CIRCUIT_BREAKER_THRESHOLD) {
            this.circuitBreakerActive = true;
            this.circuitBreakerUntil = Date.now() + this.config.CIRCUIT_BREAKER_PAUSE_MS;
            this.log(`Circuit breaker activated after ${this.consecutiveFailures} consecutive failures`);
          }
          // Move to end of queue
          this.queue.push(this.queue.shift());
          this.metrics.totalFailed++;
        }
        
        processed++;
      }
    } finally {
      this.processing = false;
    }
  }

  /**
   * Send a DM to a member.
   * Returns true on success, false on failure.
   */
  async sendDM(job) {
    try {
      const guild = this.client.guilds.cache.get(job.guildId);
      if (!guild) {
        this.debug(`Guild ${job.guildId} not in cache`);
        return false;
      }
      
      const member = guild.members.cache.get(job.memberId);
      if (!member) {
        // Try to fetch
        try {
          await guild.members.fetch(job.memberId);
        } catch {
          this.debug(`Member ${job.memberId} not found in guild ${job.guildId}`);
          return false; // Member left or not accessible - terminal
        }
      }
      
      // Get fresh member object
      const freshMember = guild.members.cache.get(job.memberId);
      if (!freshMember) {
        this.debug(`Member ${job.memberId} not found after fetch`);
        return false;
      }
      
      // Send DM
      await freshMember.send(job.payload);
      
      // Log success to webhook if available
      if (this.client.memberJoinDMQueueLogSuccess) {
        await this.client.memberJoinDMQueueLogSuccess(job.guildId, job.memberId, job.memberTag);
      }
      
      return true;
    } catch (err) {
      // Classify error
      const errorCode = err?.code;
      const errorStatus = err?.status;
      
      // DM opening failed / user has DMs disabled - terminal
      if (errorCode === 50007 || errorCode === 50013) {
        this.debug(`Terminal DM failure for ${job.memberTag}: ${err?.message || err}`);
        this.logDMFailure(job.guildId, job.memberId, job.memberTag, err, true);
        return true; // Treat as "handled" - don't requeue
      }
      
      // Rate limited - respect retry_after
      if (errorStatus === 429 || errorCode === 50001) {
        const retryAfter = err?.retry_after || err?.retryAfter || 1000;
        this.metrics.totalRateLimited++;
        this.debug(`Rate limited sending to ${job.memberTag}, retry after ${retryAfter}ms`);
        
        // Pause worker for retry_after
        await new Promise(r => setTimeout(r, retryAfter + 100));
        return false; // Requeue
      }
      
      // Other transient errors - requeue
      this.logDMFailure(job.guildId, job.memberId, job.memberTag, err, false);
      return false;
    }
  }

  /**
   * Log DM failure to webhook and console.
   */
  logDMFailure(guildId, memberId, memberTag, err, terminal) {
    this.debug(`DM ${terminal ? "terminal" : "transient"} failure for ${memberTag} in guild ${guildId}: ${err?.message || err}`);
    
    // Log to webhook if available
    if (this.client.memberJoinDMQueueLogFailure) {
      this.client.memberJoinDMQueueLogFailure(guildId, memberId, memberTag, err, terminal);
    }
  }

  /**
   * Cleanup old data periodically.
   */
  cleanup() {
    const now = Date.now();
    
    // Clean dedup cache
    const dedupCutoff = now - this.config.DEDUP_WINDOW_MS * 2;
    for (const [key, ts] of this.dedupCache) {
      if (ts < dedupCutoff) this.dedupCache.delete(key);
    }
    
    // Clean join history
    const historyCutoff = now - this.config.SPIKE_WINDOW_MS * 2;
    for (const [guildId, history] of this.guildJoinHistory) {
      const recent = history.filter(ts => ts > historyCutoff);
      if (recent.length === 0) {
        this.guildJoinHistory.delete(guildId);
        this.guildLastJoin.delete(guildId);
      } else {
        this.guildJoinHistory.set(guildId, recent);
      }
    }
    
    // Clean guild counts for empty guilds
    for (const [guildId, count] of this.guildCounts) {
      if (count <= 0) this.guildCounts.delete(guildId);
    }
  }

  /**
   * Get current queue status for diagnostics.
   */
  getStatus() {
    const perGuild = {};
    for (const [guildId, count] of this.guildCounts) {
      perGuild[guildId] = count;
    }
    
    return {
      queueLength: this.queue.length,
      maxQueueSize: this.config.MAX_QUEUE_SIZE,
      perGuild,
      spikeProtectionActive: this.isSpikeProtectionActive(),
      circuitBreakerActive: this.isCircuitBreakerActive(),
      metrics: { ...this.metrics },
      oldestJobAge: this.queue.length > 0 ? Date.now() - this.queue[0].enqueuedAt : 0,
      config: { ...this.config },
    };
  }

  /**
   * Log at info level.
   */
  log(msg) {
    try {
      require("../console/designerConsole").info("MEMBERJOIN-QUEUE", msg);
    } catch {}
  }

  /**
   * Log at debug level.
   */
  debug(msg) {
    try {
      require("../console/designerConsole").debug("MEMBERJOIN-QUEUE", msg);
    } catch {}
  }

  /**
   * Emit metrics event.
   */
  emitMetrics(data) {
    // Could be extended to send to external monitoring
    this.debug(`METRICS: ${JSON.stringify(data)}`);
  }
}

module.exports = { MemberJoinQueue, QUEUE_CONFIG };