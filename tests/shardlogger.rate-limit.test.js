// Focused offline tests for BAAZ shard logger rate-limit resilience (Phase 3).
//
// Covers:
//   1. Multiple shard events arriving together are queued and processed sequentially
//   2. HTTP 429 with valid retry_after is respected
//   3. Permanent failures (404, 403, etc.) are not retried
//   4. Transient network failures are handled
//   5. Logger failure doesn't cause recursive logging or unhandled rejection
//   6. Error classification works correctly
//   7. Queue capacity limit drops non-critical events
//   8. Different shard events (ready, disconnect, reconnecting, resume, error) are all queued
//
// Mocks axios and timers. No live requests.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Module = require("node:module");

// Mock axios
let mockAxiosState = {
    responses: [],
    callCount: 0,
};

const mockAxios = {
    post: async (url, data) => {
        mockAxiosState.callCount++;
        const response = mockAxiosState.responses.shift() || { status: 200 };
        if (response.status >= 400) {
            const err = new Error(`Request failed with status code ${response.status}`);
            err.response = response;
            err.isAxiosError = true;
            throw err;
        }
        return { status: 200, data: {} };
    },
};

// Mock console - matches designerConsole interface
const mockCon = {
    debug: function(...args) { },
    ok: function(...args) { },
    warn: function(...args) { },
    error: function(...args) { },
    info: function(...args) { },
    log: function(...args) { },
    phase: function(...args) { },
    section: function(...args) { },
    shortError: function(e) { return String(e?.message || e); },
};

// Track console calls
const conCalls = {
    debug: [],
    ok: [],
    warn: [],
    error: [],
    info: [],
    log: [],
    phase: [],
    section: [],
};

// Wrap mock console to track calls
Object.keys(mockCon).forEach(key => {
    const original = mockCon[key];
    mockCon[key] = function(...args) {
        conCalls[key].push(args.join(" "));
        return original.apply(this, args);
    };
});

// Install mocks BEFORE loading shardLogger
const origLoad = Module._load;
Module._load = function(request) {
    if (request === "axios") return mockAxios;
    if (request.includes("designerConsole")) return mockCon;
    if (request.includes("rejoin247")) return { resume247Guilds: async () => {} };
    return origLoad.apply(this, arguments);
};

const shardLogger = require(path.join(__dirname, "..", "src", "handlers", "shardLogger.js"));

// Restore loader
Module._load = origLoad;

// Mock client
function makeClient(webhookUrl) {
    return {
        config: { shardLogWebhook: webhookUrl },
        on: () => {}, // no-op for test
    };
}

function resetMocks() {
    mockAxiosState = { responses: [], callCount: 0 };
    Object.keys(conCalls).forEach(k => conCalls[k].length = 0);

    // Clear the internal queue
    const testOnly = shardLogger._testOnly;
    testOnly.sendQueue.length = 0;
    testOnly.isProcessing = false;
    testOnly.currentRetryAfter = 0;
}

// Get test-only functions
const {
    enqueueShardEmbed,
    sendShardEmbed,
    sendQueue,
    isProcessing,
    currentRetryAfter,
    classifyError,
    extractRetryAfter,
    MAX_QUEUE_SIZE,
} = shardLogger._testOnly;

// ---------------- Tests ----------------

test("shardLogger: multiple shard events are queued and sent sequentially", async () => {
    resetMocks();
    mockAxiosState.responses = [{ status: 200 }, { status: 200 }, { status: 200 }];

    const client = makeClient("https://discord.com/api/webhooks/test");

    // Fire multiple events via enqueueShardEmbed directly
    await Promise.all([
        enqueueShardEmbed(client, "Test 1", "Desc", 0x57f287),
        enqueueShardEmbed(client, "Test 2", "Desc", 0x57f287),
        enqueueShardEmbed(client, "Test 3", "Desc", 0xed4245),
    ]);

    // Wait for queue to process
    await new Promise(r => setTimeout(r, 100));

    assert.equal(mockAxiosState.callCount, 3);
});

test("shardLogger: HTTP 429 with retry_after pauses queue", async () => {
    resetMocks();
    // First call: 429 with retry_after = 500ms, second call: success
    mockAxiosState.responses = [
        { status: 429, data: { retry_after: 0.5 } }, // 0.5 seconds = 500ms
        { status: 200 },
    ];

    const client = makeClient("https://discord.com/api/webhooks/test");

    const p = enqueueShardEmbed(client, "Test", "Desc", 0x00ff00);
    await new Promise(r => setTimeout(r, 200)); // allow first attempt
    assert.equal(mockAxiosState.callCount, 1);
    assert.equal(mockAxiosState.responses.length, 1); // one response left (the 200)

    // Wait for retry_after + buffer
    await new Promise(r => setTimeout(r, 700));
    await p;

    assert.equal(mockAxiosState.callCount, 2);
});

