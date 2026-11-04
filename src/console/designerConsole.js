const figlet = require("figlet");
const chalk = require("chalk");

// boxen retired: the UI is line-art only (rules + aligned rows, no boxes).
// Kept as a null guard so legacy helpers referencing it stay safe.
let boxen = null;

const colors = {
  CYAN: chalk.cyan,
  PURPLE: chalk.magenta,
  PINK: chalk.hex('#D66A6AFF'),
  BLUE: chalk.blue,
  GREEN: chalk.green,
  YELLOW: chalk.keyword('yellow'),
  RED: chalk.red,
  WHITE: chalk.white,
  GRAY: chalk.gray,
  BOLD: chalk.bold,
  DIM: chalk.dim
};

// ---------- BAAZ premium identity: black / white / crimson + neutral gray ----------
// chalk/boxen honor NO_COLOR automatically — no raw ANSI is emitted anywhere here.
const ink = {
  crimson: chalk.hex("#E5484D"),
  crimsonBold: chalk.hex("#E5484D").bold,
  white: chalk.white,
  whiteBold: chalk.white.bold,
  gray: chalk.gray,
  dim: chalk.dim,
  amber: chalk.hex("#C9A227"), // warnings only — single restrained use
};

// LOG_LEVEL=info suppresses debug lines. Default keeps today's diagnostics.
const LOG_LEVEL = String(process.env.LOG_LEVEL || "debug").toLowerCase();
const DEBUG_ON = !["info", "warn", "error", "silent"].includes(LOG_LEVEL) && process.env.LOG_DEBUG !== "0";

const LEVEL_STYLE = {
  ok:    { sym: "✔", color: () => ink.whiteBold },
  info:  { sym: "➤", color: () => ink.gray },
  warn:  { sym: "⚠", color: () => ink.amber },
  err:   { sym: "✖", color: () => ink.crimsonBold },
  debug: { sym: "…", color: () => ink.dim },
  boot:  { sym: "▲", color: () => ink.crimsonBold },
};

const util = require("util");

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return ink.dim(`[${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}]`);
}

// Format metadata safely: strings truncated, Errors condensed, objects inspected.
// Never throws, never emits [object Object], never leaks long secrets-bearing URLs
// (callers must pass already-redacted values — see redactUrl()).
function fmtMeta(value, maxLen = 300) {
  try {
    if (value === undefined || value === null || value === "") return "";
    if (typeof value === "string") {
      const oneLine = value.replace(/\s+/g, " ").trim();
      return oneLine.length > maxLen ? oneLine.slice(0, maxLen) + "…" : oneLine;
    }
    if (value instanceof Error) return shortError(value, 2);
    const insp = util.inspect(value, { depth: 2, compact: true, breakLength: 100, maxArrayLength: 8 });
    const oneLine = String(insp).replace(/\s+/g, " ").trim();
    return oneLine.length > maxLen ? oneLine.slice(0, maxLen) + "…" : oneLine;
  } catch {
    return "[unprintable]";
  }
}

// Drop query strings / userinfo from URLs before logging (passwords, tokens in links).
function redactUrl(url) {
  try {
    const s = String(url || "");
    const cut = s.split("?")[0];
    return cut.replace(/^([a-z]+:\/\/)[^@/]*@/i, "$1");
  } catch {
    return "[url]";
  }
}

function separator(width = 60) {
  const pieces = ['─','─','─'];
  return pieces.join('')?.repeat(Math.max(1, Math.floor(width / 3)));
}

function formatUptime() {
  const uptime = process.uptime();
  const hours = Math.floor(uptime / 3600);
  const minutes = Math.floor((uptime % 3600) / 60);
  const seconds = Math.floor(uptime % 60);
  return `${hours}h ${minutes}m ${seconds}s`;
}

