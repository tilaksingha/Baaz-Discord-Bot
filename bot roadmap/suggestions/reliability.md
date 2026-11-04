# Suggestion — Reliability

## 1. Webhook-Only Log Channel Health Checks

**Name:** Webhook-Only Log Channel Health Checks  
**Problem or opportunity:** 12 webhook-only log URLs (startup, shard, error, cmd, etc.) have no auto-created channels or DB config; if a webhook URL is invalid or deleted, failures are silent.  
**Proposed behavior:** Add periodic health checks or startup validation for webhook URLs, with console warnings for unreachable webhooks.  
**Why it benefits BAAZ:** Visibility into logging failures, prevents silent loss of error/startup/shard logs.  
**Reference source:** None (internal BAAZ need).  
**Relevant files/architecture:** `src/config/config.js` (webhook URLs), `src/handlers/shardLogger.js`, `src/handlers/command.js` (startup webhook).  
**Dependencies:** None.  
**Compatibility risks:** Low — additive validation.  
**Priority:** Medium  
**Estimated complexity:** Low  
**Status:** Proposed

---

## 2. Logging Dead Letter Queue

**Name:** Logging Dead Letter Queue  
**Problem or opportunity:** When webhook delivery fails repeatedly (deleted webhook, missing permissions), logs are silently dropped with no retry or persistence.  
**Proposed behavior:** Add a small in-memory or file-based queue for failed log deliveries with retry logic.  
**Why it benefits BAAZ:** Prevents silent log loss during transient webhook failures.  
**Reference source:** None (internal BAAZ need).  
**Relevant files/architecture:** `src/utils/loggingEngine.js` (sendLog).  
**Dependencies:** None.  
**Compatibility risks:** Low — additive.  
**Priority:** Low  
**Estimated complexity:** Medium  
**Status:** Proposed

---

## 3. Verification Channel Message Purge Rate Limiting

**Name:** Verification Channel Purge Safety  
**Problem or opportunity:** `src/events/verification.js` deletes all non-staff messages in the verification channel with only a 10-minute per-user DM warning cooldown; high-traffic verification channels could generate many deletions.  
**Proposed behavior:** Add audit-log-based rate limiting or batch deletion to avoid Discord API rate limits.  
**Why it benefits BAAZ:** Prevents API rate-limit issues, reduces unnecessary deletions.  
**Reference source:** None (internal BAAZ need).  
**Relevant files/architecture:** `src/events/verification.js`.  
**Dependencies:** None.  
**Compatibility risks:** Low — behavioral refinement only.  
**Priority:** Low  
**Estimated complexity:** Low  
**Status:** Proposed