test("shardLogger: permanent error 404 drops item without retry", async () => {
    resetMocks();
    mockAxiosState.responses = [
        { status: 404, data: { message: "Not Found" } },
    ];

    const client = makeClient("https://discord.com/api/webhooks/test");

    try {
        await enqueueShardEmbed(client, "Test", "Desc", 0x00ff00);
    } catch (e) {
        // Expected to throw
    }

    await new Promise(r => setTimeout(r, 100));

    assert.equal(mockAxiosState.callCount, 1, "Only one attempt should be made for 404");
    assert.ok(conCalls.error.some(e => e.includes("webhook-not-found")), "Error should be classified as webhook-not-found");
});

test("shardLogger: permanent error 403 drops item without retry", async () => {
    resetMocks();
    mockAxiosState.responses = [{ status: 403, data: { message: "Forbidden" } }];

    const client = makeClient("https://discord.com/api/webhooks/test");

    try {
        await enqueueShardEmbed(client, "Test", "Desc", 0x00ff00);
    } catch (e) {
        // Expected
    }

    await new Promise(r => setTimeout(r, 100));

    assert.equal(mockAxiosState.callCount, 1);
    assert.ok(conCalls.error.some(e => e.includes("forbidden")), "Error should be classified as forbidden");
});

test("shardLogger: network error is classified as network", async () => {
    resetMocks();
    mockAxiosState.responses = [];

    // Simulate network error (ENOTFOUND)
    const originalPost = mockAxios.post;
    mockAxios.post = async () => {
        const err = new Error("ENOTFOUND");
        err.code = "ENOTFOUND";
        err.isAxiosError = true;
        throw err;
    };

    const client = makeClient("https://discord.com/api/webhooks/test");

    try {
        await enqueueShardEmbed(client, "Test", "Desc", 0x00ff00);
    } catch (e) {
        // Expected
    }

    await new Promise(r => setTimeout(r, 100));

    assert.ok(conCalls.error.some(e => e.includes("network")), "Error should be classified as network");

    mockAxios.post = originalPost;
});

test("shardLogger: error classification works correctly", () => {
    // 429
    const err429 = { response: { status: 429 } };
    assert.equal(classifyError(err429), "rate-limited");

    // 404
    const err404 = { response: { status: 404 } };
    assert.equal(classifyError(err404), "webhook-not-found");

    // 403
    const err403 = { response: { status: 403 } };
    assert.equal(classifyError(err403), "forbidden");

    // 401
    const err401 = { response: { status: 401 } };
    assert.equal(classifyError(err401), "unauthorized");

    // Network
    const errNet = { code: "ENOTFOUND", isAxiosError: true };
    assert.equal(classifyError(errNet), "network");

    const errConn = { code: "ECONNREFUSED", isAxiosError: true };
    assert.equal(classifyError(errConn), "network");

    // Timeout
    const errTimeout = { code: "ECONNABORTED", isAxiosError: true };
    assert.equal(classifyError(errTimeout), "timeout");

    // Unknown axios error
    const errUnknown = { isAxiosError: true, response: { status: 500 } };
    assert.equal(classifyError(errUnknown), "http-500");

    // Non-axios error
    const errPlain = new Error("plain");
    assert.equal(classifyError(errPlain), "unknown");
});

test("shardLogger: retry_after extraction handles seconds and milliseconds", () => {
    // Seconds (value <= 10000 treated as seconds -> * 1000)
    const errSec = { response: { data: { retry_after: 2 } } };
    assert.equal(extractRetryAfter(errSec), 2000);

    // Value > 10000 treated as milliseconds -> used as-is
    const errMs = { response: { data: { retry_after: 50000 } } };
    assert.equal(extractRetryAfter(errMs), 50000);

    // retryAfter camelCase (seconds)
    const errCamel = { response: { data: { retryAfter: 3 } } };
    assert.equal(extractRetryAfter(errCamel), 3000);

    // Missing
    assert.equal(extractRetryAfter({ response: { data: {} } }), null);
    assert.equal(extractRetryAfter({}), null);
    assert.equal(extractRetryAfter(null), null);
});