function showDesignerConsole(client, data = {}) {
  try {
    const d = data || {};
    const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v.toLocaleString("en-US") : (v ?? "n/a"));
    const botName = d.botName || client.user?.username || "Baaz";
    const botId = d.botId || client.user?.id || "n/a";
    const cols = Math.min(process.stdout.columns || 80, 76);
    const dot = (tone) => (tone === "bad" ? ink.crimsonBold("●") : tone === "warn" ? ink.amber("●") : ink.white("●"));

    const row = (label, value, tone) => {
      const paint = tone === "bad" ? ink.crimsonBold : tone === "warn" ? ink.amber : ink.white;
      return `  ${ink.dim(String(label).padEnd(10))} ${paint(String(value))}`;
    };
    const rule = ink.crimson("─".repeat(cols));

    const nodes = d.nodes || {};
    const width = cols;
    const hostCol = Math.max(12, Math.min(30, width - 42));
    const nodeRows = Array.isArray(nodes.rows) && nodes.rows.length
      ? nodes.rows.map((n) => {
          const state = n.connected ? "CONNECTED" : "OFFLINE";
          const paint = n.connected ? ink.white : ink.crimsonBold;
          const host = `${n.host}:${n.port}`.length > hostCol
            ? `${n.host}:${n.port}`.slice(0, hostCol - 1) + "…"
            : `${n.host}:${n.port}`.padEnd(hostCol);
          return `  ${ink.dim("  ·")} ${paint(`${n.name}  ${host}${n.secure ? "  ssl" : ""}  ${state}`)}`;
        })
      : [`  ${ink.dim("  ·")} ${ink.dim("no nodes configured")}`];

    const lines = [];
    lines.push("");
    lines.push(`  ${ink.whiteBold("BAAZ / SYSTEM STATUS")}`);
    lines.push(`  ${rule}`);
    lines.push(row("IDENTITY", `${botName}  (${botId})`));
    lines.push(`  ${ink.dim("GATEWAY".padEnd(10))} ${dot()} ${ink.white(d.gateway || "ONLINE")}`);
    lines.push(`  ${ink.dim("DATABASE".padEnd(10))} ${dot(d.db && d.db !== "CONNECTED" ? "bad" : undefined)} ${ink.white(d.db || "CONNECTED")}`);
    const connCount = d.nodesConnected ?? nodes.connected ?? 0;
    const totalCount = d.nodesTotal ?? nodes.total ?? 0;
    const musicTone = connCount <= 0 ? "bad" : (connCount < totalCount ? "warn" : undefined);
    const musicText = connCount <= 0 && totalCount > 0
      ? `0 / ${num(totalCount)} NODES — MUSIC UNAVAILABLE`
      : `${num(connCount)} / ${num(totalCount)} NODES CONNECTED`;
    lines.push(`  ${ink.dim("MUSIC".padEnd(10))} ${dot(musicTone)} ${musicTone === "bad" ? ink.crimsonBold(musicText) : musicTone === "warn" ? ink.amber(musicText) : ink.white(musicText)}`);
    lines.push(...nodeRows);
    lines.push(row("ACTIVITY", `${num(d.guilds)} GUILDS  |  ${num(d.shardsReady)}/${num(d.shardsTotal)} SHARDS READY  |  CLUSTER ${d.clusterId ?? "?"}`));
    lines.push(row("COMMANDS", `${num(d.prefixCmds)} PREFIX  |  ${num(d.slashCmds)} SLASH`));
    lines.push(row("PRESENCE", `${d.presenceMode || "n/a"}${d.presenceText ? `  •  ${d.presenceText}` : ""}`));
    lines.push(row("LATENCY", d.wsPing === undefined || d.wsPing === null ? "n/a" : `${num(d.wsPing)} ms WS PING`));
    lines.push(row("RUNTIME", `Node.js ${d.nodeVer || process.version} / ${d.platform || process.platform}`));
    lines.push(row("STARTUP", d.startupMs === undefined || d.startupMs === null ? "n/a" : `${num(d.startupMs)} ms`));
    lines.push(row("READY", d.readyAt ? new Date(d.readyAt).toLocaleString("en-GB") : new Date().toLocaleString("en-GB")));
    lines.push(`  ${rule}`);
    lines.push("");

    console.log(lines.join("\n"));
  } catch (err) {
    try { console.error("[SYSTEM] status render failed:", err.message); } catch {}
  }
}

// Thin section divider: ────── LABEL ──────
showDesignerConsole.divider = (label = "") => {
  try {
    const cols = Math.min(process.stdout.columns || 80, 70);
    const text = label ? `── ${label} ` : "──";
    const fill = "─".repeat(Math.max(0, cols - text.length - 1));
    console.log(colors.DIM(colors.CYAN(`${text}${fill}`)));
  } catch (e) {}
};

// Boot phase marker: ▸ [2/6] LAVALINK — nodes up
showDesignerConsole.phase = (step, total, title, detail = "") => {
  try {
    const head = colors.BOLD(colors.PURPLE(` ▸ [${step}/${total}] ${title}`));
    console.log(detail ? `${head} ${colors.DIM(`— ${detail}`)}` : head);
  } catch (e) {
    console.log(`[${step}/${total}] ${title} ${detail}`);
  }
};

