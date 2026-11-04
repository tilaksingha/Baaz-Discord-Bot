# Suggestion — Scalability

## 1. Shard-Aware Logging Rate Limits

**Name:** Shard-Aware Logging Rate Limits  
**Problem or opportunity:** BAAZ uses hybrid sharding (2 clusters × 2 shards = 4 shards). Logging webhooks fire per-guild events; at scale, webhook rate limits could be hit.  
**Proposed behavior:** Add shard-aware rate limiting or batching for webhook log deliveries.  
**Why it benefits BAAZ:** Prevents webhook 429 responses as the bot grows to more guilds.  
**Reference source:** Beat (`discord-hybrid-sharding` with ClusterClient).  
**Relevant files/architecture:** `src/utils/loggingEngine.js` (sendLog, hookClients map), `src/handlers/shardLogger.js`.  
**Dependencies:** None.  
**Compatibility risks:** Low — additive rate limiting.  
**Priority:** Low  
**Estimated complexity:** Medium  
**Status:** Proposed

---

## 2. Connection Pooling for Lavalink Nodes

**Name:** Lavalink Node Connection Pooling  
**Problem or opportunity:** BAAZ configures up to 4 Lavalink nodes with failover; connection distribution across nodes could be optimized.  
**Proposed behavior:** Evaluate Riffy's node selection and load balancing; add least-connections or round-robin node selection.  
**Why it benefits BAAZ:** Better music performance at scale, reduced node overload.  
**Reference source:** Beat (kazagumo + shoukaku dual clients).  
**Relevant files/architecture:** `src/config/config.js` (nodes), `src/structure/client.js` (Riffy manager), `src/utils/lavalink.js`.  
**Dependencies:** Riffy node API.  
**Compatibility risks:** Medium — changes music connection behavior.  
**Priority:** Low  
**Estimated complexity:** High  
**Status:** Proposed