test("shardLogger: queue capacity limit drops non-ready events first", async () => {
    resetMocks();
    const client = makeClient("https://discord.com/api/webhooks/test");

    // Fill queue with MAX_QUEUE_SIZE non-ready events
    for (let i = 0; i < MAX_QUEUE_SIZE; i++) {
        sendQueue.push({
            title: `Disconnect ${i}`,
            description: "desc",
            color: 0xff0000,
            resolve: () => {},
            reject: () => {},
        });
    }

    // Queue is now full with non-ready events
    // Add one more non-ready event - should drop oldest immediately
    const p = enqueueShardEmbed(client, "Disconnect New", "desc", 0xff0000);

    // Check queue immediately - before async processing completes
    // (queue processing is synchronous until first await axios.post)
    assert.equal(sendQueue.length, MAX_QUEUE_SIZE, "Queue should be at max capacity after adding");

    // Wait for processing to complete
    await p;
    await new Promise(r => setTimeout(r, 50));

    // After processing, queue should have space
    assert.ok(sendQueue.length < MAX_QUEUE_SIZE);

    // Test with mixed: non-ready + ready events
    resetMocks();
    for (let i = 0; i < MAX_QUEUE_SIZE - 1; i++) {
        sendQueue.push({
            title: `Disconnect ${i}`,
            description: "desc",
            color: 0xff0000,
            resolve: () => {},
            reject: () => {},
        });
    }
    sendQueue.push({
        title: `Ready 1`,
        description: "desc",
        color: 0x00ff00,
        resolve: () => {},
        reject: () => {},
    });

    // Add Ready 2 - should drop a Disconnect (not a Ready)
    const p2 = enqueueShardEmbed(client, "Ready 2", "desc", 0x00ff00);

    // Check immediately before processing - Ready 1 and Ready 2 should both be in queue
    const hasReady1 = sendQueue.some(e => e.title === "Ready 1");
    const hasReady2 = sendQueue.some(e => e.title === "Ready 2");
    assert.ok(hasReady1 && hasReady2, "Ready events should be preserved");

    await p2;
    await new Promise(r => setTimeout(r, 50));
});

test("shardLogger: all event types can be enqueued", async () => {
    resetMocks();
    mockAxiosState.responses = [
        { status: 200 }, { status: 200 }, { status: 200 },
        { status: 200 }, { status: 200 },
    ];

    const client = makeClient("https://discord.com/api/webhooks/test");

    // Enqueue all event types directly
    await Promise.all([
        enqueueShardEmbed(client, "[Shard 1] Shard Ready", "desc", 0x57f287),
        enqueueShardEmbed(client, "[Shard 2] Shard Disconnected", "desc", 0xed4245),
        enqueueShardEmbed(client, "[Shard 3] Shard Reconnecting", "desc", 0xfee75c),
        enqueueShardEmbed(client, "[Shard 4] Shard Resumed", "desc", 0x00babc),
        enqueueShardEmbed(client, "[Shard 5] Shard Error", "desc", 0xed4245),
    ]);

    await new Promise(r => setTimeout(r, 200));

    assert.equal(mockAxiosState.callCount, 5);
});

test("shardLogger: no webhook URL returns resolved promise without queueing", async () => {
    resetMocks();
    const client = makeClient(null); // no webhook

    await enqueueShardEmbed(client, "Test", "Desc", 0x00ff00);
    await enqueueShardEmbed(client, "Test2", "Desc", 0x00ff00);

    assert.equal(mockAxiosState.callCount, 0);
    assert.equal(sendQueue.length, 0);
});

test("shardLogger: permanent error logs and continues processing queue", async () => {
    resetMocks();
    // First call: 500 error, second call: success
    mockAxiosState.responses = [
        { status: 500, data: { message: "Internal Server Error" } },
        { status: 200 },
    ];

    const client = makeClient("https://discord.com/api/webhooks/test");

    // First item: 500 error - should reject but be handled
    await assert.rejects(async () => {
        await enqueueShardEmbed(client, "Test 1", "Desc", 0x00ff00);
    });

    // Second item: should still be processed successfully
    await enqueueShardEmbed(client, "Test 2", "Desc", 0x00ff00);
    await new Promise(r => setTimeout(r, 100));

    // Both calls should have been made
    assert.equal(mockAxiosState.callCount, 2);
    // Error should be classified
    assert.ok(conCalls.error.some(e => e.includes("http-500")), "Error should be classified as http-500");
});

test("shardLogger: sendShardEmbed is an alias for enqueueShardEmbed", async () => {
    resetMocks();
    mockAxiosState.responses = [{ status: 200 }];

    const client = makeClient("https://discord.com/api/webhooks/test");

    await sendShardEmbed(client, "Test", "Desc", 0x00ff00);
    await new Promise(r => setTimeout(r, 50));

    assert.equal(mockAxiosState.callCount, 1);
});