// Helper: print small event lines in designer style
function eventLine(label, msg, colorFn = colors.WHITE) {
  try {
    const time = new Date().toLocaleTimeString();
    const line = `${colorFn(`[${label}]`)} ${colors.DIM(`(${time})`)} ${msg}`;
    if (boxen) {
      console.log(boxen(line, { padding: 0, margin: 0, borderStyle: 'single', borderColor: 'gray' }));
    } else {
      console.log(line);
    }
  } catch (e) {
    console.log(`[${label}] ${msg}`);
  }
}

// Attach event helpers to the exported function so other modules can call them
showDesignerConsole.nodeConnect = (node) => {
  eventLine('LAVALINK', `${colors.GREEN(`${node.name} connected`)}`, colors.CYAN);
};

showDesignerConsole.nodeReady = (node) => {
  eventLine('LAVALINK', `${colors.PURPLE(`${node.name} ready`)}`, colors.CYAN);
};

showDesignerConsole.nodeDisconnect = (node) => {
  eventLine('LAVALINK', `${colors.YELLOW(`${node.name} disconnected`)}`, colors.CYAN);
};

showDesignerConsole.nodeError = (node, error) => {
  eventLine('LAVALINK-ERROR', `${colors.RED(`${node.name}: ${error?.message || error}`)}`, colors.RED);
};

showDesignerConsole.playerCreate = (player) => {
  eventLine('PLAYER', `Player created for guild ${player.guildId}`, colors.GREEN);
};

showDesignerConsole.playerDestroy = (player) => {
  eventLine('PLAYER', `Player destroyed for guild ${player.guildId}`, colors.YELLOW);
};

showDesignerConsole.info = (msg) => {
  eventLine('INFO', msg, colors.BLUE);
};

showDesignerConsole.success = (msg) => {
  eventLine('SUCCESS', msg, colors.GREEN);
};

showDesignerConsole.error = (msg) => {
  eventLine('ERROR', msg, colors.RED);
};

// Print a prominent boxed block for a stage (title + array of lines or single string)
showDesignerConsole.showBlock = (title, content, borderColor = 'cyan') => {
  try {
    const body = Array.isArray(content) ? content.join('\n') : String(content);
    const header = colors.BOLD(colors.CYAN(` ${title} `));
    const text = `${header}\n\n${body}`;
    if (boxen) {
      console.log(boxen(text, { padding: 1, margin: 1, borderStyle: 'round', borderColor }));
    } else {
      const cols = process.stdout.columns || 80;
      const sep = separator(Math.min(cols, 60));
      console.log(colors.CYAN(sep));
      text.split('\n').forEach((l) => console.log(l));
      console.log(colors.CYAN(sep));
    }
  } catch (e) {
    console.log(`[${title}] ${content}`);
  }
};

// Show a compact stage block with a status icon (success/warn/error/pending)
showDesignerConsole.showStage = (title, status = 'info', details = [], options = {}) => {
  try {
    const iconMap = {
      success: 'ㅤ',
      error: 'ㅤ',
      warn: 'ㅤ',
      info: 'ㅤ',
      pending: 'ㅤ',
    };
    const colorMap = {
      success: colors.GREEN,
      error: colors.RED,
      warn: colors.YELLOW,
      info: colors.CYAN,
      pending: colors.BLUE,
    };

    const colorFn = colorMap[status] || colorMap.info;

    const time = new Date().toLocaleTimeString();
    const header = `${colorFn.bold(`${title} `)} ${colors.DIM(`(${time})`)}\n`;

    const body = Array.isArray(details) ? details.join('\n') : String(details || '');
    const text = `${header}\n${body}`.trim();

    if (boxen) {
      console.log(boxen(text, { padding: 1, margin: 1, borderStyle: 'round', borderColor: options.borderColor || 'cyan' }));
    } else {
      const cols = process.stdout.columns || 80;
      const sep = separator(Math.min(cols, 60));
      console.log(colorFn(sep));
      text.split('\n').forEach((l) => console.log(l));
      console.log(colorFn(sep));
    }
  } catch (e) {
    console.log(`[${title}] ${details}`);
  }
};

// ---------- unified runtime logger (BAAZ premium identity) ----------

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return ink.dim(`[${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}]`);
}

function logLine(level, tag, msg, meta) {
  try {
    if (level === "debug" && !DEBUG_ON) return;
    const text = `${msg ?? ""}${meta !== undefined && meta !== null && meta !== "" ? ` • ${fmtMeta(meta)}` : ""}`;
    if (!shouldPrint(level, tag, text)) return;
    const style = LEVEL_STYLE[level] || LEVEL_STYLE.info;
    console.log(`${stamp()} ${style.color()(`${style.sym} [${tag}]`)} ${text}`);
  } catch (e) {
    try { console.log(`[${tag}] ${msg}`); } catch {}
  }
}

// Suppress identical repeats within a window (flapping nodes, retry storms).
// First occurrence prints; repeats are counted and flushed as one muted line.
const _dedupeCache = new Map();
function shouldPrint(level, tag, msg, windowMs = 45000) {
  const key = `${level}:${tag}:${msg}`;
  const now = Date.now();
  const hit = _dedupeCache.get(key);
  if (hit && now - hit.last < windowMs) {
    hit.count++;
    hit.last = now;
    return false;
  }
  if (hit && hit.count > 0) {
    try {
      console.log(colors.DIM(`   ↳ repeated ×${hit.count} (muted)`));
    } catch {}
  }
  _dedupeCache.set(key, { count: 0, last: now });
  if (_dedupeCache.size > 200) _dedupeCache.clear();
  return true;
}

function shortError(err, maxLines = 3) {
  if (!err) return "unknown error";
  const cwd = (() => { try { return process.cwd(); } catch { return ""; } })();
  const clean = (s) => (cwd ? String(s).split(cwd).join("…") : String(s));
  const first = clean(String(err.message || err).split("\n")[0]);
  const stack = clean(String(err.stack || "")).split("\n").slice(1, maxLines).join(" | ").trim();
  return stack ? `${first} :: ${stack}` : first;
}

showDesignerConsole.log = logLine;
showDesignerConsole.ok = (tag, msg, meta) => logLine("ok", tag, msg, meta);
showDesignerConsole.success = (tag, msg, meta) => logLine("ok", tag, msg, meta);
showDesignerConsole.info = (tag, msg, meta) => logLine("info", tag ?? "INFO", msg, meta);
showDesignerConsole.warn = (tag, msg, meta) => logLine("warn", tag, msg, meta);
showDesignerConsole.error = (tag, msg, meta) => logLine("err", tag, msg, meta);
showDesignerConsole.debug = (tag, msg, meta) => logLine("debug", tag, msg, meta);
showDesignerConsole.system = (msg, meta) => logLine("info", "SYSTEM", msg, meta);
showDesignerConsole.shortError = shortError;
showDesignerConsole.fmtMeta = fmtMeta;
showDesignerConsole.redactUrl = redactUrl;

// Explicit detailed-error diagnostics: message + readable multiline stack.
// Use for fatal/crash paths; normal error() stays single-line by design.
showDesignerConsole.errorDetail = (tag, err, maxFrames = 8) => {
  try {
    logLine("err", tag, fmtMeta(err instanceof Error ? err.message : err, 300));
    const stack = String((err && err.stack) || "").split("\n").slice(1, maxFrames + 1);
    for (const frame of stack) {
      const line = frame.trim();
      if (line) console.log(ink.dim(`           ↳ ${line.slice(0, 220)}`));
    }
  } catch {}
};

// Section header: crimson rule + white title (replaces scattered stage boxes).
showDesignerConsole.section = (title, detail = "") => {
  try {
    const cols = Math.min(process.stdout.columns || 80, 72);
    const head = `── ${String(title).toUpperCase()} `;
    const fill = "─".repeat(Math.max(0, cols - head.length));
    const line = detail
      ? `${ink.crimson(head)}${ink.dim(fill)}  ${ink.dim(detail)}`
      : `${ink.crimson(head)}${ink.dim(fill)}`;
    console.log(line);
  } catch (e) {
    try { console.log(`-- ${title} --`); } catch {}
  }
};

// Boot banner: white BAAZ wordmark, descriptor, one crimson rule. No box.
showDesignerConsole.showBanner = (title, subtitle = "") => {
  try {
    let version = "";
    try {
      version = `  v${require("../../package.json").version || ""}`;
    } catch {}
    const art = figlet.textSync(title, { horizontalLayout: "default" });
    console.log(ink.whiteBold(art));
    if (subtitle) console.log(ink.dim(`  ${subtitle}${version}`));
    const cols = Math.min(process.stdout.columns || 80, 72);
    console.log(ink.crimson("═".repeat(cols)));
  } catch (e) {
    console.log(`=== ${title} === ${subtitle}`);
  }
};

module.exports = showDesignerConsole;
